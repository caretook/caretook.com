import type { Nutrient, NUTRIENTS } from "../../db/schema/timeline/nutrition";
import type { ML_PER_FL_OZ } from "../../db/schema/timeline/vitals";
import type { ScanBox, ScanLine } from "./scanText";

import { amountIn, FACTS_PANEL, nameNear, panelSigns, type PanelSigns, servingIn } from "./factsPanel";
import { lettersApart } from "./gatherLines";

// The rows of a Nutrition Facts panel: what a package's food has in one serving. A standard US panel of one column
// only. Which panel it is, is known by its heading alone: a protein powder's Supplement Facts print calories, protein
// and sodium too.

const HEADING = "nutritionfacts";
const squeezed = (text: string) => text.toLowerCase().replace(/[^\p{L}]/gu, "");
/** Whether a row is, or holds, the panel's heading, up to two letters misread. */
const isHeading = (text: string) => {
  const said = squeezed(text);
  return said.includes(HEADING) || lettersApart(said, HEADING, 2) <= 2;
};
const headingOf = (lines: readonly ScanLine[]): ScanLine | undefined =>
  lines.find(({ text }) => isHeading(text)) ??
  // Its two words, large, may be two rows.
  (lines.some(({ text }) => squeezed(text) === "facts")
    ? lines.find(({ text }) => squeezed(text) === "nutrition")
    : undefined);

/** Whether a text shows a Nutrition Facts panel: its heading is read, and no medicine's or supplement's. */
export const isNutritionFacts = (lines: readonly ScanLine[]): boolean =>
  !lines.some(({ text }) => FACTS_PANEL.test(text)) && headingOf(lines) !== undefined;

/** One number of the panel. `amount`: null where its row is there and says none that can be told. */
export type NutritionValue = {
  amount: number | null;
  /** Its printed row, as the words were read. */
  row?: string;
  doubt?: true;
  /** Of one in doubt, what else it may be: as another look read it, or with its unit mended. Only ever to pick. */
  rivals?: readonly number[];
};
/** The serving as printed. `rivals`: as another look read it, where it is in doubt. */
export type NutritionServing = { text: string; row?: string; doubt?: true; rivals?: readonly string[] };
/** What a panel says of one serving, as printed. */
export type NutritionRead = {
  /** Why none of its rows is read: it has more than one column of amounts. */
  unread?: "columns";
  serving?: NutritionServing;
  servingsPerContainer?: number;
  calories?: NutritionValue;
  nutrients: Partial<Record<Nutrient, NutritionValue>>;
  /** Those a small panel leaves out, and says so: "Not a significant source of trans fat and iron". */
  insignificant?: readonly Nutrient[];
};

/** Each row's name as the panel prints it, letters alone; the shorter ways some print it after. */
const NAMES: Record<Nutrient, readonly string[]> = {
  totalFat: ["totalfat"],
  saturatedFat: ["saturatedfat", "satfat"],
  transFat: ["transfat"],
  cholesterol: ["cholesterol", "cholest"],
  sodium: ["sodium"],
  totalCarbohydrate: ["totalcarbohydrate", "totalcarbohydrates", "totalcarb", "totalcarbs"],
  dietaryFiber: ["dietaryfiber", "fiber"],
  totalSugars: ["totalsugars", "sugars"],
  addedSugars: ["includesaddedsugars", "incladdedsugars", "addedsugars"],
  protein: ["protein"],
  vitaminD: ["vitamind", "vitd"],
  calcium: ["calcium"],
  iron: ["iron"],
  potassium: ["potassium", "potas"],
};
/** The unit each row is kept in: typed as the schema's, so a change there fails here. */
export const NUTRIENT_UNITS: { readonly [Name in Nutrient]: (typeof NUTRIENTS)[Name]["unit"] } = {
  totalFat: "g",
  saturatedFat: "g",
  transFat: "g",
  cholesterol: "mg",
  sodium: "mg",
  totalCarbohydrate: "g",
  dietaryFiber: "g",
  totalSugars: "g",
  addedSugars: "g",
  protein: "g",
  vitaminD: "mcg",
  calcium: "mg",
  iron: "mg",
  potassium: "mg",
};
/** Shorter names are a letter off too many other words. */
const NEAR_FROM = 7;
const nutrientOf = (label: string): Nutrient | null => {
  const said = squeezed(label);
  const all = Object.entries(NAMES) as [Nutrient, readonly string[]][];
  return (
    (all.find(([, names]) => names.includes(said)) ??
      all.find(([, names]) =>
        names.some((name) => name.length >= NEAR_FROM && lettersApart(said, name, 1) <= 1),
      ))?.[0] ?? null
  );
};

