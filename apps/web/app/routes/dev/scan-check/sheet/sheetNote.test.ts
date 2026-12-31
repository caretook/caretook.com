import type { BoxReading, SheetReading } from "./sheetReader";
import { describe, expect, it } from "vitest";
import { makeNote, parseNote, truthOf } from "./sheetNote";

const box = (id: string, read: string | null, sure: boolean): BoxReading => ({
  id,
  read,
  sure,
  ink: 0.1,
  pale: 0.2,
  dark: 0.1,
  white: 0.9,
});
const reading: SheetReading & { side: "front" } = {
  side: "front",
  fit: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  marks: ["topLeft"],
  wayUp: 0.6,
  boxes: [
    box("front.1.pain.7", "filled", true),
    box("front.1.pain.8", "empty", true),
    box("front.1.void", "filled", false),
    box("front.2.void", "filled", false),
    box("front.1.date.1", null, false),
  ],
};
const facts = {
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  at: "2026-12-31T12:00:00.000Z",
  pair: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  build: "abc1234",
  versions: { reader: 1, map: 1 },
  phone: { model: "iPhone0,0", system: "26.0" },
  pen: "gel",
  surface: null,
  codes: [{ text: "EXAMPLE", corners: [{ x: 1, y: 2 }] }],
} as const;
const photo = { width: 40, height: 30, bytes: 4, sha256: "00" };

describe("a kept scan's note", () => {
  it("tells what was answered, changed and only seen, and leaves an unsure box nobody answered unknown", () => {
    const note = makeNote(facts, reading, {
      "front.1.pain.8": "filled",
      "front.1.void": "filled",
      "front.1.date.1": "4",
    });
    expect(Object.fromEntries(note.boxes.map((one) => [one.id, truthOf(one)]))).toEqual({
      "front.1.pain.7": { value: "filled", how: "seen" },
      "front.1.pain.8": { value: "filled", how: "changed" },
      "front.1.void": { value: "filled", how: "answered" },
      "front.2.void": null,
      "front.1.date.1": { value: "4", how: "answered" },
    });
    // The reading stays beside what the person said.
    expect(note.boxes[1]).toMatchObject({ read: "empty", sure: true });
  });

  it("comes back whole from its file, one of a photo with no sheet too", () => {
    for (const note of [makeNote(facts, reading), makeNote(facts, { failed: "oneCode" })]) {
      const kept = { ...note, photo };
      expect(parseNote(JSON.stringify(kept))).toEqual({ note: kept });
    }
  });

  it("is refused by name when it is another kind's, another version's or cut short", () => {
    const kept = { ...makeNote(facts, reading), photo };
    const why = (text: string) => parseNote(text);
    expect(why(JSON.stringify({ ...kept, kind: "other" }))).toEqual({ error: "not a filled sheet's note" });
    expect(why(JSON.stringify({ ...kept, version: 2 }))).toEqual({ error: "of another version (2)" });
    expect(why(JSON.stringify(kept).slice(0, -9))).toEqual({ error: "not whole" });
    expect(why(JSON.stringify({ ...kept, photo: undefined }))).toEqual({ error: "not whole" });
  });
});
