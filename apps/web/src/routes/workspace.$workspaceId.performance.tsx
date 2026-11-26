import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const performanceRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/performance",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.performance.page"),
    "PerformancePage",
  ),
});
