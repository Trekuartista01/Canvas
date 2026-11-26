import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const myPayRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/my-pay",
  component: lazyRouteComponent(() => import("./workspace.$workspaceId.my-pay.page"), "MyPayPage"),
});
