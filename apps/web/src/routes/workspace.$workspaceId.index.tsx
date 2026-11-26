import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const workspaceHomeRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.index.page"),
    "WorkspaceHome",
  ),
});
