import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./__root";

export const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/invite/$inviteId",
  component: lazyRouteComponent(() => import("./invite.$inviteId.page"), "InvitePage"),
});
