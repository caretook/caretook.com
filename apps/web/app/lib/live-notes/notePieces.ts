import type { LoadItem, LoadLine } from "~/lib/booklet/typeStep";
import type { NoteBlock, NoteInline } from "./noteRichText";

import { itemOf, lineOf } from "~/lib/booklet/typeStep";

// A note parted into what may go over to a next column or sheet of paper between them: its blocks, a list's items and a
// quote's blocks each, a long item as its own blocks, a long paragraph between two of its words, a long code block between its lines. And how high each stands, by counting lines. Pure.

/** A piece of a note: a block with only its part of it, which of the note's blocks that is, and which child at each level in it. */
export type NotePiece = { at: number; path: readonly number[]; block: NoteBlock };

type Words = Extract<NoteBlock, { kind: "paragraph" | "codeBlock" }>;
type Holder = Extract<NoteBlock, { children: NoteBlock[] }>;
const isWords = (block: NoteBlock): block is Words =>
  block.kind === "paragraph" || block.kind === "codeBlock";
const isHolder = (block: NoteBlock): block is Holder => "children" in block;

/** The least letters a line counts for: many short lines are as high as one long text. */
const LEAST = 40;
/** A text's lines, each with the new line it ends in: only a code block's has any. */
const linesOf = (text: string): readonly string[] => text.match(/[^\n]*\n|[^\n]+/g) ?? [];
const endsLine = (text: string) => text.endsWith("\n");
const lineLetters = (line: string) => (endsLine(line) ? Math.max(LEAST, line.length) : line.length);
/** How many letters an inline counts for, a line's break as a short line. */
const lettersOf = (inline: NoteInline) =>
  inline.kind === "text"
    ? linesOf(inline.text).reduce((sum, line) => sum + lineLetters(line), 0)
    : inline.kind === "mention"
      ? inline.label.length
      : LEAST;

/**
 * A paragraph's or a code block's content in parts of about `most` letters, each ending at a space or a line's break:
 * a code block's only where a line ends, but for a line longer than `most`.
 */
const contentParts = ({ kind, content }: Words, most: number): NoteInline[][] => {
  const parts: NoteInline[][] = [[]];
  let used = 0;
  const part = () => {
    parts.push([]);
    used = 0;
  };
  const add = (inline: NoteInline, length: number, ends: boolean) => {
    parts.at(-1)!.push(inline);
    used += length;
    if (ends && used >= most) part();
  };
  let lineStarts = true;
  for (const inline of content) {
    if (inline.kind !== "text") {
      add(inline, lettersOf(inline), inline.kind === "break");
      continue;
    }
    for (const line of linesOf(inline.text)) {
      if (kind === "codeBlock" && lineStarts && used && used + line.length > most) part();
      lineStarts = endsLine(line);
      let text = line;
      while (used + text.length > most) {
        const end = text.indexOf(" ", Math.max(0, most - used)) + 1;
        if (!end) break;
        add({ ...inline, text: text.slice(0, end) }, most, true);
        text = text.slice(end);
      }
      if (text) add({ ...inline, text }, lineLetters(text), endsLine(text));
    }
  }
  return parts.filter((part, i) => part.length || !i);
};

/** How long a block is, in letters; one with a photo in it is as long as any. */
const lengthOf = (block: NoteBlock): number => {
  if (isHolder(block)) return block.children.reduce((sum, child) => sum + lengthOf(child), 0);
  if (block.kind === "photo") return Infinity;
  const letters = "content" in block ? block.content.reduce((sum, inline) => sum + lettersOf(inline), 0) : 0;
  return Math.max(LEAST, letters);
};

const piecesOf = (block: NoteBlock, most: number): Omit<NotePiece, "at">[] => {
  if (isWords(block))
    return contentParts(block, most).map((content) => ({ path: [], block: { ...block, content } }));
  if (!isHolder(block)) return [{ path: [], block }];
  return block.children.flatMap((child, i) => {
    const pieces =
      child.kind === "listItem" && lengthOf(child) <= most
        ? [{ path: [], block: child }]
        : piecesOf(child, most);
    return pieces.map((piece, n) => ({
      path: [i, ...piece.path],
      block: {
        ...block,
        ...(block.kind === "orderedList" && { start: block.start + i }),
        children: [
          n && piece.block.kind === "listItem" ? { ...piece.block, continued: true as const } : piece.block,
        ],
      },
    }));
  });
};

/** A note's pieces, in order; a paragraph or a list's item past `most` letters is in several. */
export const notePieces = (blocks: readonly NoteBlock[], most = 400): NotePiece[] =>
  blocks.flatMap((block, at) => piecesOf(block, most).map((piece) => ({ at, ...piece })));

/** Two parts of one block as one: `path` leads to the end of the first, `next` to the start of the second. */
const joinBlocks = (
  block: NoteBlock,
  path: readonly number[],
  more: NoteBlock,
  next: readonly number[],
): NoteBlock => {
  if (isWords(block) && isWords(more)) return { ...block, content: [...block.content, ...more.content] };
  if (!isHolder(block) || !isHolder(more)) return block;
  const last = block.children.at(-1);
  const [first, ...rest] = more.children;
  const children =
    last && first && path[0] === next[0]
      ? [...block.children.slice(0, -1), joinBlocks(last, path.slice(1), first, next.slice(1)), ...rest]
      : [...block.children, ...more.children];
  return { ...block, children };
};

/** Pieces standing together as the blocks they are parts of. */
export const joinNotePieces = (pieces: readonly NotePiece[]): NoteBlock[] => {
  const joined: NotePiece[] = [];
  for (const piece of pieces) {
    const last = joined.at(-1);
    if (last?.at !== piece.at) joined.push(piece);
    else
      joined[joined.length - 1] = {
        ...piece,
        block: joinBlocks(last.block, last.path, piece.block, piece.path),
      };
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

/** What a piece ends in, inside the lists and quotes round it. */
const innermost = (block: NoteBlock): NoteBlock =>
  isHolder(block) && block.children.length ? innermost(block.children.at(-1)!) : block;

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
    ...(innermost(block).kind === "heading" && { heading: true }),
  };
};
