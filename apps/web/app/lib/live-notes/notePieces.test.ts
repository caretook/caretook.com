import type { NoteBlock } from "./noteRichText";

import { describe, expect, it } from "vitest";
import { itemHeight } from "~/lib/booklet/typeStep";
import { joinNotePieces, notePieceLoad, notePieces } from "./notePieces";

const words = (text: string): NoteBlock => ({
  kind: "paragraph",
  content: [{ kind: "text", text, marks: [] }],
});
const item = (text: string): NoteBlock => ({ kind: "listItem", children: [words(text)] });
const LONG = "every evening after dinner ".repeat(60).trim();
const NOTE: NoteBlock[] = [
  { kind: "heading", level: 2, content: [{ kind: "text", text: "Ankles", marks: [] }] },
  {
    kind: "paragraph",
    content: [
      { kind: "text", text: LONG, marks: ["bold"] },
      { kind: "break" },
      { kind: "mention", id: null, label: "Dr. Mira Lark" },
      { kind: "text", text: ` ${LONG}`, marks: [] },
    ],
  },
  { kind: "orderedList", start: 3, children: [item("One"), item("Two"), item("Three")] },
  { kind: "photo", id: "p" },
];

/** A block's text, its runs of one look as one. */
const flat = (blocks: readonly NoteBlock[]) =>
  JSON.stringify(blocks)
    .replaceAll('","marks":["bold"]},{"kind":"text","text":"', "")
    .replaceAll('","marks":[]},{"kind":"text","text":"', "");

describe("a note in pieces", () => {
  it("put together again is the note, wherever it is parted", () => {
    const pieces = notePieces(NOTE);
    expect(pieces.length).toBeGreaterThan(8);
    expect(flat(joinNotePieces(pieces))).toBe(flat(NOTE));
  });

  it("parts a list between its items, its numbers going on, and a long paragraph between words", () => {
    const pieces = notePieces(NOTE);
    const from = pieces.findIndex(({ block }) => block.kind === "orderedList") + 1;
    expect(joinNotePieces(pieces.slice(from, from + 2))).toEqual([
      { kind: "orderedList", start: 4, children: [item("Two"), item("Three")] },
    ]);
    for (const { block } of pieces)
      if (block.kind === "paragraph")
        for (const inline of block.content)
          if (inline.kind === "text") expect(inline.text.length).toBeLessThan(420);
  });

  it("counts a photo by its height, and a heading with what follows", () => {
    const pieces = notePieces(NOTE);
    const load = (i: number) => notePieceLoad(pieces.at(i)!, pieces.at(i - 1), () => 90);
    expect(itemHeight(load(-1), 80, 1)).toBeGreaterThan(90);
    expect(load(0).heading).toBe(true);
    expect(load(1).heading).toBeUndefined();
  });
});
