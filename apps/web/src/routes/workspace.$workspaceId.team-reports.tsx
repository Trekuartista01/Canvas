import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const teamReportsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/team-reports",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.team-reports.page"),
    "TeamReportsPage",
  ),
});
