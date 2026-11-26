import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const holidaysRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/holidays",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.holidays.page"),
    "HolidaysPage",
  ),
});
