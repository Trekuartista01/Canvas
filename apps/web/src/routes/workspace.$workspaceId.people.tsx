import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const peopleDirectoryRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/people",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.people.page"),
    "PeopleDirectoryPage",
  ),
});
