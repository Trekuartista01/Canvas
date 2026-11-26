import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const dailyReportRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/daily-report",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.daily-report.page"),
    "DailyReportPage",
  ),
});
