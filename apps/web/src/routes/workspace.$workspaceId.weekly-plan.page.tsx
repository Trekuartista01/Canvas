import { AssigneePicker } from "@/components/assignee-picker";
import { PlanAssignees, PlanStatusSelect } from "@/components/weekly-plan-bits";
import { PLAN_ROW_TONE, type PlanRow } from "@/lib/weekly-plan-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOpenTaskPanel } from "@/hooks/use-task-panel";
import { trpc } from "@/lib/trpc";
import {
  addPlanDays,
  ALBANIAN_WEEKDAYS,
  currentPlanWeek,
  formatPlanDay,
  formatPlanDeadline,
  formatPlanWeek,
  groupPlanRows,
  mondayOf,
  planDeadlineState,
  planWeekday,
  planWorkDays,
  summarizePlan,
} from "@canvas/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripVertical } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { weeklyPlanRoute } from "./workspace.$workspaceId.weekly-plan";

type Member = { userId: string; name: string; email?: string | null };

export function WeeklyPlanPage() {
  const { workspaceId } = weeklyPlanRoute.useParams();
  const search = weeklyPlanRoute.useSearch();
  const navigate = useNavigate();
  const week = mondayOf(search.week ?? currentPlanWeek());
  const plan = trpc.weeklyPlan.week.useQuery({ workspaceId, week });
  const canManage = plan.data?.canManage ?? false;
  const members = trpc.workspace.members.useQuery({ workspaceId }, { enabled: canManage });
  const [copyOpen, setCopyOpen] = useState(false);

  const goTo = (target: string | undefined) =>
    navigate({
      to: "/w/$workspaceId/weekly-plan",
      params: { workspaceId },
      search: target ? { week: target } : {},
    });

  const rows = useMemo(() => plan.data?.rows ?? [], [plan.data]);
  const today = plan.data?.today ?? "";
  const summary = summarizePlan(rows, today);
  const groups = useMemo(() => groupPlanRows(rows), [rows]);
  const holidays = new Map((plan.data?.holidays ?? []).map((h) => [h.date, h.name]));
  const memberList: Member[] = members.data ?? [];

  return (
    <div className="mx-auto flex h-full max-w-7xl flex-col gap-5 overflow-y-auto p-4 sm:p-6">
      <PrintStyles />
      <header className="flex flex-wrap items-center gap-3 print:hidden">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold tracking-tight">Weekly plan</h1>
          <p className="text-muted-foreground text-sm">
            {summary.done} of {summary.total} done
            {!canManage && plan.data
              ? " · read-only: you can change the status of your own rows"
              : ""}
          </p>
        </div>
        <nav className="flex items-center gap-1" aria-label="Week">
          <Button
            size="sm"
            variant="outline"
            aria-label="Previous week"
            onClick={() => goTo(addPlanDays(week, -7))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </Button>
          <span
            className="min-w-44 text-center text-sm font-semibold"
            data-testid="plan-week-label"
          >
            Week of {formatPlanWeek(week)}
          </span>
          <Button
            size="sm"
            variant="outline"
            aria-label="Next week"
            onClick={() => goTo(addPlanDays(week, 7))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden />
          </Button>
          {week !== currentPlanWeek() && (
            <Button size="sm" variant="ghost" onClick={() => goTo(undefined)}>
              This week
            </Button>
          )}
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <Button size="sm" variant="outline" onClick={() => setCopyOpen(true)}>
              Copy last week
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            Print / PDF
          </Button>
          {canManage && plan.data?.settings && (
            <PlanSettings workspaceId={workspaceId} settings={plan.data.settings} />
          )}
        </div>
      </header>

      <ol className="grid grid-cols-5 gap-2 print:hidden" aria-label="Days">
        {planWorkDays(week).map((day) => (
          <li
            key={day}
            className={`rounded-md border px-2 py-1.5 text-center text-xs ${
              day === today ? "border-primary bg-primary/10 font-semibold" : "border-border"
            }`}
          >
            <span className="block">{ALBANIAN_WEEKDAYS[planWeekday(day)]}</span>
            <span className="text-muted-foreground">{formatPlanDay(day).split(", ")[1]}</span>
            {holidays.has(day) && (
              <span className="mt-0.5 block text-[11px] text-red-600 dark:text-red-400">
                {holidays.get(day)}
              </span>
            )}
          </li>
        ))}
      </ol>

      {canManage && <AddRowForm workspaceId={workspaceId} week={week} members={memberList} />}

      {plan.isLoading ? (
        <p className="text-muted-foreground text-sm">Loading…</p>
      ) : plan.error ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {plan.error.message}
        </p>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground text-sm print:hidden">
          Nothing planned for this week yet.
          {canManage ? " Add a row above, or copy last week's." : ""}
        </p>
      ) : (
        <div className="border-border overflow-x-auto rounded-md border print:hidden">
          <table className="w-full min-w-[56rem] text-sm" data-testid="weekly-plan-table">
            <thead className="bg-muted/60 text-muted-foreground text-left text-xs">
              <tr>
                {canManage && <th className="w-6" aria-label="Reorder" />}
                <th className="px-2 py-2 font-medium">Project</th>
                <th className="px-2 py-2 font-medium">Process / details</th>
                <th className="px-2 py-2 font-medium">Assignees</th>
                <th className="px-2 py-2 font-medium">Deadline</th>
                <th className="px-2 py-2 font-medium">Status</th>
                <th className="w-10" aria-label="Actions" />
              </tr>
            </thead>
            {groups.map((group, index) => (
              <ClientGroup
                key={group.clientId ?? "none"}
                workspaceId={workspaceId}
                week={week}
                today={today}
                rows={group.rows}
                canManage={canManage}
                members={memberList}
                isFirst={index === 0}
                isLast={index === groups.length - 1}
              />
            ))}
          </table>
        </div>
      )}

      <PrintTable week={week} rows={rows} />

      {copyOpen && (
        <CopyLastWeekDialog
          workspaceId={workspaceId}
          week={week}
          onClose={() => setCopyOpen(false)}
        />
      )}
    </div>
  );
}

function ClientGroup({
  workspaceId,
  week,
  today,
  rows,
  canManage,
  members,
  isFirst,
  isLast,
}: {
  workspaceId: string;
  week: string;
  today: string;
  rows: PlanRow[];
  canManage: boolean;
  members: Member[];
  isFirst: boolean;
  isLast: boolean;
}) {
  const utils = trpc.useUtils();
  const client = rows[0]!.client;
  const moveGroup = trpc.weeklyPlan.moveGroup.useMutation({
    onSettled: () => utils.weeklyPlan.week.invalidate({ workspaceId, week }),
  });
  const reorder = trpc.weeklyPlan.reorder.useMutation({
    onSettled: () => utils.weeklyPlan.week.invalidate({ workspaceId, week }),
  });
  const [dragging, setDragging] = useState<string | null>(null);
  const done = rows.filter((r) => r.status === "done").length;
  const counted = rows.filter((r) => r.status !== "moved").length;

  /** Drop `taskId` so it lands where `targetId` is (above it when moving up). */
  function dropOn(targetId: string) {
    if (!dragging || dragging === targetId) return;
    const ids = rows.map((r) => r.id);
    const from = ids.indexOf(dragging);
    const to = ids.indexOf(targetId);
    const without = ids.filter((id) => id !== dragging);
    const insertAt = from < to ? without.indexOf(targetId) + 1 : without.indexOf(targetId);
    const afterTaskId = insertAt === 0 ? null : without[insertAt - 1]!;
    // Optimistic: show the new order at once; the refetch confirms it.
    utils.weeklyPlan.week.setData({ workspaceId, week }, (old) => {
      if (!old) return old;
      const moving = old.rows.find((r) => r.id === dragging)!;
      const rest = old.rows.filter((r) => r.id !== dragging);
      const anchor = afterTaskId
        ? rest.findIndex((r) => r.id === afterTaskId) + 1
        : rest.findIndex((r) => r.clientId === moving.clientId);
      rest.splice(anchor, 0, moving);
      return { ...old, rows: rest };
    });
    reorder.mutate({ taskId: dragging, afterTaskId });
    setDragging(null);
  }

  return (
    <tbody data-testid="plan-client-group" data-client={client?.name ?? ""}>
      <tr className="bg-muted/30 border-border border-t">
        <th colSpan={canManage ? 7 : 6} className="px-2 py-1.5 text-left">
          <div className="flex items-center gap-2">
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: client?.color ?? "#94a3b8" }}
              aria-hidden
            />
            {client ? (
              <Link
                to="/w/$workspaceId/clients/$clientId"
                params={{ workspaceId, clientId: client.id }}
                className="text-base font-semibold hover:underline"
                onClick={(e) => !canManage && e.preventDefault()}
              >
                {client.name}
              </Link>
            ) : (
              <span className="text-base font-semibold">No client</span>
            )}
            <span className="text-muted-foreground text-xs font-normal">
              {done}/{counted} done
            </span>
            {canManage && (
              <span className="ml-auto flex gap-1">
                <button
                  type="button"
                  disabled={isFirst || moveGroup.isPending}
                  aria-label={`Move ${client?.name ?? "group"} up`}
                  className="hover:bg-muted rounded p-1 disabled:opacity-30"
                  onClick={() =>
                    moveGroup.mutate({
                      workspaceId,
                      week,
                      clientId: client?.id ?? null,
                      direction: "up",
                    })
                  }
                >
                  <ChevronUp className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={isLast || moveGroup.isPending}
                  aria-label={`Move ${client?.name ?? "group"} down`}
                  className="hover:bg-muted rounded p-1 disabled:opacity-30"
                  onClick={() =>
                    moveGroup.mutate({
                      workspaceId,
                      week,
                      clientId: client?.id ?? null,
                      direction: "down",
                    })
                  }
                >
                  <ChevronDown className="h-4 w-4" aria-hidden />
                </button>
              </span>
            )}
          </div>
        </th>
      </tr>
      {rows.map((row) => (
        <PlanTableRow
          key={row.id}
          row={row}
          workspaceId={workspaceId}
          week={week}
          today={today}
          canManage={canManage}
          members={members}
          dragging={dragging === row.id}
          onDragStart={() => setDragging(row.id)}
          onDragEnd={() => setDragging(null)}
          onDrop={() => dropOn(row.id)}
        />
      ))}
    </tbody>
  );
}

