import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const weeklyPlanSearchSchema = z.object({
  /** Any day of the week to show; omitted = this week (Kosovo time). */
  week: z.string().date().optional(),
});

export const weeklyPlanRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/weekly-plan",
  validateSearch: weeklyPlanSearchSchema,
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.weekly-plan.page"),
    "WeeklyPlanPage",
  ),
});
