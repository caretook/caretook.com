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

  it("parts a long quote and a long list item too, each item's mark printed once", () => {
    const quote: NoteBlock = {
      kind: "blockquote",
      children: [words(LONG), words("Then rest."), words("Call.")],
    };
    const nested: NoteBlock = { kind: "bulletList", children: Array.from({ length: 30 }, () => item("Ice")) };
    const list: NoteBlock = {
      kind: "orderedList",
      start: 1,
      children: [item("One"), { kind: "listItem", children: [words(LONG), nested] }, item("Three")],
    };
    const note = [quote, list];
    const pieces = notePieces(note);
    for (const [i, piece] of pieces.entries())
      expect(
        itemHeight(
          notePieceLoad(piece, pieces[i - 1], () => null),
          120,
          1,
        ),
      ).toBeLessThan(40);
    expect(flat(joinNotePieces(pieces))).toBe(flat(note));
    // Cut anywhere, each item has its mark where it starts, and nowhere else.
    for (let at = 1; at < pieces.length; at += 1) {
      const halves = [pieces.slice(0, at), pieces.slice(at)].map((half) =>
        JSON.stringify(joinNotePieces(half)),
      );
      const count = (text: string, of: string) => text.split(of).length - 1;
      const marks = halves.map((half) => count(half, '"listItem"') - count(half, '"continued":true'));
      expect(marks[0]! + marks[1]!).toBe(33);
    }
  });

  it("parts short lines with breaks between them, in a list's item and in a quote", () => {
    const lines: NoteBlock = {
      kind: "paragraph",
      content: Array.from({ length: 60 }, () => [
        { kind: "text" as const, text: "Ice", marks: [] },
        { kind: "break" as const },
      ]).flat(),
    };
    const note: NoteBlock[] = [
      { kind: "bulletList", children: [{ kind: "listItem", children: [lines] }] },
      { kind: "blockquote", children: [lines] },
    ];
    const pieces = notePieces(note);
    for (const [i, piece] of pieces.entries())
      expect(
        itemHeight(
          notePieceLoad(piece, pieces[i - 1], () => null),
          120,
          1,
        ),
      ).toBeLessThan(60);
    expect(joinNotePieces(pieces)).toEqual(note);
  });

  it.each([
    ["short", "dose"],
    ["longer", "one tablet at noon with water and a little food, number"],
  ])("parts a code block of %s lines between them, on its own and in a list's item", (_, words) => {
    const text = Array.from({ length: 60 }, (_, i) => (i % 9 ? `${words} ${i}` : "")).join("\n");
    const code: NoteBlock = { kind: "codeBlock", content: [{ kind: "text", text, marks: [] }] };
    const note: NoteBlock[] = [
      code,
      { kind: "bulletList", children: [{ kind: "listItem", children: [code] }] },
    ];
    const pieces = notePieces(note);
    for (const [i, piece] of pieces.entries())
      expect(
        itemHeight(
          notePieceLoad(piece, pieces[i - 1], () => null),
          120,
          1,
        ),
      ).toBeLessThan(60);
    expect(flat(joinNotePieces(pieces))).toBe(flat(note));
    // Each part ends where a line does.
    for (const half of [pieces.slice(0, 1), pieces.slice(0, 3)]) {
      const [first] = joinNotePieces(half);
      const shown = first?.kind === "codeBlock" ? first.content : [];
      expect(shown.map((inline) => (inline.kind === "text" ? inline.text : "")).join("")).toMatch(/\n$/);
    }
  });

  it("counts a photo by its height, and a heading with what follows", () => {
    const pieces = notePieces(NOTE);
    const load = (i: number) => notePieceLoad(pieces.at(i)!, pieces.at(i - 1), () => 90);
    expect(itemHeight(load(-1), 80, 1)).toBeGreaterThan(90);
    expect(load(0).heading).toBe(true);
    expect(load(1).heading).toBeUndefined();
  });
});
