import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const docsListRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/docs",
  component: lazyRouteComponent(() => import("./workspace.$workspaceId.docs.page"), "DocsListPage"),
});
