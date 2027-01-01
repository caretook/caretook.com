import type { LoadItem, LoadLine } from "~/lib/booklet/typeStep";
import type { NoteBlock, NoteInline } from "./noteRichText";

import { itemOf, lineOf } from "~/lib/booklet/typeStep";

// A note parted into what may go over to a next column or sheet of paper between them: its blocks, a list's items each,
// a long paragraph between two of its words. And how high each stands, by counting lines. Pure.

/** A piece of a note: a block with only its part of it, and which of the note's blocks that is. */
export type NotePiece = { at: number; block: NoteBlock };

type Words = Extract<NoteBlock, { kind: "paragraph" | "codeBlock" }>;
type List = Extract<NoteBlock, { children: NoteBlock[] }>;
const isWords = (block: NoteBlock): block is Words =>
  block.kind === "paragraph" || block.kind === "codeBlock";
const isList = (block: NoteBlock): block is List =>
  block.kind === "bulletList" || block.kind === "orderedList";

/** A paragraph's content in parts of about `most` letters, each ending at a space or a line's break. */
const contentParts = (content: readonly NoteInline[], most: number): NoteInline[][] => {
  const parts: NoteInline[][] = [[]];
  let used = 0;
  const add = (inline: NoteInline, length: number, ends: boolean) => {
    parts.at(-1)!.push(inline);
    used += length;
    if (ends && used >= most) {
      parts.push([]);
      used = 0;
    }
  };
  for (const inline of content) {
    if (inline.kind !== "text") {
      add(inline, inline.kind === "mention" ? inline.label.length : 0, inline.kind === "break");
      continue;
    }
    let text = inline.text;
    while (used + text.length > most) {
      const end = text.indexOf(" ", Math.max(0, most - used)) + 1;
      if (!end) break;
      add({ ...inline, text: text.slice(0, end) }, most, true);
      text = text.slice(end);
    }
    if (text) add({ ...inline, text }, text.length, false);
  }
  return parts.filter((part, i) => part.length || !i);
};

/** A note's pieces, in order; a paragraph past `most` letters is in several. */
export const notePieces = (blocks: readonly NoteBlock[], most = 400): NotePiece[] =>
  blocks.flatMap((block, at): NotePiece[] => {
    if (isWords(block))
      return contentParts(block.content, most).map((content) => ({ at, block: { ...block, content } }));
    if (!isList(block)) return [{ at, block }];
    return block.children.map((child, i) => ({
      at,
      block: {
        ...block,
        ...(block.kind === "orderedList" && { start: block.start + i }),
        children: [child],
      },
    }));
  });

/** Pieces standing together as the blocks they are parts of. */
export const joinNotePieces = (pieces: readonly NotePiece[]): NoteBlock[] => {
  const joined: NotePiece[] = [];
  for (const piece of pieces) {
    const last = joined.at(-1);
    if (last?.at !== piece.at) joined.push(piece);
    else if (isWords(last.block) && isWords(piece.block))
      last.block = { ...last.block, content: [...last.block.content, ...piece.block.content] };
    else if (isList(last.block) && isList(piece.block))
      last.block = { ...last.block, children: [...last.block.children, ...piece.block.children] };
  }
  return joined.map(({ block }) => block);
};

const textOf = (content: readonly NoteInline[]) =>
  content
    .map((inline) => (inline.kind === "text" ? inline.text : inline.kind === "mention" ? inline.label : "\n"))
    .join("");

/** A list's or a quote's own text is in from the side by this much. */
const INDENT = 5;
/** Between two blocks: the lines' height this many points large is six tenths of the text's. */
const BETWEEN = lineOf("", 4.6);
/** A photo known only as a line: its icon and "Photo". */
const PHOTO_LINE = lineOf("Photo", 12);

const blockLines = (block: NoteBlock, indent: number, gaps: number[], photo: PhotoHeight): LoadLine[] => {
  switch (block.kind) {
    case "paragraph":
    case "codeBlock":
      return [{ ...lineOf(textOf(block.content)), indent }];
    case "heading":
      // Bold runs wider than the count's plain letter.
      return [{ ...lineOf(textOf(block.content), 10.5), indent: indent + 4 }];
    case "bulletList":
    case "orderedList":
    case "blockquote":
      return block.children.flatMap((child) => blockLines(child, indent + INDENT, gaps, photo));
    case "listItem":
      return block.children.flatMap((child) => blockLines(child, indent, gaps, photo));
    case "rule":
      gaps.push(0.5);
      return [];
    case "photo": {
      const height = photo(block.id);
      if (height === null) return [PHOTO_LINE];
      gaps.push(height);
      return [];
    }
  }
};

/** A photo's height on paper in millimeters, or null for one that prints as a line. */
export type PhotoHeight = (id: string | null) => number | null;

/** How high a piece stands, with the space before its block. A heading stays with what follows it. */
export const notePieceLoad = (
  { at, block }: NotePiece,
  before: NotePiece | undefined,
  photo: PhotoHeight,
): LoadItem => {
  const gaps: number[] = [];
  const lines = blockLines(block, 0, gaps, photo);
  const opens = before !== undefined && before.at !== at;
  return {
    ...itemOf(
      [opens && BETWEEN, ...lines],
      gaps.reduce((sum, gap) => sum + gap, 0),
    ),
    ...(block.kind === "heading" && { heading: true }),
  };
};
