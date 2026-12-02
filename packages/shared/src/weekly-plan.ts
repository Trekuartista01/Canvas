// Weekly plan: the Operations Manager's paper table (Client, Project,
// Process/details, Assignees, Deadline) as a view of ordinary tasks. Dates are
// "YYYY-MM-DD" Kosovo calendar days; "today" comes from wallClock() in due.ts.
import { wallClock } from "./due";

/** Albanian weekday names, Sunday first (Date#getUTCDay order). */
export const ALBANIAN_WEEKDAYS = [
  "E Diel",
  "E Hënë",
  "E Martë",
  "E Mërkurë",
  "E Enjte",
  "E Premte",
  "E Shtunë",
] as const;

export const ALBANIAN_MONTHS = [
  "Janar",
  "Shkurt",
  "Mars",
  "Prill",
  "Maj",
  "Qershor",
  "Korrik",
  "Gusht",
  "Shtator",
  "Tetor",
  "Nëntor",
  "Dhjetor",
] as const;

function parts(date: string) {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return { y, m, d };
}

function utcNoon(date: string) {
  const { y, m, d } = parts(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

export function addPlanDays(date: string, days: number): string {
  const t = utcNoon(date);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function planWeekday(date: string): number {
  return utcNoon(date).getUTCDay();
}

/** The Monday of the week holding `date`. */
export function mondayOf(date: string): string {
  const weekday = planWeekday(date);
  return addPlanDays(date, weekday === 0 ? -6 : 1 - weekday);
}

/** Today in Kosovo. */
export function kosovoToday(now: Date = new Date()): string {
  return wallClock(now).date;
}

/** The Monday of this week in Kosovo. */
export function currentPlanWeek(now: Date = new Date()): string {
  return mondayOf(kosovoToday(now));
}

/** Monday to Friday of a plan week. */
export function planWorkDays(week: string): string[] {
  return [0, 1, 2, 3, 4].map((i) => addPlanDays(week, i));
}

function monthName(date: string) {
  return ALBANIAN_MONTHS[parts(date).m - 1]!;
}

/** "14–18 Nëntor", or "30 Nëntor – 4 Dhjetor" across months. */
export function formatPlanWeek(week: string): string {
  const friday = addPlanDays(week, 4);
  const a = parts(week);
  const b = parts(friday);
  if (a.m === b.m) return `${a.d}–${b.d} ${monthName(week)}`;
  return `${a.d} ${monthName(week)} – ${b.d} ${monthName(friday)}`;
}

/** "E Martë, 17 Nëntor". */
export function formatPlanDay(date: string): string {
  return `${ALBANIAN_WEEKDAYS[planWeekday(date)]}, ${parts(date).d} ${monthName(date)}`;
}

/** "E Martë 17" — compact, for the table's deadline column. */
export function formatPlanDayShort(date: string): string {
  return `${ALBANIAN_WEEKDAYS[planWeekday(date)]} ${parts(date).d}`;
}

/**
 * A row's deadline the way the paper writes it: "E Martë 17", or a range
 * "E Hënë 16 – E Premte 20". Null with no due date.
 */
export function formatPlanDeadline(startDate: string | null, dueDate: string | null) {
  if (!dueDate) return null;
  if (!startDate || startDate >= dueDate) return formatPlanDayShort(dueDate);
  return `${formatPlanDayShort(startDate)} – ${formatPlanDayShort(dueDate)}`;
}

export const PLAN_STATUSES = ["todo", "in_progress", "review", "done", "moved"] as const;
export type PlanStatus = (typeof PLAN_STATUSES)[number];

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  review: "Awaiting approval",
  done: "Done",
  moved: "Moved",
};

/** What the plan can set directly; Moved has its own action, review its own flow. */
export const PLAN_SETTABLE_STATUSES = ["todo", "in_progress", "done"] as const;
export type PlanSettableStatus = (typeof PLAN_SETTABLE_STATUSES)[number];

export const PLAN_STATUS_KIND: Record<PlanSettableStatus, "open" | "active" | "done"> = {
  todo: "open",
  in_progress: "active",
  done: "done",
};

/** A task's plan status from its status kind; carried over beats everything. */
export function planStatusOf(kind: string, movedToTaskId: string | null): PlanStatus {
  if (movedToTaskId) return "moved";
  if (kind === "active") return "in_progress";
  if (kind === "review") return "review";
  if (kind === "done" || kind === "closed") return "done";
  return "todo";
}

export type PlanDeadlineState = "done" | "moved" | "overdue" | "today" | "upcoming" | "none";

/** Red / amber / green on the plan and the TV, against Kosovo "today". */
export function planDeadlineState(
  row: { dueDate: string | null; status: PlanStatus },
  today: string,
): PlanDeadlineState {
  if (row.status === "done") return "done";
  if (row.status === "moved") return "moved";
  if (!row.dueDate) return "none";
  if (row.dueDate < today) return "overdue";
  if (row.dueDate === today) return "today";
  return "upcoming";
}

export interface PlanSummary {
  total: number;
  done: number;
  overdue: number;
  dueToday: number;
  inProgress: number;
}

/** The TV's tiles and "X of Y done". Moved rows count toward neither. */
export function summarizePlan(
  rows: { dueDate: string | null; status: PlanStatus }[],
  today: string,
): PlanSummary {
  const summary: PlanSummary = { total: 0, done: 0, overdue: 0, dueToday: 0, inProgress: 0 };
  for (const row of rows) {
    if (row.status === "moved") continue;
    summary.total += 1;
    if (row.status === "done") summary.done += 1;
    if (row.status === "in_progress" || row.status === "review") summary.inProgress += 1;
    const state = planDeadlineState(row, today);
    if (state === "overdue") summary.overdue += 1;
    if (state === "today") summary.dueToday += 1;
  }
  return summary;
}

/** Added this long after the row was made = added later (handwritten on paper). */
export const PLAN_LATE_ASSIGNEE_MS = 10 * 60 * 1000;

export function isLateAssignee(addedAt: Date, rowCreatedAt: Date): boolean {
  return addedAt.getTime() - rowCreatedAt.getTime() > PLAN_LATE_ASSIGNEE_MS;
}

/** Rows grouped by client, groups in order of their first row. */
export function groupPlanRows<R extends { clientId: string | null }>(
  rows: R[],
): { clientId: string | null; rows: R[] }[] {
  const groups = new Map<string | null, R[]>();
  for (const row of rows) {
    const group = groups.get(row.clientId);
    if (group) group.push(row);
    else groups.set(row.clientId, [row]);
  }
  return [...groups].map(([clientId, groupRows]) => ({ clientId, rows: groupRows }));
}

/** Copy last week: the same dates one week later (a null stays null). */
export function shiftPlanDate(date: string | null, days = 7): string | null {
  return date ? addPlanDays(date, days) : null;
}
