import { db, schema } from "@canvas/db";
import {
  CLIENT_BOARD_LISTS,
  CLIENT_BOARD_STATUSES,
  columnForStatusKind,
  columnStatusKind,
  foldForMatch,
  planStatusOf,
  type StatusKind,
} from "@canvas/shared";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";
import type { SessionUser } from "../auth/session";
import { logActivity } from "./activity";
import { runAutomationsForTrigger } from "./automation-runner";
import { listActiveMemberIdsWithRole } from "./membership";
import { notifyUsers } from "./notify";
import { nextOrderKey } from "./order";
import { canPeopleAction } from "./permissions";
import { publish } from "./realtime";
import { columnMoveForStatus, moveSubtasksWithCard } from "./task-column";
import { firstStatusOfKind, lastTaskOrderKey } from "./task-queries";
import { assertStatusTransition, getAssigneeIds, isTaskApprover } from "./task-transition";
import { computeCompletedAt } from "./task-update";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Ops, CEOs and Admin edit the plan; everyone else reads it. */
export function canManagePlan(user: SessionUser, workspaceId: string) {
  return canPeopleAction(user, workspaceId, "weeklyPlan:manage");
}

/**
 * The one rule for plan rows, wherever they're changed (plan, board, task
 * panel, My week): managers change anything; an assignee may change the
 * status of their own row and nothing else; everyone else is refused.
 * Tasks on no plan are untouched by this.
 */
export async function assertPlanTaskChange(
  user: SessionUser,
  workspaceId: string,
  task: { id: string; planWeek: string | null },
  change: "status" | "edit",
) {
  if (!task.planWeek) return;
  if (await canManagePlan(user, workspaceId)) return;
  if (change === "status" && (await getAssigneeIds(task.id)).includes(user.id)) return;
  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      change === "status"
        ? "Only the people on this plan task can change its status"
        : "Only the Operations Manager, CEOs and Admin can change plan tasks",
  });
}

async function lastSpaceOrderKey(workspaceId: string) {
  const [last] = await db
    .select({ orderKey: schema.spaces.orderKey })
    .from(schema.spaces)
    .where(and(eq(schema.spaces.workspaceId, workspaceId), isNull(schema.spaces.deletedAt)))
    .orderBy(desc(schema.spaces.orderKey))
    .limit(1);
  return last?.orderKey ?? null;
}

/** A board whose columns are To Do / In Progress / Done / Moved, with no review step. */
async function insertPlanBoardLists(tx: Tx, spaceId: string, names: readonly string[]) {
  let listKey: string | null = null;
  for (const name of names) {
    listKey = nextOrderKey(listKey);
    const [list] = await tx
      .insert(schema.lists)
      .values({ spaceId, name, orderKey: listKey })
      .returning({ id: schema.lists.id });
    if (!list) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    let statusKey: string | null = null;
    for (const status of CLIENT_BOARD_STATUSES) {
      statusKey = nextOrderKey(statusKey);
      await tx.insert(schema.statuses).values({ listId: list.id, ...status, orderKey: statusKey });
    }
  }
}

async function findBoard(where: ReturnType<typeof and>) {
  const [row] = await db
    .select({ id: schema.spaces.id })
    .from(schema.spaces)
    .where(and(where, isNull(schema.spaces.deletedAt)))
    .limit(1);
  return row?.id ?? null;
}

/** Postgres unique_violation: someone else made the same board a moment ago. */
function isUniqueViolation(err: unknown) {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === "23505";
}

/** The client's own board, made on first use. One per client (unique index). */
export async function ensureClientBoard(workspaceId: string, clientId: string, actorId: string) {
  const existing = await findBoard(eq(schema.spaces.clientId, clientId));
  if (existing) return existing;
  const client = await db.query.clients.findFirst({
    where: and(eq(schema.clients.id, clientId), eq(schema.clients.workspaceId, workspaceId)),
  });
  if (!client) throw new TRPCError({ code: "BAD_REQUEST", message: "That client isn't available" });
  const adopted = await adoptNamedBoard(workspaceId, client, actorId);
  if (adopted) return adopted;
  try {
    const spaceId = await db.transaction(async (tx) => {
      const [space] = await tx
        .insert(schema.spaces)
        .values({
          workspaceId,
          name: client.name,
          clientId,
          orderKey: nextOrderKey(await lastSpaceOrderKey(workspaceId)),
        })
        .returning({ id: schema.spaces.id });
      if (!space) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await insertPlanBoardLists(tx, space.id, CLIENT_BOARD_LISTS);
      return space.id;
    });
    await logActivity(workspaceId, actorId, "space", spaceId, "space.created", { clientId });
    await publish(workspaceId, { entity: "hierarchy", id: spaceId, workspaceId, kind: "created" });
    return spaceId;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const raced = await findBoard(eq(schema.spaces.clientId, clientId));
    if (!raced) throw err;
    return raced;
  }
}

