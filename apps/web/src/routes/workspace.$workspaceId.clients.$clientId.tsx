import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const clientFolderRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/clients/$clientId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.clients.$clientId.page"),
    "GuardedClientFolderPage",
  ),
});