const PERCENT = /[<>]?\s*\d+\s*%/g;
/** Under these the panel has no more rows: its footnote, which names calories and, on older ones, fats again. */
const ENDS =
  /daily\s+values?\s*\(?\s*(?:dv\)?\s*)?(?:tells|are\s+based)|2,?000\s+calories|not\s+a\s+significant|^\W*ingredients?\b/i;
/** The heading of a second column of amounts. */
const COLUMNS =
  /\bas\s+(?:prepared|packaged)\b|^\W*(?:per\s+\S+\s+)?per\s+(?:container|package|bottle|pouch)\b/i;
/** So many rows with two amounts each are two columns; one alone may be a misreading. */
const DOUBLED = 2;

/** What stands at the panel's left edge where its heading wasn't read. */
const AT_EDGE = /^\W*(?:serving\s+size|amount\s+per|calories|total\s+fat|sodium)\b/i;
/**
 * Whether a line is printed beside the panel, not in it: an ingredients list or a footnote next to it is at the height
 * of its rows and ends none of them. The heading is as wide as its panel; on a tilted photo the two overlap a little.
 */
const OVERLAP = 0.1;
const isBesidePanel = ({ box }: Placed, edge: Placed | undefined) => {
  if (!edge) return false;
  const over = OVERLAP * edge.box.width;
  return (
    box.x >= edge.box.x + edge.box.width - over ||
    (box.x + box.width <= edge.box.x + over && box.x + box.width / 2 < edge.box.x)
  );
};

/**
 * "8 servings" and "per container" read as two pieces are one row, and no second column's heading. "Per 1 serving" is a
 * column's own.
 */
const SERVINGS = /^(?!\W*(?:amount\s+)?per\b).*(?:\d|^)\W*servings?\W*$/i;
const servingsOf = (row: Placed, rows: readonly Placed[]): Placed | undefined =>
  rows.find(
    (one) =>
      SERVINGS.test(one.text) &&
      one.box.x < row.box.x &&
      Math.abs(middle(one) - middle(row)) < 0.6 * Math.max(one.box.height, row.box.height),
  );

/** What the reader takes for other letters in a panel's small amounts: "Og" is 0 g, "Calories O" none, "2meg" is 2 mcg. */
const mended = (text: string) =>
  text
    .replace(/(?<![\p{L}\p{N}])[oO](?=\s*m?c?g(?![\p{L}\p{N}]))/gu, "0")
    .replace(/(\bcalories\W{1,3})o(?![\p{L}\p{N}])/giu, "$10")
    .replace(/(\d\s*)meg(?!\p{L})/giu, "$1mcg");
/** A comma read in "Includes 10g, Added Sugars" parts nothing: the name is after its amount. As long as before, for the places in it. */
const ofAdded = (text: string) =>
  text.replace(/(\bincl\p{L}*\.?\s*\d[\d.]*\s*g\s*),(?=\s*added\s+sugars)/giu, "$1 ");
