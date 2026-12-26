import { describe, expect, test } from "vitest";
import { jotMode } from "./jotMode";
import { noteWords, plainParts } from "./plainNote";

const NOW = new Date("2026-03-04T18:00:00Z");

describe("jotMode", () => {
  test("English keeps the parser; Spanish gets the plain box", () => {
    expect(jotMode("en")).toBe("parse");
    expect(jotMode("es")).toBe("plain");
  });
});

describe("plainParts", () => {
  test("a line that would parse as a timed log is one note, dated now, its time only words", () => {
    expect(plainParts("  bp 120/80 at 3pm ", NOW)).toEqual([
      {
        text: "bp 120/80 at 3pm",
        readings: [
          expect.objectContaining({
            kind: "note",
            actions: [
              {
                type: "addNote",
                title: "bp 120/80 at 3pm",
                text: "",
                occurredAt: NOW.toISOString(),
                providerIds: [],
              },
            ],
            warnings: [],
          }),
        ],
      },
    ]);
  });

  test("several lines stay one note, its text, not one part per line", () => {
    const parts = plainParts("se cayó\ntomó agua", NOW);
    expect(parts).toHaveLength(1);
    expect(parts[0]!.readings[0]!.actions[0]).toMatchObject({ title: null, text: "se cayó\ntomó agua" });
  });

  test("nothing typed is no part", () => {
    expect(plainParts("  \n ", NOW)).toEqual([]);
  });
});

describe("noteWords", () => {
  test("words that fit a note stay whole", () => {
    expect(noteWords(" one\ntwo ", 7)).toEqual({ words: "one\ntwo", cut: false });
  });

  test("more than a note holds ends at the last whole line that fits, and says so", () => {
    expect(noteWords("one\ntwo\nthree", 7)).toEqual({ words: "one\ntwo", cut: true });
    expect(noteWords("one\ntwo\nthree", 9)).toEqual({ words: "one\ntwo", cut: true });
  });

  test("one line longer than a note is cut where the note ends", () => {
    expect(noteWords("abcdefgh", 5)).toEqual({ words: "abcde", cut: true });
  });
});
