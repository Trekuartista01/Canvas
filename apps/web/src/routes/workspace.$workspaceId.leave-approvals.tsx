import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const TABS = [
  "pending",
  "approved",
  "rejected",
  "holidays",
  "calendar",
  "record",
  "balances",
] as const;

export const searchSchema = z.object({
  tab: z.enum(TABS).optional(),
  request: z.string().uuid().optional(),
});

export const leaveApprovalsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/leave-approvals",
  validateSearch: searchSchema,
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.leave-approvals.page"),
    "GuardedLeaveApprovalsPage",
  ),
});