/** The pieces of a row that prints several totals beside each other ("Calcium 260mg 20% • Iron 8mg 45%", or a comma). */
const piecesOf = (text: string) =>
  ofAdded(text)
    .replace(/(\d\s*(?:%|m?c?g))\s*,\s*(?=\p{L})|(\d\s*%)\s+(?=\p{L})/gu, "$1$2•")
    .split(/[•·|]/)
    .filter((piece) => piece.trim());

/** The signs of a Nutrition Facts panel: whole from its heading to its footnote, or an ingredients list under it. */
export function nutritionSigns(lines: readonly ScanLine[], frame: ScanBox): PanelSigns {
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const head = headingOf(placed) as Placed | undefined;
  const end =
    head &&
    placed
      .filter(
        (line) =>
          ENDS.test(line.text) && middle(line) > middle(head) + head.box.height && !isBesidePanel(line, head),
      )
      .sort((a, b) => middle(a) - middle(b))[0];
  return panelSigns(placed, head, end, frame);
}

type Placed = ScanLine & { box: ScanBox };
const middle = ({ box }: Placed) => box.y + box.height / 2;
/** The lines with their places; pasted ones, which have none, as rows under each other. */
const placedOf = (lines: readonly ScanLine[]): Placed[] =>
  lines.map((line, i) => ({
    ...line,
    box: line.box ?? { x: 0, y: 1.5 * i, width: line.text.length / 2, height: 1 },
  }));

const numberOf = (text: string) => Number(text.replace(/,(?=\d{3})/g, "").replace(",", "."));

/** The calories: a number with no unit, beside the word or right under it, and often much larger. */
function caloriesIn(rows: readonly Placed[]): NutritionValue | undefined {
  for (const row of rows) {
    const said = /^\W*calories(?:\s+per\s+serving)?\W*(\d[\d,]*)?\W*$/i.exec(row.text);
    if (!said) continue;
    if (said[1]) return { amount: numberOf(said[1]), row: row.text };
    const tall = (one: Placed) => Math.max(one.box.height, row.box.height);
    const down = (one: Placed) => middle(one) - middle(row);
    const isBeside = (one: Placed) => one.box.x > row.box.x && Math.abs(down(one)) < 0.7 * tall(one);
    const [number] = rows
      .filter(({ text }) => /^\W*\d[\d,]*\W*$/.test(text))
      .filter(
        (one) =>
          isBeside(one) ||
          (down(one) > 0 && down(one) < 2 * tall(one) && Math.abs(one.box.x - row.box.x) < 8 * tall(one)),
      )
      .sort((a, b) => Number(isBeside(b)) - Number(isBeside(a)) || Math.abs(down(a)) - Math.abs(down(b)));
    if (!number) return { amount: null, row: row.text, doubt: true };
    const row1 = `${row.text}${isBeside(number) ? " " : "\n"}${number.text}`;
    return { amount: numberOf(/\d[\d,]*/.exec(number.text)![0]), row: row1 };
  }
  return undefined;
}

const servingsIn = (lines: readonly ScanLine[]): number | undefined => {
  for (const { text } of lines) {
    const said =
      /(\d+(?:\.\d+)?)\s+servings?\s+per\b/i.exec(text) ??
      /servings?\s+per\s+\p{L}+\D{0,12}?(\d+(?:\.\d+)?)/iu.exec(text);
    const count = said && Number(said[1]);
    if (count) return count;
  }
  return undefined;
};

const INSIGNIFICANT = /not\s+a\s+significant\s+source\s+of\b/i;
/** The nutrients a panel says it has next to none of, a sentence of several lines; `rows`: the panel's, from the top. */
function insignificantIn(rows: readonly Placed[]): Nutrient[] {
  const from = rows.findIndex(({ text }) => INSIGNIFICANT.test(text));
  if (from < 0) return [];
  const said = rows
    .slice(from)
    .map(({ text }) => text)
    .join(" ")
    .split(INSIGNIFICANT)[1]!;
  return said
    .split(/[.%*]/)[0]!
    .split(/,|\b(?:and|or)\b/i)
    .flatMap((name) => nutrientOf(name) ?? []);
}

