import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const docEditorRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/docs/$docId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.docs.$docId.page"),
    "DocEditorPage",
  ),
});
