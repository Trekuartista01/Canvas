import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const searchSchema = z.object({ person: z.string().uuid().optional() });

export const contractsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/contracts",
  validateSearch: searchSchema,
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.contracts.page"),
    "GuardedContractsPage",
  ),
});
