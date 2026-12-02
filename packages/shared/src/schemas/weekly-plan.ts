import { z } from "zod";
import { mondayOf, PLAN_SETTABLE_STATUSES } from "../weekly-plan";

const workspaceId = z.string().uuid();
const taskId = z.string().uuid();
const date = z.string().date();
/** Any day of the week is accepted and stored as its Monday. */
const week = date.transform((d) => mondayOf(d));
const project = z.string().trim().min(1).max(500);
const details = z.string().trim().max(2000);
const assigneeIds = z.array(z.string().uuid()).max(30);

export const planWeekSchema = z.object({ workspaceId, week });

export const addPlanRowSchema = z
  .object({
    workspaceId,
    week,
    clientId: z.string().uuid(),
    project,
    details: details.default(""),
    assigneeIds: assigneeIds.default([]),
    startDate: date.nullable().default(null),
    dueDate: date,
    onBoard: z.boolean().default(true),
  })
  .refine((v) => !v.startDate || v.startDate <= v.dueDate, {
    message: "The range starts after it ends",
    path: ["startDate"],
  });

export const updatePlanRowSchema = z.object({
  taskId,
  clientId: z.string().uuid().optional(),
  project: project.optional(),
  details: details.optional(),
  startDate: date.nullable().optional(),
  dueDate: date.optional(),
});

export const setPlanAssigneesSchema = z.object({ taskId, assigneeIds });

export const setPlanStatusSchema = z.object({ taskId, status: z.enum(PLAN_SETTABLE_STATUSES) });

/** Put a row right after `afterTaskId` in its client group; null = first. */
export const reorderPlanRowSchema = z.object({ taskId, afterTaskId: z.string().uuid().nullable() });

export const movePlanGroupSchema = z.object({
  workspaceId,
  week,
  clientId: z.string().uuid().nullable(),
  direction: z.enum(["up", "down"]),
});

export const copyPlanRowsSchema = z.object({
  workspaceId,
  week,
  taskIds: z.array(taskId).min(1).max(300),
});

export const planTaskIdSchema = z.object({ taskId });

export const planProjectSuggestionsSchema = z.object({ clientId: z.string().uuid() });

export const planSettingsSchema = z.object({ workspaceId, notifyCeos: z.boolean() });

export const planTvSchema = z.object({
  token: z.string().min(20).max(200),
  week: week.optional(),
});
