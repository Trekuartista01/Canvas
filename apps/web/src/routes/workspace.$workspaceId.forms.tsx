import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const formsListRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/forms",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.forms.page"),
    "FormsListPage",
  ),
});
