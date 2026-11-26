import { createRoute, lazyRouteComponent } from "@tanstack/react-router";
import { workspaceShellRoute } from "./workspace.$workspaceId";

export const myContractRoute = createRoute({
  getParentRoute: () => workspaceShellRoute,
  path: "/my-contract",
  component: lazyRouteComponent(
    () => import("./workspace.$workspaceId.my-contract.page"),
    "MyContractPage",
  ),
});