/** Facts of running text, each with what parts it from the next: "Sodium 190mg (8% DV),", or its bracket alone. */
const PARTED =
  /\d\s*m?c?g\s*(?:\(?\s*[<>]?\s*\d+\s*%\s*(?:dv)?\s*\)?\s*)?(?:[,;]|(?<=\)\s*)\.|(?<=dv\s*\)\s*)(?=\p{L}))/giu;
const AMOUNTS = /\d\s*m?c?g(?![\p{L}\p{N}])/giu;
/** So many of them, and at least half of its amounts, are running text, wherever its lines end. */
const RUNNING = 2;
const isRunning = (text: string) => {
  const count = (of: RegExp) => text.match(of)?.length ?? 0;
  return count(PARTED) >= RUNNING && 2 * count(PARTED) >= count(AMOUNTS);
};

/** What a number with its unit misread may be: "89" is 8 g with its g read as a 9, or 89. */
const amountsMeant = (digits: string, name: Nutrient): number[] => {
  const all = numberOf(digits);
  const isUnit = NUTRIENT_UNITS[name] === "g" && /\d9$/.test(digits);
  return [...(isUnit ? [numberOf(digits.slice(0, -1))] : []), all];
};

/** Pieces side by side whose heights differ by less, as a share of a line's, are one row. */
const SAME_ROW = 0.6;
/** A row so many times the usual step under the last has one between them that wasn't read: no fact goes on over it. */
const MISSED_ROW = 1.6;
type Printed = Placed & { printed: string };
/** How far down a line is at a place beside it, by its own lean. */
const downAt = (line: Placed, x: number) =>
  middle(line) + Math.tan(line.tilt ?? 0) * (x - line.box.x - line.box.width / 2);
const rightOf = ({ box }: Placed) => box.x + box.width;
/** How far two pieces side by side are from one row, where they meet: round a bottle each leans its own way. */
const offLevel = (left: Placed, right: Placed) => {
  const meet = (rightOf(left) + right.box.x) / 2;
  return Math.abs(downAt(left, meet) - downAt(right, meet));
};
/** The printed rows from the top, the pieces of each from the left. */
function rowsOf(lines: readonly Printed[]): Printed[][] {
  const rows: Printed[][] = [];
  for (const line of [...lines].sort((a, b) => a.box.x - b.box.x)) {
    const [nearest] = rows
      .flatMap((row) => {
        const last = row.at(-1)!;
        const off = offLevel(last, line);
        const isBeside = line.box.x > last.box.x + last.box.width / 2;
        return isBeside && off < SAME_ROW * Math.min(last.box.height, line.box.height) ? [{ row, off }] : [];
      })
      .sort((a, b) => a.off - b.off);
    if (nearest) nearest.row.push(line);
    else rows.push([line]);
  }
  const from = Math.min(...lines.map(({ box }) => box.x));
  return rows.sort(([a], [b]) => downAt(a!, from) - downAt(b!, from));
}
/** Running text as one, with the printed line each of its places is on. */
function joinedRun(lines: readonly Printed[]): {
  text: string;
  rowAt: (from: number, to: number) => string;
} {
  const rows = rowsOf(lines);
  const from = Math.min(...lines.map(({ box }) => box.x));
  const steps = rows.slice(1).map((row, i) => downAt(row[0]!, from) - downAt(rows[i]![0]!, from));
  const usual = [...steps].sort((a, b) => a - b)[Math.floor((steps.length - 1) / 2)] ?? 0;
  let text = "";
  const places: { from: number; printed: string }[] = [];
  rows.forEach((row, i) => {
    if (i > 0 && steps[i - 1]! > MISSED_ROW * usual) text += " • ";
    for (const line of row) {
      // A word parted at the line's end is one: "Sod-", "ium".
      text = /\p{L}-$/u.test(text) && /^\p{Ll}/u.test(line.text) ? text.slice(0, -1) : `${text} `;
      places.push({ from: text.length, printed: line.printed });
      text += line.text;
    }
  });
  return {
    text,
    rowAt: (from, to) =>
      places
        .filter((one, i) => one.from < to && (places[i + 1]?.from ?? Infinity) > from)
        .map(({ printed }) => printed)
        .join("\n"),
  };
}

