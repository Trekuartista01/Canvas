import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const copywriterHistoryRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/copywriter/history",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.copywriter.history.page"),
    "CopywriterHistoryPage",
  ),
});
