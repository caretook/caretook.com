import { describe, expect, it } from "vitest";
import { todoContentZSchema } from "../schema";
import { nextOccurrence } from "../../domain/appointments/todoRepeat";
import { appointmentIdIn } from "./appointments";
import { DEV_GROUP_ID } from "./careGroups";
import { seedRows } from "./todos";
import { canHaveSubtask, rollupOf } from "../../domain/todos/todoTree";
import { todoState } from "../../domain/todos/todoRules";

// Seeds write straight to the table, skipping the service's validation, so
// check them against the same rules the API enforces.

const NOW = Date.UTC(2026, 10, 17, 20, 0);
const ZONE = "America/Los_Angeles";
const SOMEONE = "0b6f3c1e-5d1a-4c2e-9a77-000000000001";

describe("todo seeds", () => {
  it("are valid todos", () => {
    for (const { assignee, author: _author, doneBy, ...row } of seedRows(NOW)) {
      const content = {
        ...row,
        assigneeId: assignee ? SOMEONE : null,
        doneBy: doneBy ? SOMEONE : null,
      };
      expect(todoContentZSchema.safeParse(content).success).toBe(true);
    }
  });

  it("cover every state, with their own ids", () => {
    const rows = seedRows(NOW);
    const states = new Set(rows.map((r) => todoState(r, NOW, ZONE)));
    expect([...states].sort()).toEqual(["done", "overdue", "today", "undated", "upcoming"]);
    expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  });

  it("leave some due today and tomorrow for someone to take", () => {
    const free = seedRows(NOW).filter((r) => !r.doneAt && !r.assignee && !r.assigneeName);
    for (const day of ["2026-11-17", "2026-11-18"])
      expect(free.filter((r) => r.dueOn === day && !r.parentId).length).toBeGreaterThan(1);
  });

  it("give Dr. Patel's visit a full tree: steps done, assigned and free", () => {
    const rows = seedRows(NOW);
    const visit = appointmentIdIn(DEV_GROUP_ID, "patel");
    const childrenOf = (id: string) => rows.filter((r) => r.parentId === id);
    const root = rows.find((r) => r.linkedEventId === visit && childrenOf(r.id).length > 0)!;
    const steps = childrenOf(root.id);
    const deepest = steps.flatMap((s) => childrenOf(s.id));
    expect(deepest.length).toBeGreaterThan(0);
    const all = [...steps, ...deepest];
    expect(all.some((s) => s.doneAt)).toBe(true);
    expect(all.some((s) => !s.doneAt && s.assignee)).toBe(true);
    expect(all.some((s) => !s.doneAt && !s.assignee)).toBe(true);
    // A step is never due after its parent.
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const step of all) expect(step.dueOn! <= byId.get(step.parentId!)!.dueOn!).toBe(true);
  });

  it("chain repeating todos to a seeded first one, the next of a done one being seeded too", () => {
    const rows = seedRows(NOW);
    const ids = new Set(rows.map((r) => r.id));
    const chained = rows.filter((r) => r.repeatId);
    expect(chained.length).toBeGreaterThan(0);
    for (const r of chained) expect(ids.has(r.repeatId!)).toBe(true);
    for (const done of chained.filter((r) => r.doneAt)) {
      const next = nextOccurrence({ ...done, assigneeId: null, claimed: false }, "2026-11-17");
      expect(rows.find((r) => r.id === next?.id)?.dueOn).toBe(next?.dueOn);
    }
  });

  it("nest subtasks under live earlier todos in the group, as the children's state says", () => {
    const rows = seedRows(NOW);
    const subtasks = rows.filter((r) => r.parentId);
    expect(subtasks.length).toBeGreaterThan(0);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ancestorsOf = (row: (typeof rows)[number]) => {
      const chain = [];
      for (
        let p = row.parentId && byId.get(row.parentId);
        p;
        p = p.parentId ? byId.get(p.parentId) : undefined
      )
        chain.push(p);
      return chain;
    };
    for (const sub of subtasks) {
      const parent = byId.get(sub.parentId!)!;
      expect(parent.groupId).toBe(sub.groupId);
      expect(canHaveSubtask(ancestorsOf(parent), parent)).toBe(true);
      expect(sub.repeatRule).toBeNull();
    }
    // Every parent already agrees with its children (the rollup has nothing to do).
    for (const parent of rows.filter((r) => subtasks.some((s) => s.parentId === r.id)))
      expect(
        rollupOf(
          parent,
          subtasks.filter((s) => s.parentId === parent.id),
        ),
      ).toBeNull();
    // viewer@'s subtask is its parent's only open child.
    const viewers = subtasks.filter((s) => s.assignee === "viewer@example.com" && !s.doneAt);
    expect(viewers).toHaveLength(1);
    const siblings = subtasks.filter((s) => s.parentId === viewers[0]!.parentId && s.id !== viewers[0]!.id);
    expect(siblings.length).toBeGreaterThan(0);
    expect(siblings.every((s) => s.doneAt)).toBe(true);
  });
});
