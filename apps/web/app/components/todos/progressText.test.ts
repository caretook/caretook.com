import { todos as todoText, wordsOf } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { describe, expect, it } from "vitest";
import { progressText } from "./TodoTreeMarks";

const SPANISH = wordsOf(serverText("es", { throwOnMissing: true }), "es");

describe("a parent's subtasks, counted, in English and Spanish", () => {
  it.each([
    [0, 1, "0 of 1 done", "0 de 1 hecha"],
    [1, 3, "1 of 3 done", "1 de 3 hechas"],
    [2, 1_000_000, "2 of 1000000 done", "2 de 1000000 hechas"],
  ])("%i of %i", (done, total, english, spanish) => {
    expect([progressText({ done, total }), progressText({ done, total }, SPANISH)]).toEqual([
      english,
      spanish,
    ]);
  });

  it("a tick that waits names the whole, one and several", () => {
    const waiting = (count: number) =>
      SPANISH.of(todoText)("tick.waiting", { title: "A & B", done: 0, count });
    expect(waiting(1)).toBe("“A & B”: 0 de 1 subtarea hecha");
    expect(waiting(3)).toBe("“A & B”: 0 de 3 subtareas hechas");
  });
});
