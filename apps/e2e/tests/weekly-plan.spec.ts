import { db, schema } from "@canvas/db";
import { expect, test, type Browser } from "@playwright/test";
import { and, eq, isNull } from "drizzle-orm";
import {
  addToAllBoards,
  createWorkspaceAndOpen,
  pageAs,
  seedMember,
  signUp,
  workspaceIdFrom,
  type SeededMember,
} from "./helpers";

/** Today in Kosovo, "YYYY-MM-DD". */
function kosovoToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Belgrade" }).format(new Date());
}

function addPlanDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday of this week in Kosovo. */
function currentPlanWeek() {
  const today = kosovoToday();
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addPlanDays(today, weekday === 0 ? -6 : 1 - weekday);
}

async function requestAs(browser: Browser, member: SeededMember) {
  const context = await browser.newContext();
  await context.addCookies([
    { name: "canvas_session", value: member.sessionId, url: "http://localhost:5183" },
  ]);
  return context.request;
}

const PROJECT = "Posteri i të premtes";

test("weekly plan: one row is the same task on the plan, TV, board, client page and My week", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(180_000);

  await signUp(owner, "Admin Owner");
  await createWorkspaceAndOpen(owner, "Plan Workspace");
  const ws = workspaceIdFrom(owner);
  const ops = await seedMember(ws, "Otto Ops", "operations_manager");
  const petrit = await seedMember(ws, "Petrit Staff", "employee");
  const amer = await seedMember(ws, "Amer Staff", "employee");
  const sam = await seedMember(ws, "Sam Staff", "employee");
  const [client] = await db
    .insert(schema.clients)
    .values({ workspaceId: ws, name: "Zone Club", color: "#e11d48" })
    .returning();
  const today = kosovoToday();
  const week = currentPlanWeek();

  // 1. Ops adds a Zone Club row for Petrit and Amer.
  const page = await pageAs(browser, ops, ws);
  await page.getByRole("link", { name: "Weekly plan" }).click();
  const form = page.getByTestId("plan-add-row");
  await form.getByLabel("Client", { exact: true }).selectOption({ label: "Zone Club" });
  await form.getByLabel("Project", { exact: true }).fill(PROJECT);
  await form.getByLabel("Process / details").fill("Dizajn & animacion");
  for (const name of ["Petrit", "Amer"]) {
    await form.getByLabel("Assign to").fill(name);
    await form.getByLabel("Assign to").press("Enter");
  }
  await form.getByLabel("Due", { exact: true }).fill(today);
  await form.getByRole("button", { name: "Add row" }).click();

  const group = page.locator('[data-testid="plan-client-group"][data-client="Zone Club"]');
  const row = group.getByTestId("plan-row");
  await expect(row).toHaveCount(1);
  await expect(row.getByLabel("Project")).toHaveValue(PROJECT);
  await expect(row).toHaveAttribute("data-state", "today");

  const [task] = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.clientId, client!.id), isNull(schema.tasks.deletedAt)));
  expect(task!.planWeek).toBe(week);
  expect(task!.dueDate).toBe(today);

  // On the TV, through its own link and no session.
  await page.getByRole("button", { name: "TV & alerts" }).click();
  await page.getByRole("button", { name: "Make TV link" }).click();
  const tvUrl = await page.locator('input[readonly][value*="/plan/tv?token="]').inputValue();
  const tvContext = await browser.newContext();
  const tv = await tvContext.newPage();
  await tv.goto(tvUrl);
  await expect(tv.getByTestId("plan-tv-row")).toContainText(PROJECT);
  await expect(tv.getByTestId("plan-tv-done")).toHaveText("0 of 1 done");

  // On the Zone Club board, in To Do.
  await page.getByRole("link", { name: "Boards", exact: true }).click();
  await page.getByRole("tab", { name: "Zone Club" }).click();
  await expect(
    page.getByTestId("board-list-To Do").getByTestId(`board-card-${PROJECT}`),
  ).toBeVisible();

  // On the client page, with This week.
  await page.goto(`/w/${ws}/clients/${client!.id}`);
  await page.getByRole("button", { name: "This week" }).click();
  await expect(page.getByTestId(`client-task-${PROJECT}`)).toBeVisible();

  // On Petrit's and Amer's My week.
  const petritPage = await pageAs(browser, petrit, ws);
  await petritPage.goto(`/w/${ws}/my-tasks`);
  await expect(petritPage.getByTestId("my-week-row")).toContainText(PROJECT);
  const amerPage = await pageAs(browser, amer, ws);
  await amerPage.goto(`/w/${ws}/my-tasks`);
  const amerRow = amerPage.getByTestId("my-week-row");
  await expect(amerRow).toContainText(PROJECT);

  // 2. Amer marks it done: green everywhere, and Ops hears about it.
  await page.goto(`/w/${ws}/weekly-plan`);
  await amerRow.getByLabel(`Status of ${PROJECT}`).selectOption("done");
  await expect(row).toHaveAttribute("data-state", "done", { timeout: 60_000 });
  await expect(tv.getByTestId("plan-tv-row")).toHaveAttribute("data-state", "done", {
    timeout: 70_000,
  });
  await expect(tv.getByTestId("plan-tv-done")).toHaveText("1 of 1 done");
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(
    page.getByText(`Amer Staff finished ${PROJECT} — Zone Club`, { exact: false }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto(`/w/${ws}/boards`);
  await page.getByRole("tab", { name: "Zone Club" }).click();
  await expect(
    page.getByTestId("board-list-Done").getByTestId(`board-card-${PROJECT}`),
  ).toBeVisible();

  // 3. Someone not on the row can't change its status, by any route.
  await addToAllBoards(ws, sam.userId);
  const samRequest = await requestAs(browser, sam);
  const viaPlan = await samRequest.post("/trpc/weeklyPlan.setStatus", {
    data: { taskId: task!.id, status: "todo" },
  });
  expect(viaPlan.status()).toBe(403);
  const todo = await db.query.statuses.findFirst({
    where: and(eq(schema.statuses.listId, task!.listId), eq(schema.statuses.kind, "open")),
  });
  const [current] = await db
    .select({ listId: schema.tasks.listId })
    .from(schema.tasks)
    .where(eq(schema.tasks.id, task!.id));
  const doneColumnTodo = await db.query.statuses.findFirst({
    where: and(eq(schema.statuses.listId, current!.listId), eq(schema.statuses.kind, "open")),
  });
  const viaTask = await samRequest.post("/trpc/task.update", {
    data: { taskId: task!.id, statusId: (doneColumnTodo ?? todo)!.id },
  });
  expect(viaTask.status()).toBe(403);
  // An assignee can't edit the row's text either.
  const amerRequest = await requestAs(browser, amer);
  const amerEdit = await amerRequest.post("/trpc/task.update", {
    data: { taskId: task!.id, title: "Renamed" },
  });
  expect(amerEdit.status()).toBe(403);

  // 4. Copy last week: next week gets a fresh to-do a week later; this week is untouched.
  const nextWeek = addPlanDays(week, 7);
  await page.goto(`/w/${ws}/weekly-plan?week=${nextWeek}`);
  await page.getByRole("button", { name: "Copy last week" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: new RegExp(PROJECT) }).check();
  await dialog.getByRole("button", { name: "Copy 1 row" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("plan-row")).toHaveCount(1);

  const copies = await db
    .select()
    .from(schema.tasks)
    .where(and(eq(schema.tasks.planWeek, nextWeek), eq(schema.tasks.clientId, client!.id)));
  expect(copies).toHaveLength(1);
  expect(copies[0]!.id).not.toBe(task!.id);
  expect(copies[0]!.dueDate).toBe(addPlanDays(today, 7));
  const copyAssignees = await db
    .select({ userId: schema.taskAssignees.userId })
    .from(schema.taskAssignees)
    .where(eq(schema.taskAssignees.taskId, copies[0]!.id));
  expect(copyAssignees.map((a) => a.userId).sort()).toEqual([petrit.userId, amer.userId].sort());
  const copyStatus = await db.query.statuses.findFirst({
    where: eq(schema.statuses.id, copies[0]!.statusId),
  });
  expect(copyStatus!.kind).toBe("open");

  const [original] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, task!.id));
  expect(original!.planWeek).toBe(week);
  expect(original!.dueDate).toBe(today);
  expect(original!.completedAt).not.toBeNull();

  await tvContext.close();
});