function PlanTableRow({
  row,
  workspaceId,
  week,
  today,
  canManage,
  members,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
}: {
  row: PlanRow;
  workspaceId: string;
  week: string;
  today: string;
  canManage: boolean;
  members: Member[];
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
}) {
  const utils = trpc.useUtils();
  const me = trpc.auth.me.useQuery();
  const openTask = useOpenTaskPanel();
  const state = planDeadlineState(row, today);
  const invalidate = () => utils.weeklyPlan.week.invalidate({ workspaceId, week });
  const update = trpc.weeklyPlan.update.useMutation({ onSettled: invalidate });
  const isAssignee = row.assignees.some((a) => a.userId === me.data?.id);

  return (
    <tr
      className={`border-border border-t align-top ${PLAN_ROW_TONE[state]} ${dragging ? "opacity-40" : ""}`}
      data-testid="plan-row"
      data-state={state}
      draggable={canManage}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => canManage && e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
    >
      {canManage && (
        <td className="text-muted-foreground cursor-grab px-1 py-2" aria-hidden>
          <GripVertical className="h-4 w-4" />
        </td>
      )}
      <td className="px-2 py-1.5">
        {canManage ? (
          <InlineText
            label="Project"
            value={row.title}
            onSave={(project) => update.mutate({ taskId: row.id, project })}
            className={`font-medium ${row.status === "moved" ? "line-through" : ""}`}
          />
        ) : (
          <span className={`font-medium ${row.status === "moved" ? "line-through" : ""}`}>
            {row.title}
          </span>
        )}
        {!row.onBoard && (
          <span className="text-muted-foreground block text-[11px]">Not on a board</span>
        )}
      </td>
      <td className="px-2 py-1.5">
        {canManage ? (
          <InlineText
            label="Details"
            value={row.details ?? ""}
            onSave={(details) => update.mutate({ taskId: row.id, details })}
            allowEmpty
          />
        ) : (
          <span className="whitespace-pre-line">{row.details}</span>
        )}
      </td>
      <td className="px-2 py-1.5">
        {canManage ? (
          <AssigneeCell row={row} members={members} workspaceId={workspaceId} week={week} />
        ) : (
          <PlanAssignees assignees={row.assignees} />
        )}
      </td>
      <td className="px-2 py-1.5 whitespace-nowrap">
        {canManage ? (
          <DeadlineCell row={row} onSave={(dates) => update.mutate({ taskId: row.id, ...dates })} />
        ) : (
          formatPlanDeadline(row.startDate, row.dueDate)
        )}
        {state === "overdue" && (
          <span className="block text-[11px] font-medium text-red-700 dark:text-red-300">
            Overdue
          </span>
        )}
        {state === "today" && (
          <span className="block text-[11px] font-medium text-amber-700 dark:text-amber-300">
            Due today
          </span>
        )}
      </td>
      <td className="px-2 py-1.5">
        <PlanStatusSelect
          row={row}
          workspaceId={workspaceId}
          week={week}
          disabled={!canManage && !isAssignee}
          canApprove={canManage}
        />
      </td>
      <td className="px-1 py-1.5">
        <RowMenu row={row} canManage={canManage} openTask={openTask} />
      </td>
    </tr>
  );
}