/**
 * A board the team already made for this client (named after it, or one of
 * its other names; accents and case ignored) becomes its client board, so the
 * plan never makes a second one. The oldest unlinked match wins.
 */
async function adoptNamedBoard(
  workspaceId: string,
  client: { id: string; name: string; aliases: string[] },
  actorId: string,
) {
  const names = new Set([client.name, ...client.aliases].map((n) => foldForMatch(n.trim())));
  const boards = await db
    .select({ id: schema.spaces.id, name: schema.spaces.name })
    .from(schema.spaces)
    .where(
      and(
        eq(schema.spaces.workspaceId, workspaceId),
        isNull(schema.spaces.clientId),
        eq(schema.spaces.planOnly, false),
        isNull(schema.spaces.deletedAt),
      ),
    )
    .orderBy(asc(schema.spaces.createdAt));
  const match = boards.find((b) => names.has(foldForMatch(b.name.trim())));
  if (!match) return null;
  try {
    const [linked] = await db
      .update(schema.spaces)
      .set({ clientId: client.id, updatedAt: new Date() })
      .where(and(eq(schema.spaces.id, match.id), isNull(schema.spaces.clientId)))
      .returning({ id: schema.spaces.id });
    if (!linked) return null;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return findBoard(eq(schema.spaces.clientId, client.id));
  }
  await logActivity(workspaceId, actorId, "space", match.id, "space.client_linked", {
    clientId: client.id,
  });
  await publish(workspaceId, { entity: "hierarchy", id: match.id, workspaceId, kind: "updated" });
  return match.id;
}

/**
 * One-off repair: a client board the plan made while the team's own board for
 * that client already existed. Links the older board, moves every card onto
 * it (same status kind, same column), puts the people on it and archives the
 * duplicate. Returns what it moved; with `apply: false` changes nothing.
 */
