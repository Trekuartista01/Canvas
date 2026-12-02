import { PlanStatusSelect } from "@/components/weekly-plan-bits";
import { PLAN_ROW_TONE } from "@/lib/weekly-plan-ui";
import { useOpenTaskPanel } from "@/hooks/use-task-panel";
import { trpc } from "@/lib/trpc";
import { formatPlanDeadline, formatPlanWeek, planDeadlineState } from "@canvas/shared";
import { Link } from "@tanstack/react-router";
import { CalendarCheck } from "lucide-react";

/** The signed-in person's weekly plan rows, soonest deadline first, each with its status. */
export function MyWeekWidget({ workspaceId }: { workspaceId: string }) {
  const myWeek = trpc.weeklyPlan.myWeek.useQuery({ workspaceId });
  const openTask = useOpenTaskPanel();
  if (!myWeek.data) return null;
  const { rows, today, week } = myWeek.data;

  return (
    <section
      className="border-border bg-card rounded-lg border p-4 shadow-sm"
      aria-labelledby="my-week-title"
      data-testid="my-week"
    >
      <div className="mb-3 flex items-center gap-2">
        <CalendarCheck className="text-accent h-5 w-5" aria-hidden />
        <h2 id="my-week-title" className="text-base font-semibold">
          My week
        </h2>
        <span className="text-muted-foreground text-sm">· {formatPlanWeek(week)}</span>
        <Link
          to="/w/$workspaceId/weekly-plan"
          params={{ workspaceId }}
          className="text-primary ml-auto text-xs hover:underline"
        >
          Whole plan
        </Link>
      </div>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Nothing on the weekly plan for you this week.
        </p>
      ) : (
        <ul className="divide-border divide-y">
          {rows.map((row) => {
            const state = planDeadlineState(row, today);
            return (
              <li
                key={row.id}
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded px-2 py-2 ${PLAN_ROW_TONE[state]}`}
                data-testid="my-week-row"
              >
                {row.client && (
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: row.client.color }}
                      aria-hidden
                    />
                    {row.client.name}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => openTask(row.id)}
                  className={`min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline ${
                    row.status === "moved" ? "line-through" : ""
                  }`}
                >
                  {row.title}
                  {row.details ? (
                    <span className="text-muted-foreground font-normal"> · {row.details}</span>
                  ) : null}
                </button>
                <span
                  className={`text-xs whitespace-nowrap ${
                    state === "overdue"
                      ? "font-semibold text-red-700 dark:text-red-300"
                      : state === "today"
                        ? "font-semibold text-amber-700 dark:text-amber-300"
                        : "text-muted-foreground"
                  }`}
                >
                  {formatPlanDeadline(row.startDate, row.dueDate)}
                </span>
                <PlanStatusSelect row={row} workspaceId={workspaceId} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
