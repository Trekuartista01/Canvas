import { db, schema } from "@canvas/db";
import { expect, test, type Browser } from "@playwright/test";
import { and, eq } from "drizzle-orm";
import {
  createWorkspaceAndOpen,
  pageAs,
  seedMember,
  signUp,
  workspaceIdFrom,
  type SeededMember,
} from "./helpers";

async function requestAs(browser: Browser, member: SeededMember) {
  const context = await browser.newContext();
  await context.addCookies([
    { name: "canvas_session", value: member.sessionId, url: "http://localhost:5183" },
  ]);
  return context.request;
}

test("Account Manager makes a board and hands out a task; staff only work on it; CEO reads pay", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(150_000);

  await signUp(owner, "Admin Owner");
  await createWorkspaceAndOpen(owner, "Roles Workspace");
  const ws = workspaceIdFrom(owner);
  const arta = await seedMember(ws, "Arta Account", "account_manager");
  const hekuran = await seedMember(ws, "Hekuran Comms", "head_of_communications");
  const sam = await seedMember(ws, "Sam Staff", "employee");
  const cleo = await seedMember(ws, "Cleo Ceo", "ceo");

  // 1. The Account Manager makes a board and adds a task for Sam.
  const page = await pageAs(browser, arta, ws);
  await page.getByRole("link", { name: "Boards", exact: true }).click();
  await page.getByTestId("new-board").click();
  await page.getByPlaceholder("Board name").fill("Arta Board");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "Arta Board" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByTestId("add-task").click();
  const form = page.getByTestId("add-task-form");
  await form.getByLabel("Task title").fill("Logo");
  await form.getByLabel("Task description").fill("Make the new logo");
  await form.getByLabel("Assign to").fill("Sam");
  await form.getByLabel("Assign to").press("Enter");
  await form.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByTestId("board-card-Logo")).toBeVisible();

  // …but has no hand in the weekly plan.
  await page.getByRole("link", { name: "Weekly plan" }).click();
  await expect(page.getByTestId("plan-week-label")).toBeVisible();
  await expect(page.getByTestId("plan-add-row")).toHaveCount(0);
  for (const member of [arta, hekuran]) {
    const request = await requestAs(browser, member);
    const res = await request.post("/trpc/weeklyPlan.settings", {
      data: { workspaceId: ws, notifyCeos: true },
    });
    expect(res.status(), member.name).toBe(403);
  }

  // The Head of Communications sees and runs every board, Arta's too.
  const hekuranPage = await pageAs(browser, hekuran, ws);
  await hekuranPage.goto(`/w/${ws}/boards`);
  await expect(hekuranPage.getByRole("tab", { name: "Arta Board" })).toBeVisible();
  await expect(hekuranPage.getByTestId("new-board")).toBeVisible();

  // 2. Sam works on the task but can't add, assign or delete.
  const [task] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.title, "Logo"), eq(schema.tasks.createdBy, arta.userId)));
  const samPage = await pageAs(browser, sam, ws);
  await samPage.goto(`/w/${ws}/boards`);
  await expect(samPage.getByTestId("board-card-Logo")).toBeVisible();
  await expect(samPage.getByTestId("add-task")).toHaveCount(0);
  await expect(samPage.getByTestId("new-board")).toHaveCount(0);
  await samPage.getByTestId("board-card-Logo").click();
  const panel = samPage.getByTestId("task-detail-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("delete-task-button")).toHaveCount(0);
  await expect(panel.getByLabel("Assign someone")).toHaveCount(0);

  const samRequest = await requestAs(browser, sam);
  const refused: [string, unknown][] = [
    [
      "task.create",
      { listId: task!.listId, title: "Mine", descriptionJson: { type: "doc", content: [] } },
    ],
    ["task.assignees.add", { taskId: task!.id, userId: cleo.userId }],
    ["task.assignees.remove", { taskId: task!.id, userId: sam.userId }],
    ["task.delete", { taskId: task!.id }],
  ];
  for (const [path, data] of refused) {
    expect((await samRequest.post(`/trpc/${path}`, { data })).status(), path).toBe(403);
  }
  // Moving their own card along still works.
  const active = await db.query.statuses.findFirst({
    where: and(eq(schema.statuses.listId, task!.listId), eq(schema.statuses.kind, "active")),
  });
  const statusChange = await samRequest.post("/trpc/task.update", {
    data: { taskId: task!.id, statusId: active!.id },
  });
  expect(statusChange.status()).toBe(200);

  // 3. The CEO reads everyone's pay, read-only.
  const cleoPage = await pageAs(browser, cleo, ws);
  await cleoPage.getByRole("link", { name: "Payroll", exact: true }).click();
  await expect(cleoPage.getByTestId("payroll-page")).toBeVisible();
  await expect(cleoPage.getByTestId("payroll-row-Sam Staff")).toBeVisible();
  const cleoRequest = await requestAs(browser, cleo);
  const upsert = await cleoRequest.post("/trpc/payroll.upsert", {
    data: { workspaceId: ws, userId: sam.userId, netSalaryEur: 1 },
  });
  expect(upsert.status()).toBe(403);
  // Staff and the new roles don't get the Payroll page.
  await expect(page.getByRole("link", { name: "Payroll", exact: true })).toHaveCount(0);
});