/** Looks like text; edits in place; saves on Enter or leaving the field. */
function InlineText({
  label,
  value,
  onSave,
  className,
  allowEmpty,
}: {
  label: string;
  value: string;
  onSave: (value: string) => void;
  className?: string;
  allowEmpty?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const shown = focused ? draft : value;
  return (
    <textarea
      aria-label={label}
      rows={1}
      value={shown}
      onFocus={() => {
        setDraft(value);
        setFocused(true);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          setDraft(value);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        const next = draft.trim();
        if (next !== value && (next || allowEmpty)) onSave(next);
      }}
      className={`hover:border-border focus:border-ring w-full resize-none rounded border border-transparent bg-transparent px-1 py-0.5 [field-sizing:content] focus:outline-none ${className ?? ""}`}
    />
  );
}

function AssigneeCell({
  row,
  members,
  workspaceId,
  week,
}: {
  row: PlanRow;
  members: Member[];
  workspaceId: string;
  week: string;
}) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<string[]>([]);
  const save = trpc.weeklyPlan.setAssignees.useMutation({
    onSuccess: () => setOpen(false),
    onSettled: () => utils.weeklyPlan.week.invalidate({ workspaceId, week }),
  });
  if (!open) {
    return (
      <button
        type="button"
        className="hover:bg-muted rounded p-0.5 text-left"
        aria-label={`Change who works on ${row.title}`}
        onClick={() => {
          setValue(row.assignees.map((a) => a.userId));
          setOpen(true);
        }}
      >
        <PlanAssignees assignees={row.assignees} />
      </button>
    );
  }
  return (
    <div className="min-w-56 space-y-1.5">
      <AssigneePicker members={members} value={value} onChange={setValue} />
      <div className="flex gap-1">
        <Button
          size="sm"
          disabled={save.isPending}
          onClick={() => save.mutate({ taskId: row.id, assigneeIds: value })}
        >
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      {save.error && (
        <p className="text-xs text-red-600 dark:text-red-400" role="alert">
          {save.error.message}
        </p>
      )}
    </div>
  );
}

