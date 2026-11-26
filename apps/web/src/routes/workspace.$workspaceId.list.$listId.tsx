import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const searchSchema = z.object({
  openTask: z.string().uuid().optional(),
});

export const listRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/l/$listId",
  validateSearch: searchSchema,
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.list.$listId.page"),
    "ListPage",
  ),
});
