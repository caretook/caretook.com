import { describe, expect, it } from "vitest";
import { todoUndoLabel } from "./todoUndo";

describe("todoUndoLabel", () => {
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
