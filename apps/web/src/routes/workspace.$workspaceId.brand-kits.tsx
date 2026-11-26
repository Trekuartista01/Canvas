import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const brandKitsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/brand-kits",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.brand-kits.page"),
    "BrandKitsPage",
  ),
});