test("weekly plan: an unfinished row moves to next week as a copy, the old one shows Moved", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(120_000);

  await signUp(owner, "Admin Owner");
  await createWorkspaceAndOpen(owner, "Plan Move Workspace");
  const ws = workspaceIdFrom(owner);
  const ops = await seedMember(ws, "Otto Ops", "operations_manager");
  const staff = await seedMember(ws, "Sara Staff", "employee");
  await db.insert(schema.clients).values({ workspaceId: ws, name: "Aronica", color: "#0ea5e9" });
  const week = currentPlanWeek();

  const page = await pageAs(browser, ops, ws);
  await page.goto(`/w/${ws}/weekly-plan`);
  const form = page.getByTestId("plan-add-row");
  await form.getByLabel("Client", { exact: true }).selectOption({ label: "Aronica" });
  await form.getByLabel("Project", { exact: true }).fill("Roll up 2x");
  await form.getByLabel("Range", { exact: true }).check();
  await form.getByLabel("From", { exact: true }).fill(week);
  await form.getByLabel("To", { exact: true }).fill(addPlanDays(week, 4));
  await form.getByRole("button", { name: "Add row" }).click();
  const row = page.getByTestId("plan-row");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("E Hënë");
  await expect(row).toContainText("E Premte");

  // Assigning someone tells them: "You were added to … — Aronica, due …".
  await row.getByRole("button", { name: "Change who works on Roll up 2x" }).click();
  await row.getByLabel("Assign to").fill("Sara");
  await row.getByLabel("Assign to").press("Enter");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(row.getByRole("listitem")).toHaveCount(1);
  const staffPage = await pageAs(browser, staff, ws);
  await staffPage.goto(`/w/${ws}/my-tasks`);
  await staffPage.getByRole("button", { name: "Notifications" }).click();
  await expect(staffPage.getByText(/You were added to Roll up 2x — Aronica, due/)).toBeVisible();

  await row.getByRole("button", { name: "Actions for Roll up 2x" }).click();
  await page.getByRole("menuitem", { name: "Move to next week" }).click();
  await expect(row).toHaveAttribute("data-state", "moved");
  await expect(row).toContainText("Moved");

  await page.getByRole("button", { name: "Next week" }).click();
  await expect(page.getByTestId("plan-row")).toHaveCount(1);
  await expect(page.getByTestId("plan-row")).toContainText("To do");

  // The old card left To Do for the Moved column.
  await page.goto(`/w/${ws}/boards`);
  await page.getByRole("tab", { name: "Aronica" }).click();
  await expect(
    page.getByTestId("board-list-Moved").getByTestId("board-card-Roll up 2x"),
  ).toBeVisible();
  await expect(
    page.getByTestId("board-list-To Do").getByTestId("board-card-Roll up 2x"),
  ).toBeVisible();
});

