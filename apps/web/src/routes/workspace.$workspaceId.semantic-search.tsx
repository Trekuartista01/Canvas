import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const semanticSearchRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/semantic-search",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.semantic-search.page"),
    "SemanticSearchPage",
  ),
});
