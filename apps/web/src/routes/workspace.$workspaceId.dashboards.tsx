import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const dashboardsListRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/dashboards",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.dashboards.page"),
    "DashboardsListPage",
  ),
});
