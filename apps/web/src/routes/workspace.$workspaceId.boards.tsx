import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { z } from "zod";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const searchSchema = z.object({
  board: z.string().uuid().optional(),
  card: z.string().uuid().optional(),
});

export const boardsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/boards",
  validateSearch: searchSchema,
  component: lazyRouteComponent(() => import("./workspace.$workspaceId.boards.page"), "BoardsPage"),
});
