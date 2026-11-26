import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const clientsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/clients",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.clients.page"),
    "GuardedClientsPage",
  ),
});