export async function mergeDuplicateClientBoards(opts: { apply: boolean }) {
  const planBoards = await db
    .select({
      id: schema.spaces.id,
      name: schema.spaces.name,
      workspaceId: schema.spaces.workspaceId,
      clientId: schema.spaces.clientId,
      createdAt: schema.spaces.createdAt,
    })
    .from(schema.spaces)
    .where(and(isNull(schema.spaces.deletedAt), ne(schema.spaces.planOnly, true)));
  const report: { from: string; to: string; name: string; cards: number }[] = [];
  for (const board of planBoards.filter((b) => b.clientId)) {
    const older = planBoards
      .filter(
        (b) =>
          !b.clientId &&
          b.workspaceId === board.workspaceId &&
          b.createdAt < board.createdAt &&
          foldForMatch(b.name.trim()) === foldForMatch(board.name.trim()),
      )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
    if (!older) continue;
    const cards = await db
      .select({
        id: schema.tasks.id,
        listId: schema.tasks.listId,
        completedAt: schema.tasks.completedAt,
        kind: schema.statuses.kind,
      })
      .from(schema.tasks)
      .innerJoin(schema.lists, eq(schema.lists.id, schema.tasks.listId))
      .innerJoin(schema.statuses, eq(schema.statuses.id, schema.tasks.statusId))
      .where(
        and(
          eq(schema.lists.spaceId, board.id),
          isNull(schema.tasks.deletedAt),
          isNull(schema.tasks.parentTaskId),
        ),
      );
    report.push({ from: board.id, to: older.id, name: board.name, cards: cards.length });
    if (!opts.apply) continue;

    // The unique index allows one live client board: free it, then link the older one.
    await db
      .update(schema.spaces)
      .set({ clientId: null, deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(schema.spaces.id, board.id));
    await db
      .update(schema.spaces)
      .set({ clientId: board.clientId, updatedAt: new Date() })
      .where(eq(schema.spaces.id, older.id));
    for (const card of cards) {
      // A moved row has no Moved column on the team's board; it waits in Done.
      const placement = await boardPlacement(older.id, card.kind);
      await db
        .update(schema.tasks)
        .set({
          listId: placement.listId,
          statusId: placement.statusId,
          orderKey: nextOrderKey(await lastTaskOrderKey(placement.listId, placement.statusId)),
          updatedAt: new Date(),
        })
        .where(eq(schema.tasks.id, card.id));
      await moveSubtasksWithCard(card.id, placement.listId);
      for (const userId of await getAssigneeIds(card.id)) {
        await db
          .insert(schema.spaceMembers)
          .values({ spaceId: older.id, userId, addedBy: null })
          .onConflictDoNothing();
      }
    }
    await publish(board.workspaceId, {
      entity: "hierarchy",
      id: older.id,
      workspaceId: board.workspaceId,
      kind: "updated",
    });
  }
  return report;
}

/** The hidden board for rows kept off the boards. One per workspace. */
export async function ensurePlanOnlyBoard(workspaceId: string) {
  const where = and(eq(schema.spaces.workspaceId, workspaceId), eq(schema.spaces.planOnly, true));
  const existing = await findBoard(where);
  if (existing) return existing;
  try {
    return await db.transaction(async (tx) => {
      const [space] = await tx
        .insert(schema.spaces)
        .values({
          workspaceId,
          name: "Weekly plan (not on a board)",
          planOnly: true,
          orderKey: nextOrderKey(await lastSpaceOrderKey(workspaceId)),
        })
        .returning({ id: schema.spaces.id });
      if (!space) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
      await insertPlanBoardLists(tx, space.id, ["Weekly plan"]);
      return space.id;
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const raced = await findBoard(where);
    if (!raced) throw err;
    return raced;
  }
}

/**
 * Where a card with status `kind` sits on a board: the column for that kind
 * (or the first column), and that column's status of the kind (or its first).
 */
export async function boardPlacement(spaceId: string, kind: StatusKind) {
  const lists = await db
    .select({ id: schema.lists.id, name: schema.lists.name })
    .from(schema.lists)
    .where(
      and(
        eq(schema.lists.spaceId, spaceId),
        isNull(schema.lists.archivedAt),
        isNull(schema.lists.deletedAt),
      ),
    )
    .orderBy(asc(schema.lists.orderKey));
  const list = columnForStatusKind(lists, kind) ?? lists[0];
  if (!list) throw new TRPCError({ code: "BAD_REQUEST", message: "That board has no columns" });
  const statuses = await db
    .select({ id: schema.statuses.id, kind: schema.statuses.kind })
    .from(schema.statuses)
    .where(eq(schema.statuses.listId, list.id))
    .orderBy(asc(schema.statuses.orderKey));
  const status = statuses.find((s) => s.kind === kind) ?? statuses[0];
  if (!status) throw new TRPCError({ code: "BAD_REQUEST", message: "That column has no statuses" });
  // A board without a Moved column keeps carried-over cards in Done.
  if (kind === "closed" && status.kind !== "closed") return boardPlacement(spaceId, "done");
  return { listId: list.id, statusId: status.id, statusKind: status.kind };
}

/** People who hear about plan status changes: Ops, plus CEOs when switched on. */
async function planWatcherIds(workspaceId: string) {
  const workspace = await db.query.workspaces.findFirst({
    where: eq(schema.workspaces.id, workspaceId),
    columns: { planNotifyCeos: true },
  });
  const ops = await listActiveMemberIdsWithRole(workspaceId, "operations_manager");
  const ceos = workspace?.planNotifyCeos
    ? await listActiveMemberIdsWithRole(workspaceId, "ceo")
    : [];
  return [...ops, ...ceos];
}

/**
 * After a plan row's status changed. Returns true for any plan row, so the
 * caller skips the generic "finished a task" notice (no double bell). Only
 * an assignee's own change is announced: "Olsi finished Theme Festive — Zone Club".
 */
export async function notifyPlanStatusChange(
  workspaceId: string,
  actorId: string,
  task: {
    id: string;
    title: string;
    listId: string;
    clientId: string | null;
    planWeek: string | null;
  },
  toKind: StatusKind,
): Promise<boolean> {
  if (!task.planWeek) return false;
  if (!(await getAssigneeIds(task.id)).includes(actorId)) return true;
  const client = task.clientId
    ? await db.query.clients.findFirst({
        where: eq(schema.clients.id, task.clientId),
        columns: { name: true },
      })
    : null;
  const activity = await logActivity(workspaceId, actorId, "task", task.id, "plan.status_changed", {
    taskId: task.id,
    listId: task.listId,
    title: task.title,
    clientName: client?.name ?? null,
    status: planStatusOf(toKind, null),
  });
  const recipients = (await planWatcherIds(workspaceId)).filter((id) => id !== actorId);
  await notifyUsers(activity.id, recipients);
  return true;
}

/** Tells every open plan, TV and widget to refetch. */
export async function publishPlanChange(workspaceId: string) {
  await publish(workspaceId, {
    entity: "weeklyPlan",
    id: workspaceId,
    workspaceId,
    kind: "updated",
  });
}

/**
 * A plan row to To do / In progress / Done, from the plan, My week or the
 * Home checkbox. The caller has checked who may (assertPlanTaskChange); the
 * approval rules still apply, and the card moves to that status's column.
 */
export async function setPlanTaskStatus(
  user: SessionUser,
  workspaceId: string,
  task: typeof schema.tasks.$inferSelect,
  kind: StatusKind,
) {
  if (task.planMovedToTaskId) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This row moved to next week" });
  }
  const current = await db.query.statuses.findFirst({
    where: eq(schema.statuses.id, task.statusId),
  });
  const fromKind = current?.kind ?? "open";
  // On a board with an approval step, an assignee's "Done" asks for approval.
  if (
    kind === "done" &&
    fromKind !== "review" &&
    (await firstStatusOfKind(task.listId, "review")) &&
    !(await isTaskApprover(user, workspaceId, task, await getAssigneeIds(task.id)))
  ) {
    kind = "review";
  }
  if (fromKind === kind) return task;
  await assertStatusTransition(user, workspaceId, task, fromKind, kind);

  const target =
    (await columnMoveForStatus(task, kind)) ??
    (await firstStatusOfKind(task.listId, kind).then((s) =>
      s ? { listId: task.listId, statusId: s.id } : null,
    ));
  if (!target) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "This task's list has no such status" });
  }
  const [updated] = await db
    .update(schema.tasks)
    .set({
      listId: target.listId,
      statusId: target.statusId,
      orderKey: nextOrderKey(await lastTaskOrderKey(target.listId, target.statusId)),
      completedAt: computeCompletedAt(kind, task.completedAt, new Date()),
      updatedAt: new Date(),
    })
    .where(eq(schema.tasks.id, task.id))
    .returning();
  if (!updated) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  if (target.listId !== task.listId) await moveSubtasksWithCard(task.id, target.listId);

  await logActivity(workspaceId, user.id, "task", task.id, "task.updated", {
    status: planStatusOf(kind, null),
  });
  await notifyPlanStatusChange(workspaceId, user.id, updated, kind);
  await runAutomationsForTrigger(
    workspaceId,
    { type: "task_status_changed", toStatusKind: kind },
    updated,
  );
  await publish(workspaceId, { entity: "task", id: task.id, listId: task.listId, kind: "updated" });
  if (target.listId !== task.listId) {
    await publish(workspaceId, {
      entity: "task",
      id: task.id,
      listId: target.listId,
      kind: "updated",
    });
  }
  return updated;
}

/** On a client board the columns are statuses: the kind a drop into `listId` sets, else null. */
export async function clientBoardColumnKind(listId: string): Promise<StatusKind | null> {
  const [row] = await db
    .select({ name: schema.lists.name, clientId: schema.spaces.clientId })
    .from(schema.lists)
    .innerJoin(schema.spaces, eq(schema.spaces.id, schema.lists.spaceId))
    .where(eq(schema.lists.id, listId));
  if (!row?.clientId) return null;
  return (columnStatusKind(row.name) as StatusKind | null) ?? null;
}
