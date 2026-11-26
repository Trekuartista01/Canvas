import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const engagementsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/engagements",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.engagements.page"),
    "EngagementsPage",
  ),
});
