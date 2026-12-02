import { createHash, randomBytes } from "node:crypto";
import { db, schema } from "@canvas/db";
import {
  columnStatusKind,
  addPlanDays,
  addPlanRowSchema,
  copyPlanRowsSchema,
  currentPlanWeek,
  formatPlanDay,
  isLateAssignee,
  kosovoToday,
  movePlanGroupSchema,
  PLAN_STATUS_KIND,
  plainTextToDoc,
  planProjectSuggestionsSchema,
  planSettingsSchema,
  planStatusOf,
  planTaskIdSchema,
  planTvSchema,
  planWeekSchema,
  reorderPlanRowSchema,
  setPlanAssigneesSchema,
  setPlanStatusSchema,
  shiftPlanDate,
  updatePlanRowSchema,
} from "@canvas/shared";
import { TRPCError } from "@trpc/server";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { logActivity } from "../../lib/activity";
import { runAutomationsForTrigger } from "../../lib/automation-runner";
import { getMembershipRole } from "../../lib/membership";
import { notifyUsers } from "../../lib/notify";
import { nextOrderKey } from "../../lib/order";
import { addBoardMember, assertCanPeople, requireActiveMember } from "../../lib/permissions";
import { extractPlainText } from "../../lib/plain-text";
import { publish } from "../../lib/realtime";
import { columnMoveForStatus, moveSubtasksWithCard } from "../../lib/task-column";
import { firstStatusOfKind, lastTaskOrderKey, requireTask } from "../../lib/task-queries";
import { computeCompletedAt, isDoneKind } from "../../lib/task-update";
import {
  assertPlanTaskChange,
  boardPlacement,
  canManagePlan,
  ensureClientBoard,
  ensurePlanOnlyBoard,
  publishPlanChange,
  setPlanTaskStatus,
} from "../../lib/weekly-plan";
import { protectedProcedure, publicProcedure, router } from "../trpc";

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/** Every plan row of a week (or the given tasks), in plan order, with what each view shows. */
async function loadPlanRows(workspaceId: string, filter: { week: string } | { taskIds: string[] }) {
  const rows = await db
    .select({
      id: schema.tasks.id,
      title: schema.tasks.title,
      details: schema.tasks.descriptionText,
      clientId: schema.tasks.clientId,
      clientName: schema.clients.name,
      clientColor: schema.clients.color,
      startDate: schema.tasks.startDate,
      dueDate: schema.tasks.dueDate,
      statusKind: schema.statuses.kind,
      movedToTaskId: schema.tasks.planMovedToTaskId,
      planWeek: schema.tasks.planWeek,
      planOrderKey: schema.tasks.planOrderKey,
      listId: schema.tasks.listId,
      spaceId: schema.spaces.id,
      boardName: schema.spaces.name,
      planOnly: schema.spaces.planOnly,
      createdAt: schema.tasks.createdAt,
    })
    .from(schema.tasks)
    .innerJoin(schema.statuses, eq(schema.statuses.id, schema.tasks.statusId))
    .innerJoin(schema.lists, eq(schema.lists.id, schema.tasks.listId))
    .innerJoin(schema.spaces, eq(schema.spaces.id, schema.lists.spaceId))
    .leftJoin(schema.clients, eq(schema.clients.id, schema.tasks.clientId))
    .where(
      and(
        eq(schema.spaces.workspaceId, workspaceId),
        "week" in filter
          ? eq(schema.tasks.planWeek, filter.week)
          : and(inArray(schema.tasks.id, filter.taskIds), isNotNull(schema.tasks.planWeek)),
        isNull(schema.tasks.deletedAt),
        isNull(schema.lists.deletedAt),
        isNull(schema.spaces.deletedAt),
      ),
    )
    .orderBy(asc(schema.tasks.planOrderKey), asc(schema.tasks.createdAt));

  const ids = rows.map((r) => r.id);
  const assignees =
    ids.length === 0
      ? []
      : await db
          .select({
            taskId: schema.taskAssignees.taskId,
            userId: schema.users.id,
            name: schema.users.name,
            avatarUrl: schema.users.avatarUrl,
            addedAt: schema.taskAssignees.createdAt,
          })
          .from(schema.taskAssignees)
          .innerJoin(schema.users, eq(schema.users.id, schema.taskAssignees.userId))
          .where(inArray(schema.taskAssignees.taskId, ids))
          .orderBy(asc(schema.taskAssignees.createdAt));

  return rows.map(({ clientName, clientColor, statusKind, planOnly, ...row }) => ({
    ...row,
    client:
      row.clientId && clientName
        ? { id: row.clientId, name: clientName, color: clientColor! }
        : null,
    status: planStatusOf(statusKind, row.movedToTaskId),
    statusKind,
    onBoard: !planOnly,
    assignees: assignees
      .filter((a) => a.taskId === row.id)
      .map((a) => ({
        userId: a.userId,
        name: a.name,
        avatarUrl: a.avatarUrl,
        late: isLateAssignee(a.addedAt, row.createdAt),
      })),
  }));
}

