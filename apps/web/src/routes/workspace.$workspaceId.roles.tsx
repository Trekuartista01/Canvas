import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const rolesRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/roles",
  component: lazyRouteComponent(() => import("./workspace.$workspaceId.roles.page"), "RolesPage"),
});
