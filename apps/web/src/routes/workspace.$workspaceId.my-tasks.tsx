import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const myTasksRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/my-tasks",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.my-tasks.page"),
    "MyTasksPage",
  ),
});