/** A panel's text as one where it prints its facts so; null where each has a row of its own. */
function runOf(all: readonly Placed[], head: Placed | undefined): ReturnType<typeof joinedRun> | null {
  const facts = all.filter(({ text }) => text.match(AMOUNTS));
  if (!facts.length) return null;
  const x = Math.min(...facts.map(({ box }) => box.x));
  const block = { ...facts[0]!, box: { ...facts[0]!.box, x, width: Math.max(...facts.map(rightOf)) - x } };
  /** Under the heading, or on beside it: its first facts may stand in its own line, which it is taller than. */
  const isUnder = (line: Placed) =>
    !head ||
    line === head ||
    middle(line) > downAt(head, line.box.x + line.box.width / 2) ||
    (line.box.x > head.box.x + head.box.width / 2 &&
      offLevel(head, line) < Math.max(SAME_ROW * line.box.height, head.box.height / 2));
  const own = all.filter((line) => isUnder(line) && !isBesidePanel(line, block));
  const said = ({ text }: Placed) =>
    mended(text.replace(/^.*?nutrition\s*facts?\W*|^\W*(?:nutrition|facts)\W*$/i, ""));
  const lines = own
    .map((line) => ({ ...line, text: said(line), printed: line.text }))
    .filter(({ text }) => text.trim());
  const run = joinedRun(lines);
  return isRunning(run.text) ? run : null;
}

/** The headings over a panel's first fact, which stand before its name where the text is read as one. */
const OVER_FACTS = /^.*(?:\bamount\s+per\s+serving|\bdaily\s+values?)\b/i;
/** Where the facts of running text end: what is under them may go on in their last line. */
const RUN_ENDS = new RegExp(String.raw`${ENDS.source}|\bingredients?\s*:`, "i");
/**
 * A small panel's facts, which it prints as one text over several lines: "Calories 0, Total Fat 0g (0% DV), Sodium
 * 190mg (8% DV), Total" and "Carb. 1g (0% DV)". Each is the words before its amount, back to the last comma or bracket.
 */
