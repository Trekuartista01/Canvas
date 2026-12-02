import { describe, expect, it } from "vitest";
import { columnForStatusKind } from "./boards";
import { addPlanRowSchema, planWeekSchema } from "./schemas/weekly-plan";
import {
  currentPlanWeek,
  formatPlanDay,
  formatPlanDeadline,
  formatPlanWeek,
  groupPlanRows,
  isLateAssignee,
  mondayOf,
  planDeadlineState,
  planStatusOf,
  planWorkDays,
  shiftPlanDate,
  summarizePlan,
} from "./weekly-plan";

describe("weeks", () => {
  it("finds the Monday of any day, Sunday belonging to the week before", () => {
    expect(mondayOf("2026-11-16")).toBe("2026-11-16");
    expect(mondayOf("2026-11-20")).toBe("2026-11-16");
    expect(mondayOf("2026-11-22")).toBe("2026-11-16");
    expect(mondayOf("2026-11-23")).toBe("2026-11-23");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });

  it("uses Kosovo's date, not UTC's", () => {
    // 23:30 UTC on Sunday 22 Nov is already Monday 00:30 in Prishtina.
    expect(currentPlanWeek(new Date("2026-11-22T23:30:00Z"))).toBe("2026-11-23");
    expect(currentPlanWeek(new Date("2026-11-22T22:30:00Z"))).toBe("2026-11-16");
  });

  it("lists Monday to Friday", () => {
    expect(planWorkDays("2026-11-30")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
  });

  it("parses any day into its Monday", () => {
    const parsed = planWeekSchema.parse({
      workspaceId: "0190b5a0-0000-7000-8000-000000000000",
      week: "2026-11-19",
    });
    expect(parsed.week).toBe("2026-11-16");
  });
});

describe("Albanian labels", () => {
  it("writes the week like the paper", () => {
    expect(formatPlanWeek("2026-11-16")).toBe("16–20 Nëntor");
    expect(formatPlanWeek("2026-11-30")).toBe("30 Nëntor – 4 Dhjetor");
  });

  it("names days and deadlines", () => {
    expect(formatPlanDay("2026-11-17")).toBe("E Martë, 17 Nëntor");
    expect(formatPlanDeadline(null, "2026-11-18")).toBe("E Mërkurë 18");
    expect(formatPlanDeadline("2026-11-16", "2026-11-20")).toBe("E Hënë 16 – E Premte 20");
    expect(formatPlanDeadline(null, null)).toBeNull();
  });
});

describe("status and deadline states", () => {
  it("maps status kinds, carried over first", () => {
    expect(planStatusOf("open", null)).toBe("todo");
    expect(planStatusOf("active", null)).toBe("in_progress");
    expect(planStatusOf("review", null)).toBe("review");
    expect(planStatusOf("closed", null)).toBe("done");
    expect(planStatusOf("open", "0190b5a0-0000-7000-8000-000000000000")).toBe("moved");
  });

  it("colours against today", () => {
    const today = "2026-11-18";
    expect(planDeadlineState({ dueDate: "2026-11-17", status: "todo" }, today)).toBe("overdue");
    expect(planDeadlineState({ dueDate: "2026-11-18", status: "in_progress" }, today)).toBe(
      "today",
    );
    expect(planDeadlineState({ dueDate: "2026-11-17", status: "done" }, today)).toBe("done");
    expect(planDeadlineState({ dueDate: "2026-11-17", status: "moved" }, today)).toBe("moved");
    expect(planDeadlineState({ dueDate: "2026-11-19", status: "todo" }, today)).toBe("upcoming");
  });

  it("summarizes, leaving moved rows out", () => {
    const today = "2026-11-18";
    expect(
      summarizePlan(
        [
          { dueDate: "2026-11-17", status: "todo" },
          { dueDate: "2026-11-18", status: "in_progress" },
          { dueDate: "2026-11-16", status: "done" },
          { dueDate: "2026-11-16", status: "moved" },
        ],
        today,
      ),
    ).toEqual({ total: 3, done: 1, overdue: 1, dueToday: 1, inProgress: 1 });
  });
});

describe("rows", () => {
  it("groups by client in order of first appearance", () => {
    const groups = groupPlanRows([
      { id: 1, clientId: "b" },
      { id: 2, clientId: "a" },
      { id: 3, clientId: "b" },
    ]);
    expect(groups.map((g) => [g.clientId, g.rows.map((r) => r.id)])).toEqual([
      ["b", [1, 3]],
      ["a", [2]],
    ]);
  });

  it("marks assignees added later", () => {
    const created = new Date("2026-11-16T08:00:00Z");
    expect(isLateAssignee(new Date("2026-11-16T08:01:00Z"), created)).toBe(false);
    expect(isLateAssignee(new Date("2026-11-17T09:00:00Z"), created)).toBe(true);
  });

  it("shifts dates a week", () => {
    expect(shiftPlanDate("2026-11-27")).toBe("2026-12-04");
    expect(shiftPlanDate(null)).toBeNull();
  });

  it("refuses a range that ends before it starts", () => {
    const base = {
      workspaceId: "0190b5a0-0000-7000-8000-000000000000",
      week: "2026-11-16",
      clientId: "0190b5a0-0000-7000-8000-000000000001",
      project: "Posteri i të premtes",
      dueDate: "2026-11-17",
    };
    expect(addPlanRowSchema.safeParse({ ...base, startDate: "2026-11-18" }).success).toBe(false);
    expect(addPlanRowSchema.safeParse({ ...base, startDate: "2026-11-16" }).success).toBe(true);
  });
});

describe("client board columns", () => {
  it("sends closed to Moved when the board has it", () => {
    const columns = [{ name: "To Do" }, { name: "Done" }, { name: "Moved" }];
    expect(columnForStatusKind(columns, "closed")?.name).toBe("Moved");
    expect(columnForStatusKind(columns, "done")?.name).toBe("Done");
  });
});
