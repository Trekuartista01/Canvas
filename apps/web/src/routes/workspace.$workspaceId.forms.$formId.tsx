import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const formEditorRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/forms/$formId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.forms.$formId.page"),
    "FormEditorPage",
  ),
});