export type PlanRow = Awaited<ReturnType<typeof loadPlanRows>>[number];

async function weekHolidays(workspaceId: string, week: string) {
  return db
    .select({ date: schema.publicHolidays.date, name: schema.publicHolidays.nameSq })
    .from(schema.publicHolidays)
    .where(
      and(
        eq(schema.publicHolidays.workspaceId, workspaceId),
        gte(schema.publicHolidays.date, week),
        lte(schema.publicHolidays.date, addPlanDays(week, 6)),
        isNull(schema.publicHolidays.deletedAt),
      ),
    )
    .orderBy(asc(schema.publicHolidays.date));
}

/** A plan task with the workspace it belongs to; refuses tasks on no plan. */
async function requirePlanTask(taskId: string) {
  const task = await requireTask(taskId);
  if (!task.planWeek) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "That task isn't on a weekly plan" });
  }
  const [placement] = await db
    .select({
      workspaceId: schema.spaces.workspaceId,
      spaceId: schema.spaces.id,
      spaceClientId: schema.spaces.clientId,
      planOnly: schema.spaces.planOnly,
    })
    .from(schema.lists)
    .innerJoin(schema.spaces, eq(schema.spaces.id, schema.lists.spaceId))
    .where(eq(schema.lists.id, task.listId));
  if (!placement) throw new TRPCError({ code: "NOT_FOUND" });
  return { task: { ...task, planWeek: task.planWeek }, ...placement };
}

async function requireActiveClient(workspaceId: string, clientId: string) {
  const client = await db.query.clients.findFirst({
    where: and(
      eq(schema.clients.id, clientId),
      eq(schema.clients.workspaceId, workspaceId),
      isNull(schema.clients.archivedAt),
    ),
  });
  if (!client) throw new TRPCError({ code: "BAD_REQUEST", message: "That client isn't available" });
  return client;
}

/** The week's rows as [id, clientId, key], in order — for placing a row. */
async function weekOrder(workspaceId: string, week: string) {
  const rows = await loadPlanRows(workspaceId, { week });
  return rows.map((r) => ({ id: r.id, clientId: r.clientId, key: r.planOrderKey }));
}

/** A key that puts a new row at the end of its client's group (a new group goes last). */
function keyAtGroupEnd(
  order: { id: string; clientId: string | null; key: string | null }[],
  clientId: string | null,
) {
  const lastIndex = order.map((r) => r.clientId).lastIndexOf(clientId);
  if (lastIndex === -1) return generateKeyBetween(order.at(-1)?.key ?? null, null);
  return generateKeyBetween(order[lastIndex]!.key, order[lastIndex + 1]?.key ?? null);
}

async function assertMembers(workspaceId: string, userIds: string[]) {
  for (const userId of userIds) {
    if (!(await getMembershipRole(workspaceId, userId))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Someone picked isn't a member" });
    }
  }
}

