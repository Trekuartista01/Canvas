import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const dashboardEditorRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/dashboards/$dashboardId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.dashboards.$dashboardId.page"),
    "DashboardEditorPage",
  ),
});
