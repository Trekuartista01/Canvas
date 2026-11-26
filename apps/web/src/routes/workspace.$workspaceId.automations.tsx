import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const automationsListRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/automations",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.automations.page"),
    "AutomationsListPage",
  ),
});
