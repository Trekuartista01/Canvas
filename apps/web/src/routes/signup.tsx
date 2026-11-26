import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "./__root";

export const signupSearchSchema = z.object({
  invite: z.string().uuid().optional(),
});

export const signupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signup",
  validateSearch: signupSearchSchema,
  component: lazyRouteComponent(() => import("./signup.page"), "SignupPage"),
});
