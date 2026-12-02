import { PlanStatusPill } from "@/components/weekly-plan-bits";
import { PLAN_ROW_TONE } from "@/lib/weekly-plan-ui";
import { trpc } from "@/lib/trpc";
import { initials } from "@/lib/avatar-utils";
import {
  formatPlanDeadline,
  formatPlanWeek,
  groupPlanRows,
  planDeadlineState,
  summarizePlan,
} from "@canvas/shared";
import { useEffect } from "react";
import { planTvRoute } from "./plan.tv";

const REFRESH_MS = 60_000;

/**
 * The office wall: this week's plan, full screen, large enough to read across
 * the room. Refreshes itself every minute. Read-only; the link's token is
 * the only credential.
 */
export function PlanTvPage() {
  const { token } = planTvRoute.useSearch();
  const tv = trpc.weeklyPlan.tv.useQuery(
    { token: token ?? "" },
    {
      enabled: Boolean(token && token.length >= 20),
      refetchInterval: REFRESH_MS,
      refetchIntervalInBackground: true,
      retry: (count, error) => error.data?.code !== "UNAUTHORIZED" && count < 3,
    },
  );

  // Dark, edge to edge, no scroll bars; the TV's own browser goes full screen.
  useEffect(() => {
    document.documentElement.classList.add("dark");
    document.title = "Weekly plan · TV";
  }, []);

  if (!token || tv.error?.data?.code === "UNAUTHORIZED") {
    return (
      <Screen>
        <p className="text-3xl">This TV link doesn&rsquo;t work.</p>
        <p className="text-muted-foreground mt-2 text-xl">
          Ask the Operations Manager for a new one (Weekly plan → TV &amp; alerts).
        </p>
      </Screen>
    );
  }
  if (!tv.data) {
    return (
      <Screen>
        <p className="text-muted-foreground text-2xl">{tv.error ? "Reconnecting…" : "Loading…"}</p>
      </Screen>
    );
  }

  const { rows, today } = tv.data;
  const summary = summarizePlan(rows, today);
  const holiday = tv.data.holidays.find((h) => h.date === today);

  return (
    <div className="bg-background text-foreground min-h-screen p-6 lg:p-10" data-testid="plan-tv">
      <header className="mb-6 flex flex-wrap items-end gap-x-8 gap-y-2">
        <div className="mr-auto">
          <h1 className="text-4xl font-bold tracking-tight lg:text-5xl">
            {tv.data.workspaceName} — weekly plan
          </h1>
          <p className="text-muted-foreground mt-1 text-2xl">
            {tv.data.todayLabel} · Week of {formatPlanWeek(tv.data.week)}
            {holiday ? ` · ${holiday.name}` : ""}
          </p>
        </div>
        <p className="text-4xl font-semibold" data-testid="plan-tv-done">
          {summary.done} of {summary.total} done
        </p>
      </header>

      <section className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Summary">
        <Tile label="Overdue" value={summary.overdue} tone="bg-red-600 text-white" />
        <Tile label="Due today" value={summary.dueToday} tone="bg-amber-500 text-black" />
        <Tile label="In progress" value={summary.inProgress} tone="bg-blue-600 text-white" />
        <Tile label="Done" value={summary.done} tone="bg-emerald-600 text-white" />
      </section>

      {rows.length === 0 ? (
        <p className="text-muted-foreground text-3xl">Nothing planned this week yet.</p>
      ) : (
        <div className="space-y-6">
          {groupPlanRows(rows).map((group) => {
            const client = group.rows[0]!.client;
            return (
              <section key={group.clientId ?? "none"} aria-label={client?.name ?? "No client"}>
                <h2 className="mb-2 flex items-center gap-3 text-3xl font-bold">
                  <span
                    className="h-5 w-5 rounded-full"
                    style={{ backgroundColor: client?.color ?? "#94a3b8" }}
                    aria-hidden
                  />
                  {client?.name ?? "No client"}
                </h2>
                <ul className="divide-border border-border divide-y rounded-lg border">
                  {group.rows.map((row) => {
                    const state = planDeadlineState(row, today);
                    return (
                      <li
                        key={row.id}
                        data-testid="plan-tv-row"
                        data-state={state}
                        className={`grid grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto_minmax(9rem,auto)_auto] items-center gap-4 px-4 py-3 text-2xl ${PLAN_ROW_TONE[state]} ${
                          state === "overdue" ? "border-l-8 border-l-red-600" : ""
                        } ${state === "today" ? "border-l-8 border-l-amber-500" : ""}`}
                      >
                        <span
                          className={`font-semibold ${row.status === "moved" ? "line-through" : ""}`}
                        >
                          {row.title}
                        </span>
                        <span className="text-muted-foreground truncate">{row.details}</span>
                        <span className="flex gap-1.5">
                          {row.assignees.map((a) => (
                            <span
                              key={a.userId}
                              title={a.name}
                              className={`bg-muted flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold ${
                                a.late ? "ring-2 ring-amber-400 ring-dashed" : ""
                              }`}
                            >
                              {initials(a.name)}
                            </span>
                          ))}
                        </span>
                        <span className="whitespace-nowrap">
                          {formatPlanDeadline(row.startDate, row.dueDate) ?? "—"}
                        </span>
                        <PlanStatusPill status={row.status} className="px-4 py-1.5 text-xl" />
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col items-center justify-center p-10 text-center">
      {children}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`rounded-xl p-5 ${tone}`}>
      <p className="text-2xl font-medium">{label}</p>
      <p className="text-6xl font-bold tabular-nums">{value}</p>
    </div>
  );
}
