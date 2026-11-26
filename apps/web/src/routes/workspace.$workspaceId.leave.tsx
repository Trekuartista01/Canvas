import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const leaveRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/leave",
  component: lazyRouteComponent(() => import("./workspace.$workspaceId.leave.page"), "LeavePage"),
});
