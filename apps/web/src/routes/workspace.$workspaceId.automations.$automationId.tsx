import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const automationEditorRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/automations/$automationId",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.automations.$automationId.page"),
    "AutomationEditorPage",
  ),
});
