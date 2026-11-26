import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const whosOffRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/whos-off",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.whos-off.page"),
    "WhosOffPage",
  ),
});
