import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const copywriterListRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/copywriter",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.copywriter.page"),
    "CopywriterListPage",
  ),
});