function DeadlineCell({
  row,
  onSave,
}: {
  row: PlanRow;
  onSave: (dates: { startDate: string | null; dueDate: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [due, setDue] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        className="hover:bg-muted rounded px-1 py-0.5 text-left"
        aria-label={`Change the deadline of ${row.title}`}
        onClick={() => {
          setStart(row.startDate ?? "");
          setDue(row.dueDate ?? "");
          setOpen(true);
        }}
      >
        {formatPlanDeadline(row.startDate, row.dueDate) ?? "Set a deadline"}
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (!due) return;
        onSave({ startDate: start && start < due ? start : null, dueDate: due });
        setOpen(false);
      }}
    >
      <label className="text-xs">
        From (optional)
        <Input
          type="date"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          className="h-8"
        />
      </label>
      <label className="text-xs">
        Due
        <Input
          type="date"
          required
          value={due}
          onChange={(e) => setDue(e.target.value)}
          className="h-8"
        />
      </label>
      <div className="flex gap-1">
        <Button size="sm" type="submit">
          Save
        </Button>
        <Button size="sm" variant="ghost" type="button" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RowMenu({
  row,
  canManage,
  openTask,
}: {
  row: PlanRow;
  canManage: boolean;
  openTask: (taskId: string) => void;
}) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const invalidate = () => utils.weeklyPlan.invalidate();
  const move = trpc.weeklyPlan.moveToNextWeek.useMutation({ onSettled: invalidate });
  const putOnBoard = trpc.weeklyPlan.putOnBoard.useMutation({ onSettled: invalidate });
  const remove = trpc.task.delete.useMutation({ onSettled: invalidate });
  const error = move.error ?? putOnBoard.error ?? remove.error;

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Actions for ${row.title}`}
        aria-expanded={open}
        className="hover:bg-muted rounded px-2 py-1 text-lg leading-none"
        onClick={() => setOpen((o) => !o)}
      >
        ⋯
      </button>
      {open && (
        <div
          className="border-border bg-background absolute right-0 z-20 mt-1 w-52 rounded-md border p-1 text-sm shadow-lg"
          role="menu"
        >
          <MenuItem
            onClick={() => {
              setOpen(false);
              openTask(row.id);
            }}
          >
            Open task
          </MenuItem>
          {canManage && row.status !== "done" && row.status !== "moved" && (
            <MenuItem
              onClick={() => {
                setOpen(false);
                move.mutate({ taskId: row.id });
              }}
            >
              Move to next week
            </MenuItem>
          )}
          {canManage && !row.onBoard && (
            <MenuItem
              onClick={() => {
                setOpen(false);
                putOnBoard.mutate({ taskId: row.id });
              }}
            >
              Put on {row.client?.name ?? "client"} board
            </MenuItem>
          )}
          {canManage &&
            (confirmDelete ? (
              <MenuItem
                danger
                onClick={() => {
                  setOpen(false);
                  setConfirmDelete(false);
                  remove.mutate({ taskId: row.id });
                }}
              >
                Yes, delete this task
              </MenuItem>
            ) : (
              <MenuItem danger onClick={() => setConfirmDelete(true)}>
                Delete…
              </MenuItem>
            ))}
        </div>
      )}
      {error && (
        <p
          className="absolute right-0 z-10 w-52 text-xs text-red-600 dark:text-red-400"
          role="alert"
        >
          {error.message}
        </p>
      )}
    </div>
  );
}

function MenuItem({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`hover:bg-muted block w-full rounded px-2 py-1.5 text-left ${
        danger ? "text-red-600 dark:text-red-400" : ""
      }`}
    >
      {children}
    </button>
  );
}

function AddRowForm({
  workspaceId,
  week,
  members,
}: {
  workspaceId: string;
  week: string;
  members: Member[];
}) {
  const utils = trpc.useUtils();
  const clients = trpc.clients.options.useQuery({ workspaceId, includeArchived: false });
  const [clientId, setClientId] = useState("");
  const [project, setProject] = useState("");
  const [details, setDetails] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [range, setRange] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [onBoard, setOnBoard] = useState(true);
  const suggestions = trpc.weeklyPlan.projectSuggestions.useQuery(
    { clientId },
    { enabled: Boolean(clientId) },
  );
  const add = trpc.weeklyPlan.add.useMutation({
    onSuccess: () => {
      setProject("");
      setDetails("");
      setAssigneeIds([]);
      setStartDate("");
      setDueDate("");
      setRange(false);
    },
    onSettled: () => utils.weeklyPlan.week.invalidate({ workspaceId, week }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!clientId || !project.trim() || !dueDate) return;
    add.mutate({
      workspaceId,
      week,
      clientId,
      project: project.trim(),
      details: details.trim(),
      assigneeIds,
      startDate: range && startDate ? startDate : null,
      dueDate,
      onBoard,
    });
  }

  return (
    <form
      onSubmit={submit}
      className="border-border bg-card grid gap-3 rounded-md border p-3 shadow-sm md:grid-cols-[minmax(10rem,1fr)_minmax(12rem,1.4fr)_minmax(12rem,1.4fr)] print:hidden"
      aria-label="Add a row"
      data-testid="plan-add-row"
    >
      <label className="text-xs font-medium">
        Client
        <select
          required
          aria-label="Client"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
          className="border-input bg-background mt-1 block h-9 w-full rounded-md border px-2 text-sm"
        >
          <option value="">Choose a client…</option>
          {(clients.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium">
        Project
        <Input
          required
          aria-label="Project"
          list="plan-project-suggestions"
          value={project}
          onChange={(e) => setProject(e.target.value)}
          placeholder="Posteri i të premtes"
          className="mt-1"
        />
        <datalist id="plan-project-suggestions">
          {(suggestions.data ?? []).map((title) => (
            <option key={title} value={title} />
          ))}
        </datalist>
      </label>
      <label className="text-xs font-medium">
        Process / details
        <Input
          aria-label="Process / details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Dizajn & animacion"
          className="mt-1"
        />
      </label>
      <div className="text-xs font-medium md:col-span-1">
        Assignees
        <div className="mt-1">
          <AssigneePicker members={members} value={assigneeIds} onChange={setAssigneeIds} />
        </div>
      </div>
      <fieldset className="text-xs font-medium">
        <legend>Deadline</legend>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {range && (
            <Input
              type="date"
              aria-label="From"
              value={startDate}
              max={dueDate || undefined}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-auto"
            />
          )}
          {range && <span aria-hidden>–</span>}
          <Input
            type="date"
            required
            aria-label={range ? "To" : "Due"}
            value={dueDate}
            min={range && startDate ? startDate : undefined}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-auto"
          />
          <label className="flex items-center gap-1 font-normal">
            <input type="checkbox" checked={range} onChange={(e) => setRange(e.target.checked)} />
            Range
          </label>
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-1.5 text-xs font-medium">
          <input type="checkbox" checked={onBoard} onChange={(e) => setOnBoard(e.target.checked)} />
          Put on board
        </label>
        <Button type="submit" disabled={add.isPending}>
          {add.isPending ? "Adding…" : "Add row"}
        </Button>
        {add.error && (
          <p className="w-full text-xs text-red-600 dark:text-red-400" role="alert">
            {add.error.message}
          </p>
        )}
      </div>
    </form>
  );
}

function CopyLastWeekDialog({
  workspaceId,
  week,
  onClose,
}: {
  workspaceId: string;
  week: string;
  onClose: () => void;
}) {
  const utils = trpc.useUtils();
  const candidates = trpc.weeklyPlan.copyCandidates.useQuery({ workspaceId, week });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const copy = trpc.weeklyPlan.copyFromLastWeek.useMutation({
    onSuccess: () => onClose(),
    onSettled: () => utils.weeklyPlan.week.invalidate({ workspaceId, week }),
  });
  const rows = candidates.data ?? [];
  const groups = groupPlanRows(rows);
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="copy-week-title"
    >
      <div className="bg-background border-border flex max-h-[85vh] w-full max-w-xl flex-col rounded-lg border shadow-xl">
        <div className="border-border border-b p-4">
          <h2 id="copy-week-title" className="text-lg font-semibold">
            Copy from the week of {formatPlanWeek(addPlanDays(week, -7))}
          </h2>
          <p className="text-muted-foreground text-sm">
            Pick the rows to repeat. Each becomes a new to-do with the same people, dates moved a
            week later. Last week stays as it is.
          </p>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {candidates.isLoading ? (
            <p className="text-muted-foreground text-sm">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">Last week has no rows to copy.</p>
          ) : (
            <>
              <label className="mb-3 flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={picked.size === rows.length}
                  onChange={(e) =>
                    setPicked(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
                  }
                />
                Select all ({rows.length})
              </label>
              {groups.map((group) => (
                <fieldset key={group.clientId ?? "none"} className="mb-3">
                  <legend className="text-sm font-semibold">
                    {group.rows[0]!.client?.name ?? "No client"}
                  </legend>
                  {group.rows.map((row) => (
                    <label key={row.id} className="flex items-start gap-2 py-1 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={picked.has(row.id)}
                        onChange={() => toggle(row.id)}
                      />
                      <span>
                        <span className="font-medium">{row.title}</span>
                        {row.details ? (
                          <span className="text-muted-foreground"> · {row.details}</span>
                        ) : null}
                        <span className="text-muted-foreground block text-xs">
                          {row.assignees.map((a) => a.name).join(", ") || "Nobody assigned"} ·{" "}
                          {formatPlanDeadline(row.startDate, row.dueDate) ?? "No deadline"}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ))}
            </>
          )}
        </div>
        <div className="border-border flex items-center justify-end gap-2 border-t p-3">
          {copy.error && (
            <p className="mr-auto text-xs text-red-600 dark:text-red-400" role="alert">
              {copy.error.message}
            </p>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={picked.size === 0 || copy.isPending}
            onClick={() => copy.mutate({ workspaceId, week, taskIds: [...picked] })}
          >
            {copy.isPending ? "Copying…" : `Copy ${picked.size} row${picked.size === 1 ? "" : "s"}`}
          </Button>
        </div>
      </div>
    </div>
  );
}

function PlanSettings({
  workspaceId,
  settings,
}: {
  workspaceId: string;
  settings: { notifyCeos: boolean; tvLinkActive: boolean };
}) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [tvUrl, setTvUrl] = useState<string | null>(null);
  const invalidate = () => utils.weeklyPlan.week.invalidate();
  const saveSettings = trpc.weeklyPlan.settings.useMutation({ onSettled: invalidate });
  const createLink = trpc.weeklyPlan.createTvLink.useMutation({
    onSuccess: ({ token }) => setTvUrl(`${window.location.origin}/plan/tv?token=${token}`),
    onSettled: invalidate,
  });
  const revokeLink = trpc.weeklyPlan.revokeTvLink.useMutation({
    onSuccess: () => setTvUrl(null),
    onSettled: invalidate,
  });

  return (
    <div className="relative">
      <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        TV &amp; alerts
      </Button>
      {open && (
        <div className="border-border bg-background absolute right-0 z-30 mt-1 w-80 space-y-4 rounded-md border p-3 text-sm shadow-lg">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={settings.notifyCeos}
              onChange={(e) => saveSettings.mutate({ workspaceId, notifyCeos: e.target.checked })}
            />
            <span>
              Also tell the CEOs when someone changes the status of their row
              <span className="text-muted-foreground block text-xs">
                The Operations Manager is always told.
              </span>
            </span>
          </label>
          <div className="space-y-2">
            <p className="font-medium">Office TV</p>
            <p className="text-muted-foreground text-xs">
              A link that shows this week&rsquo;s plan full screen and never signs out. Anyone with
              the link can read the plan, so keep it on the office screen.
            </p>
            {tvUrl ? (
              <div className="space-y-1">
                <Input readOnly value={tvUrl} onFocus={(e) => e.currentTarget.select()} />
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => navigator.clipboard?.writeText(tvUrl)}>
                    Copy link
                  </Button>
                  <a
                    href={tvUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary self-center text-xs hover:underline"
                  >
                    Open
                  </a>
                </div>
                <p className="text-muted-foreground text-xs">Shown once. Save it on the TV now.</p>
              </div>
            ) : (
              <p className="text-xs">
                {settings.tvLinkActive ? "A TV link is on." : "No TV link yet."}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={createLink.isPending}
                onClick={() => createLink.mutate({ workspaceId })}
              >
                {settings.tvLinkActive ? "Make a new link" : "Make TV link"}
              </Button>
              {settings.tvLinkActive && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={revokeLink.isPending}
                  onClick={() => revokeLink.mutate({ workspaceId })}
                >
                  Turn off
                </Button>
              )}
            </div>
            {settings.tvLinkActive && !tvUrl && (
              <p className="text-muted-foreground text-xs">A new link stops the old one working.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The paper table: Client, Project, Process/details, Assignees, Deadline. Print only. */
function PrintTable({ week, rows }: { week: string; rows: PlanRow[] }) {
  return (
    <div id="weekly-plan-print" className="hidden print:block">
      <h1 className="mb-2 text-lg font-bold">Weekly plan · {formatPlanWeek(week)}</h1>
      <table className="w-full border-collapse text-[11pt]">
        <thead>
          <tr>
            {["Client", "Project", "Process / details", "Assignees", "Deadline"].map((h) => (
              <th key={h} className="border border-black px-2 py-1 text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groupPlanRows(rows).flatMap((group) =>
            group.rows.map((row, i) => (
              <tr key={row.id}>
                {i === 0 && (
                  <td
                    rowSpan={group.rows.length}
                    className="border border-black px-2 py-1 align-top font-semibold"
                  >
                    {row.client?.name ?? ""}
                  </td>
                )}
                <td className="border border-black px-2 py-1">{row.title}</td>
                <td className="border border-black px-2 py-1">{row.details}</td>
                <td className="border border-black px-2 py-1">
                  {row.assignees.map((a) => a.name.split(" ")[0]).join(", ")}
                </td>
                <td className="border border-black px-2 py-1">
                  {formatPlanDeadline(row.startDate, row.dueDate)}
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}

/** On paper only the plan table prints: no sidebar, header or controls. */
function PrintStyles() {
  return (
    <style>{`@media print {
  @page { size: A4 landscape; margin: 12mm; }
  body * { visibility: hidden; }
  #weekly-plan-print, #weekly-plan-print * { visibility: visible; }
  #weekly-plan-print { position: absolute; left: 0; top: 0; width: 100%; color: #000; background: #fff; }
}`}</style>
  );
}
