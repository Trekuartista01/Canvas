import type { AppRouter } from "@canvas/api";
import type { PlanDeadlineState, PlanStatus } from "@canvas/shared";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";

export type PlanRow = inferRouterOutputs<AppRouter>["weeklyPlan"]["week"]["rows"][number];

/** Row background by deadline state: red overdue, amber due today, green done, dimmed moved. */
export const PLAN_ROW_TONE: Record<PlanDeadlineState, string> = {
  overdue: "bg-red-50 dark:bg-red-950/40",
  today: "bg-amber-50 dark:bg-amber-950/40",
  done: "bg-emerald-50 dark:bg-emerald-950/30",
  moved: "opacity-60",
  upcoming: "",
  none: "",
};

export const PLAN_STATUS_PILL: Record<PlanStatus, string> = {
  todo: "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100",
  in_progress: "bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-100",
  review: "bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100",
  done: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-100",
  moved: "bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-100",
};

/**
 * Status for one plan row, with an optimistic update of every cached plan
 * view (the week and My week) and a rollback if the server refuses.
 */
export function usePlanStatus(workspaceId: string, week?: string) {
  const utils = trpc.useUtils();
  return trpc.weeklyPlan.setStatus.useMutation({
    onMutate: async ({ taskId, status }) => {
      await Promise.all([utils.weeklyPlan.week.cancel(), utils.weeklyPlan.myWeek.cancel()]);
      const weekInput = week ? { workspaceId, week } : null;
      const previousWeek = weekInput ? utils.weeklyPlan.week.getData(weekInput) : undefined;
      const previousMine = utils.weeklyPlan.myWeek.getData({ workspaceId });
      const patch = <R extends { id: string; status: PlanStatus }>(rows: R[]) =>
        rows.map((r) => (r.id === taskId ? { ...r, status } : r));
      if (weekInput) {
        utils.weeklyPlan.week.setData(weekInput, (old) =>
          old ? { ...old, rows: patch(old.rows) } : old,
        );
      }
      utils.weeklyPlan.myWeek.setData({ workspaceId }, (old) =>
        old ? { ...old, rows: patch(old.rows) } : old,
      );
      return { weekInput, previousWeek, previousMine };
    },
    onError: (_err, _vars, context) => {
      if (context?.weekInput)
        utils.weeklyPlan.week.setData(context.weekInput, context.previousWeek);
      utils.weeklyPlan.myWeek.setData({ workspaceId }, context?.previousMine);
    },
    onSettled: () => {
      utils.weeklyPlan.invalidate();
      utils.clients.folder.invalidate();
    },
  });
}
