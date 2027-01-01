import { againHeight } from "../../../lib/booklet/sheetFlow";
import { MM_PER_POINT, SHEET_MM, wrappedLines } from "../../../lib/booklet/typeStep";

// Where the weekly chart's sheets of paper end, worked out from the data by counting lines: each sheet is a table of
// its own with the day headings (Safari repeats none), a group that no longer fits runs on over the next when a few of
// its rows fit, else starts there, no medicine or group heading is parted from its rows, and a group's last medicine
// of a row or two goes over with the one before it. One size: a row is as high as its boxes. Pure.

/** A medicine's rows: how many, what kind, and its words, a line of the first column each (`title` stands larger). */
export type WeeklyBlock = { kind: WeeklyLine; rows: number; title: string; lines: readonly string[] };
/** A row of boxes; of boxes under their time; of a time and initials to write. */
export type WeeklyLine = "dose" | "timed" | "written";
/** Rows `from` to before `to` of a group's medicine. */
export type WeeklyPiece = { block: number; from: number; to: number };
/** One sheet's part of a group; `continued`: the rest is on the sheet before. */
export type WeeklyPart = { group: number; continued: boolean; pieces: WeeklyPiece[] };

/** Left empty at the foot, for what the count gets wrong. */
const SPARE = 3;
/** A row of each kind, its rule with it. */
const ROW: Record<WeeklyLine, number> = { dose: 6.7, timed: 11, written: 9.4 };
const GROUP = 5.9;
const DAYS = 9.7;
/** The line under the last table. */
const CAPTION = 5;
/** The title, whose chart it is, the legend and the space under them. */
const HEAD = 20.5;
/** The first column inside its padding, and a line of its names and of the words under them. */
const COLUMN = SHEET_MM.width * 0.23 - 2.8;
const NAME = 10;
const WORDS = 9;
const LEADING = 1.15 * MM_PER_POINT;

// Semibold runs a little wider than the count's plain letter.
const nameLines = (text: string) => wrappedLines(text, COLUMN * 0.95, NAME);
/** Whether a dose's amount stands beside its name: when both fit its line. */
export const amountBeside = ({ kind, title, lines }: Pick<WeeklyBlock, "kind" | "title" | "lines">) =>
  kind === "dose" && nameLines([title, ...lines].join(" · ")) === 1;

const blockHeight = (block: WeeklyBlock, rows: number) => {
  const { kind, title, lines } = block;
  const words = lines.map((line) => wrappedLines(line, COLUMN, WORDS)).reduce((a, b) => a + b, 0);
  const text = nameLines(title) * NAME * LEADING + (amountBeside(block) ? 0 : words * WORDS * LEADING) + 1.6;
  return Math.max(text, rows * ROW[kind]);
};

/** The fewest rows a group leaves at a sheet's foot when it runs on over the next. */
const FEWEST = 3;
/** How many of a group's rows stand in `room`, its medicines whole but for one too high for any sheet. */
const rowsIn = (blocks: readonly WeeklyBlock[], room: number, fresh: number) => {
  let left = room - GROUP;
  let rows = 0;
  for (const block of blocks) {
    const height = blockHeight(block, block.rows);
    if (height > left) {
      const fits = Math.floor(left / ROW[block.kind]);
      const cut = height > fresh - GROUP && fits > 0 && blockHeight(block, fits) <= left;
      return rows + (cut ? fits : 0);
    }
    left -= height;
    rows += block.rows;
  }
  return rows;
};

const rowsOf = (pieces: readonly WeeklyPiece[]) => pieces.reduce((sum, { from, to }) => sum + to - from, 0);
const heightOf = (pieces: readonly WeeklyPiece[], blocks: readonly WeeklyBlock[]) =>
  pieces.reduce((mm, { block, from, to }) => mm + blockHeight(blocks[block]!, to - from), 0);
/**
 * Takes off `part`, the last on `sheet`, what goes over with the group's last medicine: the one before it, or all
 * of a part that only starts there and would keep too few. Nothing when it doesn't fit `room`, or is all on its sheet.
 */
const takenOver = (
  part: WeeklyPart,
  blocks: readonly WeeklyBlock[],
  sheet: readonly WeeklyPart[],
  room: number,
): WeeklyPiece[] => {
  const few = !part.continued && rowsOf(part.pieces.slice(0, -1)) < FEWEST;
  const count = few && sheet.length > 1 ? part.pieces.length : 1;
  const over = part.pieces.slice(-count);
  if ((count === part.pieces.length && sheet.length === 1) || heightOf(over, blocks) > room) return [];
  part.pieces = part.pieces.slice(0, -count);
  return over;
};

/** The chart's sheets; `who`: the line that says whose chart it is; `goesOn`: the one over each next sheet. */
export const weeklyPaper = (
  groups: readonly (readonly WeeklyBlock[])[],
  who = "",
  goesOn = "",
): WeeklyPart[][] => {
  const opens = SHEET_MM.height - SPARE - CAPTION - DAYS;
  const fresh = opens - (goesOn ? againHeight(goesOn, 1) : 0);
  const whoLines = Math.max(1, wrappedLines(who, SHEET_MM.width, 9));
  let sheet: WeeklyPart[] = [];
  const sheets = [sheet];
  let left = opens - HEAD - (whoLines - 1) * 4.2;
  const turn = () => {
    sheet = [];
    sheets.push(sheet);
    left = fresh;
  };
  for (const [group, blocks] of groups.entries()) {
    if (!blocks.length) continue;
    const whole = GROUP + blocks.reduce((mm, block) => mm + blockHeight(block, block.rows), 0);
    if (sheet.length && whole > left && rowsIn(blocks, left, fresh) < FEWEST) turn();
    let part: WeeklyPart | null = null;
    let begun = false;
    for (const [index, block] of blocks.entries()) {
      let from = 0;
      while (from < block.rows) {
        const room = left - (part ? 0 : GROUP);
        const rest = blockHeight(block, block.rows - from);
        let rows = block.rows - from;
        if (rest > room) {
          // Too high for any sheet, it is cut between two of its rows; else it goes on whole.
          const fits = Math.floor(room / ROW[block.kind]);
          const cut = rest > fresh - GROUP || !sheet.length;
          if (sheet.length && (!cut || fits < 1 || blockHeight(block, fits) > room)) {
            const last = index === blocks.length - 1 && !from && rows < FEWEST;
            const over: WeeklyPiece[] =
              last && part ? takenOver(part, blocks, sheet, fresh - GROUP - rest) : [];
            // All of it goes over: it starts there.
            if (part && !part.pieces.length) {
              sheet.pop();
              begun = false;
            }
            turn();
            part = null;
            if (over.length) {
              part = { group, continued: begun, pieces: over };
              begun = true;
              sheet.push(part);
              left -= GROUP + heightOf(over, blocks);
            }
            continue;
          }
          rows = Math.min(rows, Math.max(1, fits));
          // Never its one last row alone over the next sheet.
          if (index === blocks.length - 1 && rows > 1 && block.rows - from - rows === 1) rows -= 1;
        }
        if (!part) {
          part = { group, continued: begun, pieces: [] };
          begun = true;
          sheet.push(part);
          left -= GROUP;
        }
        part.pieces.push({ block: index, from, to: from + rows });
        left -= blockHeight(block, rows);
        from += rows;
        if (from < block.rows) {
          turn();
          part = null;
        }
      }
    }
  }
  return sheets;
};
