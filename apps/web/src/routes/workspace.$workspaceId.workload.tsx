import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const workloadRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/workload",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.workload.page"),
    "WorkloadPage",
  ),
});
