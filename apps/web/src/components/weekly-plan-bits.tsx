import {
  PLAN_SETTABLE_STATUSES,
  PLAN_STATUS_LABELS,
  type PlanSettableStatus,
  type PlanStatus,
} from "@canvas/shared";
import { Avatar } from "@/lib/avatar";
import { PLAN_STATUS_PILL, usePlanStatus } from "@/lib/weekly-plan-ui";

export function PlanStatusPill({ status, className }: { status: PlanStatus; className?: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${PLAN_STATUS_PILL[status]} ${className ?? ""}`}
    >
      {PLAN_STATUS_LABELS[status]}
    </span>
  );
}

/** To do / In progress / Done picker; a read-only pill for moved or review rows. */
export function PlanStatusSelect({
  row,
  workspaceId,
  week,
  disabled,
  canApprove,
  large,
}: {
  row: { id: string; title: string; status: PlanStatus };
  /** Ops/CEO/Admin: a row awaiting approval can be set to Done. */
  canApprove?: boolean;
  workspaceId: string;
  /** The plan week whose cached rows to update at once. */
  week?: string;
  disabled?: boolean;
  large?: boolean;
}) {
  const mutation = usePlanStatus(workspaceId, week);
  if (disabled || row.status === "moved" || (row.status === "review" && !canApprove)) {
    return <PlanStatusPill status={row.status} />;
  }
  return (
    <div className="flex flex-col items-start gap-0.5">
      <select
        aria-label={`Status of ${row.title}`}
        value={row.status}
        onChange={(e) =>
          mutation.mutate({ taskId: row.id, status: e.target.value as PlanSettableStatus })
        }
        className={`rounded-full border-0 font-medium focus-visible:ring-2 ${PLAN_STATUS_PILL[row.status]} ${
          large ? "px-3 py-1.5 text-sm" : "px-2 py-0.5 text-xs"
        }`}
      >
        {row.status === "review" && (
          <option value="review" disabled>
            {PLAN_STATUS_LABELS.review}
          </option>
        )}
        {PLAN_SETTABLE_STATUSES.map((s) => (
          <option key={s} value={s}>
            {PLAN_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {mutation.error && (
        <span className="text-xs text-red-600 dark:text-red-400" role="alert">
          {mutation.error.message}
        </span>
      )}
    </div>
  );
}

/** Avatars with names on hover; people added later get a dashed ring, like a handwritten name. */
export function PlanAssignees({
  assignees,
  size = "h-7 w-7",
}: {
  assignees: { userId: string; name: string; avatarUrl?: string | null; late: boolean }[];
  size?: string;
}) {
  if (assignees.length === 0) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <ul className="flex flex-wrap items-center gap-1" aria-label="Assignees">
      {assignees.map((a) => (
        <li
          key={a.userId}
          title={a.late ? `${a.name} (added later)` : a.name}
          className={a.late ? "rounded-full ring-2 ring-amber-500 ring-offset-1 ring-dashed" : ""}
        >
          <Avatar name={a.name} avatarUrl={a.avatarUrl} className={`${size} text-[11px]`} />
          <span className="sr-only">
            {a.name}
            {a.late ? " (added later)" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