/** "You were added to Roll up 2x — Aronica, due Tue 17 Nov" (the bell builds the sentence). */
async function addAssignees(
  workspaceId: string,
  actorId: string,
  task: {
    id: string;
    title: string;
    listId: string;
    dueDate: string | null;
    clientId: string | null;
  },
  spaceId: string,
  userIds: string[],
  opts: { notify: boolean },
) {
  if (userIds.length === 0) return;
  await db
    .insert(schema.taskAssignees)
    .values(userIds.map((userId) => ({ taskId: task.id, userId, addedBy: actorId })))
    .onConflictDoNothing();
  for (const userId of userIds) await addBoardMember(spaceId, userId, actorId);
  const client = task.clientId
    ? await db.query.clients.findFirst({
        where: eq(schema.clients.id, task.clientId),
        columns: { name: true },
      })
    : null;
  const activity = await logActivity(workspaceId, actorId, "task", task.id, "task.assigned", {
    taskId: task.id,
    listId: task.listId,
    title: task.title,
    clientName: client?.name ?? null,
    dueDate: task.dueDate,
    plan: true,
  });
  if (opts.notify)
    await notifyUsers(
      activity.id,
      userIds.filter((id) => id !== actorId),
    );
}

/** A fresh to-do copy of a plan row in `week`: same board, people and text; dates moved. */
async function copyPlanRow(
  workspaceId: string,
  actorId: string,
  source: { id: string; listId: string; planWeek: string },
  week: string,
  planOrderKey: string,
  opts: { notify: boolean },
) {
  const original = await requireTask(source.id);
  const [list] = await db
    .select({ spaceId: schema.lists.spaceId })
    .from(schema.lists)
    .where(eq(schema.lists.id, original.listId));
  if (!list) throw new TRPCError({ code: "NOT_FOUND" });
  const shift = (Date.parse(week) - Date.parse(source.planWeek)) / 86_400_000;
  const placement = await boardPlacement(list.spaceId, "open");
  const [copy] = await db
    .insert(schema.tasks)
    .values({
      listId: placement.listId,
      title: original.title,
      descriptionJson: original.descriptionJson,
      descriptionText: original.descriptionText,
      clientId: original.clientId,
      clientSetManually: true,
      statusId: placement.statusId,
      orderKey: nextOrderKey(await lastTaskOrderKey(placement.listId, placement.statusId)),
      createdBy: actorId,
      startDate: shiftPlanDate(original.startDate, shift),
      dueDate: shiftPlanDate(original.dueDate, shift),
      dueTime: original.dueTime,
      priority: original.priority,
      planWeek: week,
      planOrderKey,
    })
    .returning();
  if (!copy) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
  await logActivity(workspaceId, actorId, "task", copy.id, "task.created", {
    copiedFrom: original.id,
  });
  const assigneeIds = (
    await db
      .select({ userId: schema.taskAssignees.userId })
      .from(schema.taskAssignees)
      .where(eq(schema.taskAssignees.taskId, original.id))
  ).map((a) => a.userId);
  await addAssignees(workspaceId, actorId, copy, list.spaceId, assigneeIds, opts);
  await publish(workspaceId, { entity: "task", id: copy.id, listId: copy.listId, kind: "created" });
  return copy;
}

async function movedFallback(listId: string) {
  const list = await db.query.lists.findFirst({ where: eq(schema.lists.id, listId) });
  if (!list || !columnStatusKind(list.name)) return null;
  const { listId: to, statusId } = await boardPlacement(list.spaceId, "closed");
  return { listId: to, statusId };
}

