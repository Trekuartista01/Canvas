import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const libraryRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/library",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.library.page"),
    "LibraryPage",
  ),
});
