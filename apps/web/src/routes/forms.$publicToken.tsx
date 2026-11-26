import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { rootRoute } from "./__root";

export const publicFormRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/forms/$publicToken",
  component: lazyRouteComponent(() => import("./forms.$publicToken.page"), "PublicFormPage"),
});