export const weeklyPlanRouter = router({
  /** The week's plan. Every member reads it; `canManage` shows the editing controls. */
  week: protectedProcedure.input(planWeekSchema).query(async ({ ctx, input }) => {
    await requireActiveMember(ctx.user, input.workspaceId);
    const [rows, holidays, workspace, canManage] = await Promise.all([
      loadPlanRows(input.workspaceId, { week: input.week }),
      weekHolidays(input.workspaceId, input.week),
      db.query.workspaces.findFirst({
        where: eq(schema.workspaces.id, input.workspaceId),
        columns: { name: true, planNotifyCeos: true, planTvTokenHash: true },
      }),
      canManagePlan(ctx.user, input.workspaceId),
    ]);
    return {
      week: input.week,
      today: kosovoToday(),
      rows,
      holidays,
      canManage,
      settings: canManage
        ? {
            notifyCeos: workspace?.planNotifyCeos ?? false,
            tvLinkActive: Boolean(workspace?.planTvTokenHash),
          }
        : null,
    };
  }),

  /** "My week": the caller's own rows this week, soonest deadline first. */
  myWeek: protectedProcedure
    .input(z.object({ workspaceId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      await requireActiveMember(ctx.user, input.workspaceId);
      const week = currentPlanWeek();
      const rows = await loadPlanRows(input.workspaceId, { week });
      return {
        week,
        today: kosovoToday(),
        rows: rows
          .filter((r) => r.assignees.some((a) => a.userId === ctx.user.id))
          .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")),
      };
    }),

  add: protectedProcedure.input(addPlanRowSchema).mutation(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
    const client = await requireActiveClient(input.workspaceId, input.clientId);
    const assigneeIds = [...new Set(input.assigneeIds)];
    await assertMembers(input.workspaceId, assigneeIds);

    const spaceId = input.onBoard
      ? await ensureClientBoard(input.workspaceId, client.id, ctx.user.id)
      : await ensurePlanOnlyBoard(input.workspaceId);
    const placement = await boardPlacement(spaceId, "open");
    const order = await weekOrder(input.workspaceId, input.week);
    const descriptionJson = input.details ? plainTextToDoc(input.details) : null;

    const [task] = await db
      .insert(schema.tasks)
      .values({
        listId: placement.listId,
        title: input.project,
        descriptionJson,
        descriptionText: descriptionJson ? extractPlainText(descriptionJson) : null,
        clientId: client.id,
        clientSetManually: true,
        statusId: placement.statusId,
        orderKey: nextOrderKey(await lastTaskOrderKey(placement.listId, placement.statusId)),
        createdBy: ctx.user.id,
        startDate: input.startDate,
        dueDate: input.dueDate,
        planWeek: input.week,
        planOrderKey: keyAtGroupEnd(order, client.id),
      })
      .returning();
    if (!task) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    await logActivity(input.workspaceId, ctx.user.id, "task", task.id, "task.created", {
      planWeek: input.week,
    });
    await addAssignees(input.workspaceId, ctx.user.id, task, spaceId, assigneeIds, {
      notify: true,
    });
    await runAutomationsForTrigger(input.workspaceId, { type: "task_created" }, task);
    await publish(input.workspaceId, {
      entity: "task",
      id: task.id,
      listId: task.listId,
      kind: "created",
    });
    return task;
  }),

  update: protectedProcedure.input(updatePlanRowSchema).mutation(async ({ ctx, input }) => {
    const { task, workspaceId, spaceClientId } = await requirePlanTask(input.taskId);
    await assertCanPeople(ctx.user, workspaceId, "weeklyPlan:manage");

    const startDate = input.startDate !== undefined ? input.startDate : task.startDate;
    const dueDate = input.dueDate ?? task.dueDate;
    if (startDate && dueDate && startDate > dueDate) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "The range starts after it ends" });
    }

    // A row on its client's board follows its client to the new client's board.
    let move: { listId: string; statusId: string } | undefined;
    let planOrderKey: string | undefined;
    if (input.clientId !== undefined && input.clientId !== task.clientId) {
      await requireActiveClient(workspaceId, input.clientId);
      if (spaceClientId) {
        const status = await db.query.statuses.findFirst({
          where: eq(schema.statuses.id, task.statusId),
        });
        const spaceId = await ensureClientBoard(workspaceId, input.clientId, ctx.user.id);
        const placement = await boardPlacement(spaceId, status?.kind ?? "open");
        move = { listId: placement.listId, statusId: placement.statusId };
        for (const userId of await assigneeIdsOf(task.id)) {
          await addBoardMember(spaceId, userId, ctx.user.id);
        }
      }
      const order = (await weekOrder(workspaceId, task.planWeek)).filter((r) => r.id !== task.id);
      planOrderKey = keyAtGroupEnd(order, input.clientId);
    }

    const descriptionJson =
      input.details !== undefined
        ? input.details
          ? plainTextToDoc(input.details)
          : null
        : undefined;

    const [updated] = await db
      .update(schema.tasks)
      .set({
        ...(input.project !== undefined ? { title: input.project } : {}),
        ...(descriptionJson !== undefined
          ? {
              descriptionJson,
              descriptionText: descriptionJson ? extractPlainText(descriptionJson) : null,
            }
          : {}),
        ...(input.clientId !== undefined
          ? { clientId: input.clientId, clientSetManually: true }
          : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(planOrderKey ? { planOrderKey } : {}),
        ...(move
          ? {
              ...move,
              orderKey: nextOrderKey(await lastTaskOrderKey(move.listId, move.statusId)),
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.tasks.id, task.id))
      .returning();
    if (!updated) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR" });

    if (move) await moveSubtasksWithCard(task.id, move.listId);
    await logActivity(workspaceId, ctx.user.id, "task", task.id, "task.updated", {
      plan: Object.keys(input).filter((k) => k !== "taskId"),
    });
    await publish(workspaceId, {
      entity: "task",
      id: task.id,
      listId: task.listId,
      kind: "updated",
    });
    if (move) {
      await publish(workspaceId, {
        entity: "task",
        id: task.id,
        listId: move.listId,
        kind: "updated",
      });
    }
    return updated;
  }),

  /** The row's people, as a whole list: new ones are told, removed ones dropped. */
  setAssignees: protectedProcedure
    .input(setPlanAssigneesSchema)
    .mutation(async ({ ctx, input }) => {
      const { task, workspaceId, spaceId } = await requirePlanTask(input.taskId);
      await assertCanPeople(ctx.user, workspaceId, "weeklyPlan:manage");
      const wanted = [...new Set(input.assigneeIds)];
      await assertMembers(workspaceId, wanted);
      const current = await assigneeIdsOf(task.id);
      const added = wanted.filter((id) => !current.includes(id));
      const removed = current.filter((id) => !wanted.includes(id));

      if (removed.length > 0) {
        await db
          .delete(schema.taskAssignees)
          .where(
            and(
              eq(schema.taskAssignees.taskId, task.id),
              inArray(schema.taskAssignees.userId, removed),
            ),
          );
        await logActivity(workspaceId, ctx.user.id, "task", task.id, "task.unassigned", {
          userIds: removed,
        });
      }
      await addAssignees(workspaceId, ctx.user.id, task, spaceId, added, { notify: true });
      await publish(workspaceId, {
        entity: "task",
        id: task.id,
        listId: task.listId,
        kind: "updated",
      });
      return { added: added.length, removed: removed.length };
    }),

  /**
   * To do / In progress / Done, from the plan, the TV-side widget or My week.
   * Managers, or the row's own assignees. The card moves to that column.
   */
  setStatus: protectedProcedure.input(setPlanStatusSchema).mutation(async ({ ctx, input }) => {
    const { task, workspaceId } = await requirePlanTask(input.taskId);
    await assertPlanTaskChange(ctx.user, workspaceId, task, "status");
    if (task.planMovedToTaskId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "This row moved to next week" });
    }
    return setPlanTaskStatus(ctx.user, workspaceId, task, PLAN_STATUS_KIND[input.status]);
  }),

  /** Drag within a client group: right after `afterTaskId`, or first. */
  reorder: protectedProcedure.input(reorderPlanRowSchema).mutation(async ({ ctx, input }) => {
    const { task, workspaceId } = await requirePlanTask(input.taskId);
    await assertCanPeople(ctx.user, workspaceId, "weeklyPlan:manage");
    const order = (await weekOrder(workspaceId, task.planWeek)).filter((r) => r.id !== task.id);
    let key: string;
    if (input.afterTaskId) {
      const index = order.findIndex((r) => r.id === input.afterTaskId);
      if (index === -1 || order[index]!.clientId !== task.clientId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Rows move within their client" });
      }
      key = generateKeyBetween(order[index]!.key, order[index + 1]?.key ?? null);
    } else {
      const first = order.findIndex((r) => r.clientId === task.clientId);
      if (first === -1) return { id: task.id };
      key = generateKeyBetween(order[first - 1]?.key ?? null, order[first]!.key);
    }
    await db
      .update(schema.tasks)
      .set({ planOrderKey: key, updatedAt: new Date() })
      .where(eq(schema.tasks.id, task.id));
    await logActivity(workspaceId, ctx.user.id, "task", task.id, "plan.reordered");
    await publishPlanChange(workspaceId);
    return { id: task.id };
  }),

  /** A whole client group up or down the plan. */
  moveGroup: protectedProcedure.input(movePlanGroupSchema).mutation(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
    const order = await weekOrder(input.workspaceId, input.week);
    const groups: { clientId: string | null; ids: string[] }[] = [];
    for (const row of order) {
      const group = groups.find((g) => g.clientId === row.clientId);
      if (group) group.ids.push(row.id);
      else groups.push({ clientId: row.clientId, ids: [row.id] });
    }
    const index = groups.findIndex((g) => g.clientId === input.clientId);
    const swapWith = input.direction === "up" ? index - 1 : index + 1;
    if (index === -1 || swapWith < 0 || swapWith >= groups.length) return { moved: false };
    [groups[index], groups[swapWith]] = [groups[swapWith]!, groups[index]!];
    const ids = groups.flatMap((g) => g.ids);
    const keys = generateNKeysBetween(null, null, ids.length);
    await db.transaction(async (tx) => {
      for (const [i, id] of ids.entries()) {
        await tx
          .update(schema.tasks)
          .set({ planOrderKey: keys[i]! })
          .where(eq(schema.tasks.id, id));
      }
    });
    await logActivity(
      input.workspaceId,
      ctx.user.id,
      "workspace",
      input.workspaceId,
      "plan.reordered",
      {
        week: input.week,
        clientId: input.clientId,
      },
    );
    await publishPlanChange(input.workspaceId);
    return { moved: true };
  }),

  /**
   * Unfinished at the week's end: a fresh copy goes on next week's plan and
   * this row shows as Moved (its card goes to the Moved column).
   */
  moveToNextWeek: protectedProcedure.input(planTaskIdSchema).mutation(async ({ ctx, input }) => {
    const { task, workspaceId } = await requirePlanTask(input.taskId);
    await assertCanPeople(ctx.user, workspaceId, "weeklyPlan:manage");
    if (task.planMovedToTaskId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Already moved to next week" });
    }
    const current = await db.query.statuses.findFirst({
      where: eq(schema.statuses.id, task.statusId),
    });
    if (current && isDoneKind(current.kind)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Finished rows stay in their week" });
    }
    const nextWeek = addPlanDays(task.planWeek, 7);
    const order = await weekOrder(workspaceId, nextWeek);
    const copy = await copyPlanRow(
      workspaceId,
      ctx.user.id,
      { id: task.id, listId: task.listId, planWeek: task.planWeek },
      nextWeek,
      keyAtGroupEnd(order, task.clientId),
      { notify: false },
    );

    const closed =
      (await columnMoveForStatus(task, "closed")) ??
      (await firstStatusOfKind(task.listId, "closed").then((s) =>
        s ? { listId: task.listId, statusId: s.id } : null,
      )) ??
      // A team board without a Moved column: the old card goes to Done.
      (await movedFallback(task.listId));
    await db
      .update(schema.tasks)
      .set({
        planMovedToTaskId: copy.id,
        ...(closed
          ? {
              ...closed,
              orderKey: nextOrderKey(await lastTaskOrderKey(closed.listId, closed.statusId)),
              completedAt: computeCompletedAt("closed", task.completedAt, new Date()),
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(schema.tasks.id, task.id));
    if (closed && closed.listId !== task.listId) await moveSubtasksWithCard(task.id, closed.listId);
    await logActivity(workspaceId, ctx.user.id, "task", task.id, "plan.moved", {
      toTaskId: copy.id,
      toWeek: nextWeek,
    });
    await publish(workspaceId, {
      entity: "task",
      id: task.id,
      listId: task.listId,
      kind: "updated",
    });
    await publishPlanChange(workspaceId);
    return { copyId: copy.id, week: nextWeek };
  }),

  /** Last week's rows, for Copy last week's checklist. */
  copyCandidates: protectedProcedure.input(planWeekSchema).query(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
    const rows = await loadPlanRows(input.workspaceId, { week: addPlanDays(input.week, -7) });
    return rows.filter((r) => r.status !== "moved");
  }),

  /** Copies chosen rows of last week into this week as new to-do tasks, dates +7. */
  copyFromLastWeek: protectedProcedure
    .input(copyPlanRowsSchema)
    .mutation(async ({ ctx, input }) => {
      await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
      const lastWeek = addPlanDays(input.week, -7);
      const sources = (await loadPlanRows(input.workspaceId, { taskIds: input.taskIds })).filter(
        (r) => r.planWeek === lastWeek,
      );
      if (sources.length !== new Set(input.taskIds).size) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only last week's rows can be copied",
        });
      }
      const order = await weekOrder(input.workspaceId, input.week);
      const created: string[] = [];
      for (const source of sources) {
        const key = keyAtGroupEnd(order, source.clientId);
        const copy = await copyPlanRow(
          input.workspaceId,
          ctx.user.id,
          { id: source.id, listId: source.listId, planWeek: lastWeek },
          input.week,
          key,
          { notify: true },
        );
        // Later copies of the same client land after this one.
        const at = order.map((r) => r.clientId).lastIndexOf(source.clientId);
        order.splice(at === -1 ? order.length : at + 1, 0, {
          id: copy.id,
          clientId: source.clientId,
          key,
        });
        created.push(copy.id);
      }
      await publishPlanChange(input.workspaceId);
      return { created: created.length };
    }),

  /** A row kept off the boards goes onto its client's board. */
  putOnBoard: protectedProcedure.input(planTaskIdSchema).mutation(async ({ ctx, input }) => {
    const { task, workspaceId, planOnly } = await requirePlanTask(input.taskId);
    await assertCanPeople(ctx.user, workspaceId, "weeklyPlan:manage");
    if (!planOnly) return { id: task.id };
    if (!task.clientId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a client first" });
    }
    const spaceId = await ensureClientBoard(workspaceId, task.clientId, ctx.user.id);
    const status = await db.query.statuses.findFirst({
      where: eq(schema.statuses.id, task.statusId),
    });
    const placement = await boardPlacement(spaceId, status?.kind ?? "open");
    await db
      .update(schema.tasks)
      .set({
        listId: placement.listId,
        statusId: placement.statusId,
        orderKey: nextOrderKey(await lastTaskOrderKey(placement.listId, placement.statusId)),
        updatedAt: new Date(),
      })
      .where(eq(schema.tasks.id, task.id));
    await moveSubtasksWithCard(task.id, placement.listId);
    for (const userId of await assigneeIdsOf(task.id)) {
      await addBoardMember(spaceId, userId, ctx.user.id);
    }
    await logActivity(workspaceId, ctx.user.id, "task", task.id, "task.moved", {
      taskId: task.id,
      fromListId: task.listId,
      toListId: placement.listId,
    });
    await publish(workspaceId, {
      entity: "task",
      id: task.id,
      listId: placement.listId,
      kind: "updated",
    });
    return { id: task.id };
  }),

  /** The client's recent projects, newest first, for the Project field. */
  projectSuggestions: protectedProcedure
    .input(planProjectSuggestionsSchema)
    .query(async ({ ctx, input }) => {
      const client = await db.query.clients.findFirst({
        where: eq(schema.clients.id, input.clientId),
        columns: { workspaceId: true },
      });
      if (!client) throw new TRPCError({ code: "NOT_FOUND" });
      await assertCanPeople(ctx.user, client.workspaceId, "weeklyPlan:manage");
      const rows = await db
        .select({ title: schema.tasks.title, last: sql<string>`max(${schema.tasks.createdAt})` })
        .from(schema.tasks)
        .where(
          and(
            eq(schema.tasks.clientId, input.clientId),
            isNotNull(schema.tasks.planWeek),
            isNull(schema.tasks.deletedAt),
          ),
        )
        .groupBy(schema.tasks.title)
        .orderBy(desc(sql`max(${schema.tasks.createdAt})`))
        .limit(15);
      return rows.map((r) => r.title);
    }),

  settings: protectedProcedure.input(planSettingsSchema).mutation(async ({ ctx, input }) => {
    await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
    await db
      .update(schema.workspaces)
      .set({ planNotifyCeos: input.notifyCeos })
      .where(eq(schema.workspaces.id, input.workspaceId));
    await logActivity(
      input.workspaceId,
      ctx.user.id,
      "workspace",
      input.workspaceId,
      "plan.settings",
      {
        notifyCeos: input.notifyCeos,
      },
    );
    return { notifyCeos: input.notifyCeos };
  }),

  /** A new TV link (the old one stops working). The token is shown once; only its hash is kept. */
  createTvLink: protectedProcedure
    .input(z.object({ workspaceId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
      const token = randomBytes(24).toString("base64url");
      await db
        .update(schema.workspaces)
        .set({ planTvTokenHash: hashToken(token) })
        .where(eq(schema.workspaces.id, input.workspaceId));
      await logActivity(
        input.workspaceId,
        ctx.user.id,
        "workspace",
        input.workspaceId,
        "plan.tv_link_created",
      );
      return { token };
    }),

  revokeTvLink: protectedProcedure
    .input(z.object({ workspaceId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      await assertCanPeople(ctx.user, input.workspaceId, "weeklyPlan:manage");
      await db
        .update(schema.workspaces)
        .set({ planTvTokenHash: null })
        .where(eq(schema.workspaces.id, input.workspaceId));
      await logActivity(
        input.workspaceId,
        ctx.user.id,
        "workspace",
        input.workspaceId,
        "plan.tv_link_revoked",
      );
      return { ok: true as const };
    }),

  /**
   * The office TV: no session, just the link's token, so it never logs out.
   * Read-only, and only what the paper plan already shows on the wall.
   */
  tv: publicProcedure.input(planTvSchema).query(async ({ input }) => {
    const workspace = await db.query.workspaces.findFirst({
      where: eq(schema.workspaces.planTvTokenHash, hashToken(input.token)),
      columns: { id: true, name: true },
    });
    if (!workspace)
      throw new TRPCError({ code: "UNAUTHORIZED", message: "This TV link was turned off" });
    const week = input.week ?? currentPlanWeek();
    const today = kosovoToday();
    const [rows, holidays] = await Promise.all([
      loadPlanRows(workspace.id, { week }),
      weekHolidays(workspace.id, week),
    ]);
    return {
      workspaceName: workspace.name,
      week,
      today,
      todayLabel: formatPlanDay(today),
      holidays,
      rows: rows.map((r) => ({
        id: r.id,
        title: r.title,
        details: r.details,
        clientId: r.clientId,
        client: r.client,
        startDate: r.startDate,
        dueDate: r.dueDate,
        status: r.status,
        assignees: r.assignees.map((a) => ({ userId: a.userId, name: a.name, late: a.late })),
      })),
    };
  }),
});

async function assigneeIdsOf(taskId: string) {
  const rows = await db
    .select({ userId: schema.taskAssignees.userId })
    .from(schema.taskAssignees)
    .where(eq(schema.taskAssignees.taskId, taskId));
  return rows.map((r) => r.userId);
}
