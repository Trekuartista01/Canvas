import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const dailyReportViewRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/daily-reports/$reportId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.daily-reports.$reportId.page"),
    "DailyReportViewPage",
  ),
});
