// Weekly plan notices in the bell: "Olsi finished Theme Festive — Zone Club",
// "Anila moved NAS Web to In progress", "You were added to Roll up 2x — Aronica, due Tue 17 Nov".
import { PLAN_STATUS_LABELS, PLAN_STATUSES, type PlanStatus } from "@canvas/shared";

type Payload = {
  title?: unknown;
  clientName?: unknown;
  status?: unknown;
  dueDate?: unknown;
  plan?: unknown;
};

function asPayload(payload: unknown): Payload {
  return payload && typeof payload === "object" ? (payload as Payload) : {};
}

function taskLabel(p: Payload) {
  const title = typeof p.title === "string" ? p.title : "a task";
  return typeof p.clientName === "string" && p.clientName ? `${title} — ${p.clientName}` : title;
}

/** "Tue 17 Nov" from "2026-11-17". */
export function shortDay(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function planNotificationText(verb: string, payload: unknown, actorName: string) {
  const p = asPayload(payload);
  if (verb === "plan.status_changed") {
    const status = PLAN_STATUSES.includes(p.status as PlanStatus) ? (p.status as PlanStatus) : null;
    if (status === "done") return `${actorName} finished ${taskLabel(p)}`;
    if (status === "review") return `${actorName} finished ${taskLabel(p)} — approve it`;
    return `${actorName} moved ${taskLabel(p)} to ${status ? PLAN_STATUS_LABELS[status] : "a new status"}`;
  }
  if (verb === "task.assigned" && p.plan === true) {
    const due = typeof p.dueDate === "string" ? `, due ${shortDay(p.dueDate)}` : "";
    return `You were added to ${taskLabel(p)}${due}`;
  }
  return null;
}
