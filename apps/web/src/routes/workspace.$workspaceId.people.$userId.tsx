import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const personProfileRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/people/$userId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.people.$userId.page"),
    "PersonProfilePage",
  ),
});
