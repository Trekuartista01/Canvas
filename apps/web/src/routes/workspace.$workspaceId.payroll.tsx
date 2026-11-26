import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const payrollRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/payroll",
  // ?person=<id> opens that person's record (Smart Search results).
  validateSearch: z.object({ person: z.string().uuid().optional() }),
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.payroll.page"),
    "GuardedPayrollPage",
  ),
});
