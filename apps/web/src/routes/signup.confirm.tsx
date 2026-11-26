import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "./__root";

export const signupConfirmRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/signup/confirm",
  validateSearch: z.object({ token: z.string().min(1).optional() }),
  component: lazyRouteComponent(() => import("./signup.confirm.page"), "SignupConfirmPage"),
});