function runningIn(run: ReturnType<typeof joinedRun>): NutritionRead {
  const end = run.text.search(RUN_ENDS);
  const text = ofAdded(end < 0 ? run.text : run.text.slice(0, end));

  const nutrients: NutritionRead["nutrients"] = {};
  const add = (
    name: Nutrient,
    { amount, ...read }: Omit<NutritionValue, "row">,
    from: number,
    to: number,
  ) => {
    const had = nutrients[name];
    if (had && had.amount !== null) {
      // Printed twice with two amounts: which is one serving's can't be told.
      if (amount !== null && amount !== had.amount)
        nutrients[name] = { ...had, doubt: true, rivals: [...(had.rivals ?? []), amount] };
      return;
    }
    if (had && amount === null) return;
    nutrients[name] = { amount, row: run.rowAt(from, to), ...read };
  };
  let at = 0;
  for (let found = amountIn(text); found; found = amountIn(text.slice(at))) {
    const [since, from, to] = [at, at + found.at, at + found.end];
    const pieces = [...text.slice(since, from).matchAll(/(?:(?<=\d),(?=\d{3})|[^,;:()•|])+/g)];
    at = to;
    const own = pieces.pop();
    // "Total Fat 89," among them: its row is there, its unit misread.
    for (const piece of pieces) {
      const [, bare = "", digits = ""] =
        /^(\D*\p{L}\D*?)\s*(\d+)\s*$/u.exec(piece[0].replace(PERCENT, " ")) ?? [];
      const name = nutrientOf(bare);
      const start = since + piece.index;
      const end = start + piece[0].length;
      if (name) add(name, { amount: null, doubt: true, rivals: amountsMeant(digits, name) }, start, end);
    }
    const label = (own?.[0] ?? "")
      .replace(OVER_FACTS, " ")
      .replace(PERCENT, " ")
      .replace(/\bdv\b/gi, " ");
    const isLess = /less\s+than|</i.test(label);
    // "(Incl. 2g Added Sugars": its name is after its amount, but for an amount with a name of its own.
    const after = /^\W*(?:incl\p{L}*)?\W*$/iu.test(label)
      ? /^\s*(added\s+sugars)\b/i.exec(text.slice(to))
      : null;
    const name = after ? "addedSugars" : nutrientOf(label.replace(/less\s+than/i, "").replace(/^.*\d/, ""));
    if (!name) continue;
    const [number, unit] = found.text?.split(" ") ?? [];
    const amount = number === undefined ? null : numberOf(number);
    const sure = amount !== null && !isLess && unit === NUTRIENT_UNITS[name];
    const start = from - (own?.[0].trimStart().length ?? 0);
    add(name, { amount, ...(!sure && { doubt: true as const }) }, start, to + (after?.[0].length ?? 0));
  }

  const calories =
    /\bcalories(?:\s+per\s+serving)?\s*[:.]?\s*(\d[\d,]*\d|\d)(?!\s*\p{L}{1,3}\b|[\d.])/iu.exec(text);
  const size =
    /\bserv(?:ing|\.)?\s*size\s*:?\s*(.*?)(?=[\s,.;]*(?:amount|servings|about\s+\d+\s+serv|calories|;|$))/iu.exec(
      text,
    );
  const serving = size && servingIn([{ text: `Serving size ${size[1]!.replace(/^about\s+(?=\d)/i, "")}` }]);
  const count =
    servingsIn([{ text }]) ?? Number(/\bservings\s*:?\s*(?:about\s+)?(\d+(?:\.\d+)?)/i.exec(text)?.[1] ?? 0);
  const rowOf = (found: RegExpExecArray) => run.rowAt(found.index, found.index + found[0].length);
  return {
    ...(serving && { serving: { text: serving, row: rowOf(size) } }),
    ...(count > 0 && { servingsPerContainer: count }),
    ...(calories && { calories: { amount: numberOf(calories[1]!), row: rowOf(calories) } }),
    nutrients,
  };
}

