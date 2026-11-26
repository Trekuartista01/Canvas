import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const timesheetRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/timesheet",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.timesheet.page"),
    "TimesheetPage",
  ),
});
