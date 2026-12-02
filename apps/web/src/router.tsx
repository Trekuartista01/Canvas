import { createRouter } from "@tanstack/react-router";
import { rootRoute } from "./routes/__root";
import { indexRoute } from "./routes/index";
import { accountRoute } from "./routes/account";
import { inviteRoute } from "./routes/invite.$inviteId";
import { forgotPasswordRoute } from "./routes/forgot-password";
import { loginRoute } from "./routes/login";
import { resetPasswordRoute } from "./routes/reset-password";
import { signupRoute } from "./routes/signup";
import { signupConfirmRoute } from "./routes/signup.confirm";
import { privacyRoute } from "./routes/privacy";
import { termsRoute } from "./routes/terms";
import { publicFormRoute } from "./routes/forms.$publicToken";
import { workspaceShellRoute } from "./routes/workspace.$workspaceId";
import { workspaceHomeRoute } from "./routes/workspace.$workspaceId.index";
import { listRoute } from "./routes/workspace.$workspaceId.list.$listId";
import { timesheetRoute } from "./routes/workspace.$workspaceId.timesheet";
import { workloadRoute } from "./routes/workspace.$workspaceId.workload";
import { docsListRoute } from "./routes/workspace.$workspaceId.docs";
import { docEditorRoute } from "./routes/workspace.$workspaceId.docs.$docId";
import { formsListRoute } from "./routes/workspace.$workspaceId.forms";
import { formEditorRoute } from "./routes/workspace.$workspaceId.forms.$formId";
import { automationsListRoute } from "./routes/workspace.$workspaceId.automations";
import { automationEditorRoute } from "./routes/workspace.$workspaceId.automations.$automationId";
import { brandKitsRoute } from "./routes/workspace.$workspaceId.brand-kits";
import { copywriterListRoute } from "./routes/workspace.$workspaceId.copywriter";
import { copywriterWorkspaceRoute } from "./routes/workspace.$workspaceId.copywriter.$brandKitId";
import { copywriterHistoryRoute } from "./routes/workspace.$workspaceId.copywriter.history";
import { dashboardsListRoute } from "./routes/workspace.$workspaceId.dashboards";
import { dashboardEditorRoute } from "./routes/workspace.$workspaceId.dashboards.$dashboardId";
import { libraryRoute } from "./routes/workspace.$workspaceId.library";
import { rolesRoute } from "./routes/workspace.$workspaceId.roles";
import { adminRoute } from "./routes/workspace.$workspaceId.admin";
import { semanticSearchRoute } from "./routes/workspace.$workspaceId.semantic-search";
import { myTasksRoute } from "./routes/workspace.$workspaceId.my-tasks";
import { dailyReportRoute } from "./routes/workspace.$workspaceId.daily-report";
import { dailyReportViewRoute } from "./routes/workspace.$workspaceId.daily-reports.$reportId";
import { teamReportsRoute } from "./routes/workspace.$workspaceId.team-reports";
import { holidaysRoute } from "./routes/workspace.$workspaceId.holidays";
import { leaveRoute } from "./routes/workspace.$workspaceId.leave";
import { leaveApprovalsRoute } from "./routes/workspace.$workspaceId.leave-approvals";
import { whosOffRoute } from "./routes/workspace.$workspaceId.whos-off";
import { myContractRoute } from "./routes/workspace.$workspaceId.my-contract";
import { contractsRoute } from "./routes/workspace.$workspaceId.contracts";
import { companyDocumentsRoute } from "./routes/workspace.$workspaceId.company-documents";
import { payrollRoute } from "./routes/workspace.$workspaceId.payroll";
import { boardsRoute } from "./routes/workspace.$workspaceId.boards";
import { clientFolderRoute } from "./routes/workspace.$workspaceId.clients.$clientId";
import { clientsRoute } from "./routes/workspace.$workspaceId.clients";
import { myPayRoute } from "./routes/workspace.$workspaceId.my-pay";
import { performanceRoute } from "./routes/workspace.$workspaceId.performance";
import { engagementsRoute } from "./routes/workspace.$workspaceId.engagements";
import { peopleDirectoryRoute } from "./routes/workspace.$workspaceId.people";
import { personProfileRoute } from "./routes/workspace.$workspaceId.people.$userId";
import { newWorkspaceRoute } from "./routes/workspaces.new";
import { weeklyPlanRoute } from "./routes/workspace.$workspaceId.weekly-plan";
import { planTvRoute } from "./routes/plan.tv";

const routeTree = rootRoute.addChildren([
  indexRoute,
  accountRoute,
  loginRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  signupRoute,
  signupConfirmRoute,
  privacyRoute,
  termsRoute,
  newWorkspaceRoute,
  inviteRoute,
  publicFormRoute,
  planTvRoute,
  workspaceShellRoute.addChildren([
    workspaceHomeRoute,
    myTasksRoute,
    dailyReportRoute,
    dailyReportViewRoute,
    teamReportsRoute,
    holidaysRoute,
    leaveRoute,
    leaveApprovalsRoute,
    whosOffRoute,
    myContractRoute,
    contractsRoute,
    companyDocumentsRoute,
    payrollRoute,
    myPayRoute,
    performanceRoute,
    engagementsRoute,
    boardsRoute,
    weeklyPlanRoute,
    clientsRoute,
    clientFolderRoute,
    peopleDirectoryRoute,
    personProfileRoute,
    listRoute,
    timesheetRoute,
    workloadRoute,
    docsListRoute,
    docEditorRoute,
    formsListRoute,
    formEditorRoute,
    automationsListRoute,
    automationEditorRoute,
    dashboardsListRoute,
    dashboardEditorRoute,
    adminRoute,
    rolesRoute,
    brandKitsRoute,
    semanticSearchRoute,
    libraryRoute,
    copywriterListRoute,
    copywriterHistoryRoute,
    copywriterWorkspaceRoute,
  ]),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