/** What a Nutrition Facts panel says, from a photo's lines. The same rows with no heading read give the same. */
export function nutritionIn(lines: readonly ScanLine[]): NutritionRead {
  const heading = headingOf(lines);
  const all = placedOf(lines);
  const head = heading && all[lines.indexOf(heading)];
  const top = head ? middle(head) : -Infinity;
  const under = all.filter((line) => middle(line) > top).sort((a, b) => middle(a) - middle(b));
  const edge = head ?? under.find(({ text }) => AT_EDGE.test(text));
  const end = under.findIndex((line) => ENDS.test(line.text) && !isBesidePanel(line, edge));
  const rows = (end < 0 ? under : under.slice(0, end)).map((row) => ({ ...row, text: mended(row.text) }));

  // "About 15 chips (28g)": the serving is what it is about.
  const serving = servingIn(
    rows.map((row) => ({ ...row, text: row.text.replace(/^(.*serving\s+size\W*)?about\s+(?=\d)/i, "$1") })),
  );
  const servingRow = lines.find(({ text }) => /serving\s+size/i.test(text))?.text;
  const columns = rows.filter(({ text }) => COLUMNS.test(text));
  const parted = columns.flatMap((row) => {
    const servings = servingsOf(row, rows);
    return servings ? [{ text: `${servings.text} ${row.text}` }] : [];
  });
  const servingsPerContainer = servingsIn([...rows, ...parted]);
  const insignificant = insignificantIn(under.filter((line) => !isBesidePanel(line, edge)));
  const about = {
    ...(insignificant.length > 0 && { insignificant }),
    ...(serving && { serving: { text: serving, ...(servingRow && { row: servingRow }) } }),
    ...(servingsPerContainer && { servingsPerContainer }),
  };

  const run = runOf(all, head);
  if (run) return { ...(insignificant.length > 0 && { insignificant }), ...runningIn(run) };

  const nutrients: NutritionRead["nutrients"] = {};
  const doubled = new Set<Nutrient>();
  for (const row of rows)
    for (const text of piecesOf(row.text)) {
      const plain = text.replace(PERCENT, " ");
      const found = amountIn(plain);
      if (!found) {
        // "Total Fat 89": the row is there, its unit misread.
        const [, bare = "", digits = ""] = /^(\D*\p{L}\D*?)\s*(\d+(?:[.,]\d+)*)/u.exec(plain) ?? [];
        const name = nutrientOf(bare);
        if (name)
          nutrients[name] ??= {
            amount: null,
            row: row.text,
            doubt: true,
            rivals: amountsMeant(digits, name),
          };
        continue;
      }
      const rest = plain.slice(found.end);
      const second = amountIn(rest);
      const label = `${plain.slice(0, found.at)} ${second ? rest.slice(0, second.at) : rest}`;
      // "Less than 1g" and "<1g" are less than what would be saved: said as read, and asked.
      const isLess = /less\s+than|</i.test(label);
      const own = label.replace(/less\s+than/i, "");
      const near = /\p{L}{3}/u.test(own) ? null : nameNear(row, rows);
      const name = nutrientOf(near ? near.line.text.replace(PERCENT, " ") : own);
      if (!name) continue;
      // Another column's amount of the row just read.
      const isSecond = second !== null || (near !== null && nutrients[name]?.amount != null);
      if (isSecond) doubled.add(name);
      if (nutrients[name]?.amount != null) continue;
      const [number, unit] = found.text?.split(" ") ?? [];
      const printed = near ? `${near.line.text}${near.beside ? " " : "\n"}${row.text}` : row.text;
      const amount = number === undefined ? null : numberOf(number);
      const doubt = amount === null || isLess || unit !== NUTRIENT_UNITS[name];
      nutrients[name] = { amount, row: printed, ...(doubt && { doubt: true as const }) };
    }
  if (doubled.size >= DOUBLED || columns.length > parted.length)
    return { unread: "columns", ...about, nutrients: {} };
  const calories = caloriesIn(rows);
  return { ...about, ...(calories && { calories }), nutrients };
}

const FL_OZ: typeof ML_PER_FL_OZ = 29.5735;
/** "1/2", "1 1/2"; or a plain number, never the end of a fraction. A point opens one but after a word or dots: "approx.240". */
const FRACTION = String.raw`(?<![\d/.,])(?:(\d+)[\s-]+)?(\d+)\s*/\s*(\d+)`;
const PLAIN_NUMBER = String.raw`(?<!\d|\d[.,]|\d\s*/\s*)((?<![\p{L}.,)])[.,]\d+|\d+(?:[.,]\d+)?)`;
/**
 * How much of a drink a serving is, in mL, as it prints it ("8 fl oz (240 mL)", "1/2 L"); null where it says no
 * volume.
 */
export function servingVolume(serving: string): number | null {
  const said = serving.replace(/[¼-¾⅐-⅞]/g, (one) => ` ${one.normalize("NFKC")}`).replace(/[⁄∕]/g, "/");
  const before = (number: string, unit: string) =>
    new RegExp(String.raw`${number}\s*${unit}(?![\p{L}\p{N}])`, "iu").exec(said);
  const of = (unit: string) => {
    const part = before(FRACTION, unit);
    if (part) return Number(part[3]) ? Number(part[1] ?? 0) + Number(part[2]) / Number(part[3]) : null;
    const found = before(PLAIN_NUMBER, unit);
    const number = found?.[1];
    if (number === undefined) return null;
    // "approx.5 L": its point may be a decimal's, and the digits alone would be ten times too much.
    if (unit === "l" && /^\d+$/.test(number) && /[.,]/.test(said[found!.index - 1] ?? "")) return null;
    return numberOf(number);
  };
  const [ml, liters, ounces] = [of("mls?"), of("l"), of(String.raw`fl\.?\s*oz`)];
  const volume = ml ?? (liters !== null ? liters * 1000 : ounces !== null ? ounces * FL_OZ : null);
  return volume ? Math.round(volume) : null;
}

