import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "./__root";

export const planTvRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/plan/tv",
  // The token is the TV's only credential: no sign-in, so it never logs out.
  validateSearch: z.object({ token: z.string().optional() }),
  component: lazyRouteComponent(() => import("./plan.tv.page"), "PlanTvPage"),
});
