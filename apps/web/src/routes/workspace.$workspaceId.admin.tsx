import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const adminRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/admin",
  component: lazyRouteComponent(() => import("./workspace.$workspaceId.admin.page"), "AdminPage"),
});