/** What a US label takes a kitchen measure to hold, in mL. */
const MEASURES: readonly [RegExp, number][] = [
  [/^cups?$/i, 240],
  [/^(?:tbsps?|tablespoons?|cdas?|cucharadas?)$/i, 15],
  [/^(?:tsps?|teaspoons?|cdtas?|cditas?|cucharaditas?)$/i, 5],
];
/** A serving in a kitchen measure as mL ("1 1/2 cups"), only ever a guess; null for any other. */
export function measureVolume(serving: string): number | null {
  const [, whole, top, under, plain, unit = ""] =
    /(?<![\d/.,])(?:(?:(\d+)[\s-]+)?(\d+)\s*\/\s*(\d+)|(\d+(?:\.\d+)?))\s*(\p{L}+)/u.exec(serving) ?? [];
  const each = MEASURES.find(([name]) => name.test(unit))?.[1];
  const count = plain ? Number(plain) : Number(whole ?? 0) + Number(top) / Number(under);
  return each && Number.isFinite(count) && count > 0 ? Math.round(count * each) : null;
}

/** Whether a serving is a drink's: a volume, but by the spoon, as a sauce or a dressing is ("2 tsp (10 mL)"). */
export const isDrunk = (serving: string): boolean =>
  servingVolume(serving) !== null &&
  !(serving.match(/\p{L}+/gu) ?? []).some((word) =>
    MEASURES.some(([name, mL]) => mL < 50 && name.test(word)),
  );

/** Whether a serving says what it weighs: no drink's does. */
export const servingWeighs = (serving: string): boolean => /\d\s*(?:g|grams?|oz)(?!\p{L})/iu.test(serving);

/** How much is in the package, off its front: its volume in mL, and the printed line. */
export type NetContents = { volume: number; row: string };
/** A volume beside one of these is no package's: a claim's, a serving's, or one can's of several. */
const NO_NET =
  /\bper\b|\bpor\b|serving|porci|makes|\beach\b|\bpack\b|\b(?:cans|bottles|latas|botellas)\b|\d\s*[x×]\s*\d|\d\s*m?c?g\b/i;
/** Less than this is a misreading ("2 FL OZ" of "12"), or a taste. */
const NET_LEAST = 50;
/** The package's volume as its front prints it, its mL before its fluid ounces; none where two lines say two. */
export function netContentsIn(lines: readonly ScanLine[]): NetContents | null {
  const all = lines.flatMap(({ text }) => {
    if (NO_NET.test(text)) return [];
    const volume = servingVolume(text.replace(/\b(?:liters?|litres?|litros?)\b/gi, "L"));
    return volume && volume >= NET_LEAST ? [{ volume, row: text }] : [];
  });
  const printed = all.filter(({ row }) => /\d\s*ml(?!\p{L})/iu.test(row));
  const [first, ...others] = printed.length ? printed : all;
  return first && others.every(({ volume }) => volume === first.volume) ? first : null;
}

/** So many of a panel's rows, its calories among them, are a panel though its heading isn't read. Never what proves one. */
const ROWS_ENOUGH = 3;
export const hasNutritionRows = (lines: readonly ScanLine[]): boolean => {
  const { calories, nutrients } = nutritionIn(lines);
  return !!calories && Object.keys(nutrients).length >= ROWS_ENOUGH;
};
