import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const copywriterWorkspaceRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/copywriter/$brandKitId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.copywriter.$brandKitId.page"),
    "CopywriterWorkspacePage",
  ),
});
