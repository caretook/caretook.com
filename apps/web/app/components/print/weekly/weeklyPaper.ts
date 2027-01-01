import { againHeight } from "../../../lib/booklet/sheetFlow";
import { SHEET_MM, wrappedLines } from "../../../lib/booklet/typeStep";

// Where the weekly chart's sheets of paper end, worked out from the data by counting lines: each sheet is a table of
// its own with the day headings (Safari repeats none), a group that fits no longer starts the next sheet, and no
// medicine or group heading is parted from its rows. One size: a row is as high as its boxes. Pure.

/** A medicine's rows: how many, what kind, and its words, a line of the first column each (`title` stands larger). */
export type WeeklyBlock = { kind: WeeklyLine; rows: number; title: string; lines: readonly string[] };
/** A row of boxes; of boxes under their time; of a time and initials to write. */
export type WeeklyLine = "dose" | "timed" | "written";
/** Rows `from` to before `to` of a group's medicine. */
export type WeeklyPiece = { block: number; from: number; to: number };
/** One sheet's part of a group; `continued`: the rest is on the sheet before. */
export type WeeklyPart = { group: number; continued: boolean; pieces: WeeklyPiece[] };

const MM_PER_POINT = 25.4 / 72;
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
    const first = blocks[0];
    if (!first) continue;
    const whole = GROUP + blocks.reduce((mm, block) => mm + blockHeight(block, block.rows), 0);
    if (sheet.length && whole > left && (whole <= fresh || GROUP + blockHeight(first, first.rows) > left))
      turn();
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
            turn();
            part = null;
            continue;
          }
          rows = Math.min(rows, Math.max(1, fits));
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
