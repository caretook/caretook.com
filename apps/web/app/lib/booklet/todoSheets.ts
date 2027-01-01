// The booklet's to-do list cut into sheets, each row at its place: a photo of a filled sheet is read by these places,
// and the print saves them (`printed_sheet`). Worked out by counting letters, since the sheets' layout can't be
// measured before it is printed. Cautious: a row counted too long stands a little higher, never cut. Places are in
// the units of the Timeline sheet's map (`sheetMap.ts`), from the paper's top. Pure.

/** Changes when a place or a size on the to-do sheet does: the saved record names it. */
export const TODO_SHEET_VERSION = 2;

/** The sheet's columns, from its left margin. An overdue date stands on one line in `due`, its time on the next. */
export const TODO_COLUMNS = { title: 1184, due: 358, done: 121, doneBy: 257 } as const;
/** The column headings; the first row, or the boxes of a sheet with no rows, starts at `TODO_TOP` or under them. */
export const TODO_TOP = 254.69;
export const TODO_HEAD = 56.7;
/** The lower code and its line start here: nothing above them goes further down. */
export const TODO_FOOT = 1384;
/** A row of one or two lines. */
export const TODO_ROW = 75.6;
/** The boxes for new to-dos, their heading and the space over it among them. */
export const NEW_TODOS_HEIGHT = 361.6;
/** A cell's space left and right of its words, and how much further in each level of subtasks stands. */
export const TODO_PAD = 9;
const STEP = 48;
/** As far in as a subtask goes, so a very deep one keeps room for its words. */
const DEEPEST = 480;

/** A row's type, in points, and its lines' height. */
export const TODO_TYPE = { title: 9.5, assignee: 8.5, due: 8.5, leading: 1.15 } as const;
/** Over and under a row's words together. */
const ROOM_AROUND = 13;

export type TodoSheetRowIn = { id: string; title: string; due: string; assignee: string; depth: number };
export type TodoPlace = {
  id: string;
  top: number;
  height: number;
  /** How far in the title stands. */
  indent: number;
  /** The title takes more than one line: it starts at the row's top. */
  long: boolean;
  /** Who it's for stands on a line of its own, under the title. */
  below: boolean;
};
export type TodoSheet = { rows: TodoPlace[]; newTodosTop: number | null };

const NARROW = /[ iIjlt.,:;'’!|()[\]fr/·-]/;
const WIDE = /[mwMWŴÆæŒœĲ@%&©®¼½¾—…]/;
const LOWER = /[a-zß-ÿ]/;
const LATIN = /[!-ſ‘-”–]/;
const PICTURE = /\p{Extended_Pictographic}/u;
/** The most a letter takes of its size across, a little over the sheet's font. */
export const letterWidth = (letter: string) => {
  if (NARROW.test(letter)) return 0.45;
  if (WIDE.test(letter)) return 1.05;
  if (LOWER.test(letter)) return 0.62;
  if (LATIN.test(letter)) return 0.78;
  // A picture is drawn larger than the letters beside it.
  return PICTURE.test(letter) ? 1.45 : 1.1;
};

const textWidth = (text: string) => [...text].reduce((sum, letter) => sum + letterWidth(letter), 0);

/** How many lines `text` takes in `width`, its words kept whole but for one longer than a line. */
export const linesOf = (text: string, width: number, size: number): number => {
  const room = width / size;
  const space = letterWidth(" ");
  let lines = 1;
  let used = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const wide = textWidth(word);
    if (used && used + space + wide <= room) {
      used += space + wide;
      continue;
    }
    if (used) {
      lines += 1;
      used = 0;
    }
    for (const letter of wide > room ? word : []) {
      const next = letterWidth(letter);
      if (used + next > room) {
        lines += 1;
        used = 0;
      }
      used += next;
    }
    if (wide <= room) used = wide;
  }
  return lines;
};

/** What stands between a title and who it's for. */
export const BEFORE_ASSIGNEE = " · ";

/** `typeUnits`: points of type in the map's units, as the sheet prints them. */
const placeRow = (row: TodoSheetRowIn, top: number, typeUnits: (points: number) => number): TodoPlace => {
  const indent = Math.min(row.depth * STEP, DEEPEST);
  const width = TODO_COLUMNS.title - 2 * TODO_PAD - indent;
  const title = typeUnits(TODO_TYPE.title);
  const assignee = typeUnits(TODO_TYPE.assignee);
  const due = typeUnits(TODO_TYPE.due);
  const titleLines = linesOf(row.title, width, title);
  const below =
    !!row.assignee && linesOf(`${row.title}${BEFORE_ASSIGNEE}${row.assignee}`, width, title) > titleLines;
  const words = titleLines * title + (below ? linesOf(row.assignee, width, assignee) * assignee : 0);
  const dueWords = row.due ? linesOf(row.due, TODO_COLUMNS.due - 2 * TODO_PAD, due) * due : 0;
  const height = Math.max(TODO_ROW, Math.max(words, dueWords) * TODO_TYPE.leading + ROOM_AROUND);
  return {
    id: row.id,
    top,
    height: Math.round(height * 100) / 100,
    indent,
    long: titleLines > 1,
    below,
  };
};

/**
 * The sheets of a list, in its order: a row never split, the boxes for new to-dos under the last one, or on a sheet
 * of their own when they don't fit there. An empty list is the boxes' sheet.
 */
export const todoSheets = (
  rows: readonly TodoSheetRowIn[],
  typeUnits: (points: number) => number,
): TodoSheet[] => {
  const first = TODO_TOP + TODO_HEAD;
  const sheets: TodoSheet[] = [{ rows: [], newTodosTop: null }];
  let top = first;
  for (const row of rows) {
    let placed = placeRow(row, top, typeUnits);
    if (top > first && placed.top + placed.height > TODO_FOOT) {
      sheets.push({ rows: [], newTodosTop: null });
      placed = { ...placed, top: first };
    }
    sheets.at(-1)!.rows.push(placed);
    top = Math.round((placed.top + placed.height) * 100) / 100;
  }
  if (!rows.length) top = TODO_TOP;
  else if (top + NEW_TODOS_HEIGHT > TODO_FOOT) {
    sheets.push({ rows: [], newTodosTop: null });
    top = TODO_TOP;
  }
  sheets.at(-1)!.newTodosTop = top;
  return sheets;
};
