import { afterEach, describe, expect, it } from "vitest";
import { clearTodoUndo, currentTodoUndo, offerTodoUndo, TODO_UNDO_MS, todoUndoLabel } from "./todoUndo";

afterEach(() => clearTodoUndo());

const tick = (todoId: string, at: number, groupId = "g") =>
  offerTodoUndo(groupId, { todoId, title: todoId.toUpperCase() }, at);
const ids = (now: number) => currentTodoUndo(now)?.ticks.map((t) => t.todoId) ?? [];

describe("todoUndo", () => {
  it("ticks close together share one offer, its time restarting with each", () => {
    const first = tick("a", 1000);
    tick("b", 2000);
    const third = tick("c", 3000);
    expect(third.key).toBe(first.key);
    expect(ids(3000)).toEqual(["a", "b", "c"]);
    expect(ids(1000 + TODO_UNDO_MS)).toEqual(["a", "b", "c"]);
    expect(ids(3000 + TODO_UNDO_MS)).toEqual([]);
  });

  it("a tick after the time is up starts a fresh offer", () => {
    const first = tick("a", 1000);
    const next = tick("b", 1000 + TODO_UNDO_MS);
    expect(next.key).not.toBe(first.key);
    expect(ids(1000 + TODO_UNDO_MS)).toEqual(["b"]);
  });

  it("a tick in another group starts a fresh offer", () => {
    tick("a", 1000, "g");
    const other = tick("x", 2000, "other");
    expect(other.groupId).toBe("other");
    expect(ids(2000)).toEqual(["x"]);
  });

  it("ticking the same todo twice lists it once", () => {
    tick("a", 1000);
    tick("b", 2000);
    tick("a", 3000);
    expect(ids(3000)).toEqual(["b", "a"]);
  });

  it("clearing a used offer ends it; a stale key leaves the live one", () => {
    const used = tick("a", 1000);
    clearTodoUndo("stale");
    expect(ids(1000)).toEqual(["a"]);
    clearTodoUndo(used.key);
    expect(currentTodoUndo(1000)).toBeNull();
    expect(tick("b", 2000).key).not.toBe(used.key);
  });

  it("labels one todo by name and several by count", () => {
    expect(todoUndoLabel([{ todoId: "a", title: "Call the pharmacy" }])).toBe("Done: Call the pharmacy");
    expect(
      todoUndoLabel([
        { todoId: "a", title: "A" },
        { todoId: "b", title: "B" },
        { todoId: "c", title: "C" },
      ]),
    ).toBe("Done: 3 to-dos");
  });
});
