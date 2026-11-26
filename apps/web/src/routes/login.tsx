import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { rootRoute } from "./__root";

export const loginSearchSchema = z.object({
  redirect: z.string().optional(),
  // Just came from choosing a new password.
  reset: z.boolean().optional(),
});

export const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  validateSearch: loginSearchSchema,
  component: lazyRouteComponent(() => import("./login.page"), "LoginPage"),
});
