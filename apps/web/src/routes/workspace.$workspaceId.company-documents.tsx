import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const companyDocumentsRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/company-documents",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.company-documents.page"),
    "CompanyDocumentsPage",
  ),
});