test("weekly plan: a client's existing board is used, not a second one; cards open and drag from anywhere", async ({
  page: owner,
  browser,
}) => {
  test.setTimeout(150_000);

  await signUp(owner, "Admin Owner");
  await createWorkspaceAndOpen(owner, "Plan Board Workspace");
  const ws = workspaceIdFrom(owner);
  const ops = await seedMember(ws, "Otto Ops", "operations_manager");
  const amer = await seedMember(ws, "Amer Staff", "employee");
  await db.insert(schema.clients).values({ workspaceId: ws, name: "NAS", color: "#16a34a" });

  // The team made the client's board by hand, before the plan existed.
  const page = await pageAs(browser, ops, ws);
  await page.getByRole("link", { name: "Boards", exact: true }).click();
  await page.getByTestId("new-board").click();
  await page.getByPlaceholder("Board name").fill("nas");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "nas" })).toBeVisible();

  await page.goto(`/w/${ws}/weekly-plan`);
  const form = page.getByTestId("plan-add-row");
  await form.getByLabel("Client", { exact: true }).selectOption({ label: "NAS" });
  await form.getByLabel("Project", { exact: true }).fill("NAS Web");
  await form.getByLabel("Assign to").fill("Amer");
  await form.getByLabel("Assign to").press("Enter");
  await form.getByLabel("Due", { exact: true }).fill(kosovoToday());
  await form.getByRole("button", { name: "Add row" }).click();
  await expect(page.getByTestId("plan-row")).toHaveCount(1);

  // Still one board for NAS, and the card is on it.
  await page.goto(`/w/${ws}/boards`);
  await expect(page.getByRole("tab", { name: /nas/i })).toHaveCount(1);
  await page.getByRole("tab", { name: "nas" }).click();
  const card = page.getByTestId("board-list-To Do").getByTestId("board-card-NAS Web");
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS("cursor", "pointer");

  // Clicking anywhere on the card opens it, not only its title.
  const box = (await card.boundingBox())!;
  await page.mouse.click(box.x + box.width - 6, box.y + box.height - 6);
  await expect(page.getByTestId("task-detail-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("task-detail-panel")).toHaveCount(0);

  // Dragging from the card's corner moves it, and doesn't open it.
  const target = page.getByTestId("board-list-In Progress");
  const to = (await target.boundingBox())!;
  await page.mouse.move(box.x + box.width - 6, box.y + box.height - 6);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height + 20, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 10 });
  await page.mouse.up();
  await expect(target.getByTestId("board-card-NAS Web")).toBeVisible();
  await expect(page.getByTestId("task-detail-panel")).toHaveCount(0);

  // This board has an approval step: Amer's Done asks Ops to approve.
  const amerPage = await pageAs(browser, amer, ws);
  await amerPage.goto(`/w/${ws}/my-tasks`);
  await amerPage.getByTestId("my-week-row").getByLabel("Status of NAS Web").selectOption("done");
  await page.goto(`/w/${ws}/weekly-plan`);
  const status = page.getByTestId("plan-row").getByLabel("Status of NAS Web");
  await expect(status).toHaveValue("review", { timeout: 30_000 });
  await status.selectOption("done");
  await expect(page.getByTestId("plan-row")).toHaveAttribute("data-state", "done");
});
