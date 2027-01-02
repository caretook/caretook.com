import type { MEDICATION_LIMITS } from "../../db/schema/medications/medication";
import type {
  INGREDIENT_LIMITS,
  MedicationIngredients,
} from "../../db/schema/medications/medicationIngredients";
import type { PanelType } from "./drugMatch";
import type { LabelLists } from "./medicationRules";
import type { ScanBox, ScanLine } from "./scanText";
import type { TurnPart } from "./turn";

import { STRENGTH_UNITS, UNIT_TEXT } from "../medications/medicationWords";
import {
  COMMON_SUPPLEMENTS,
  ingredientName,
  smallName,
  SUPPLEMENT_NAMES,
} from "../medications/supplementNames";
import { isSaltWord } from "./drugMatch";
import { lettersApart } from "./gatherLines";

// The table of a Drug Facts or Supplement Facts panel: each ingredient with its amount. A view gives the rows it
// shows (`panelParts`), a turn counts them, and they are one medicine: its name and strength joined
// (`joinedParts`), and a line for each (`panelIngredients`).

/**
 * What a supplement's panel starts at, its spaces aside. Its heading may be split over two rows ("Amount", "Per
 * Serving"): then the serving size over it is the start, for at "Per Serving" alone, views with less of the panel gave
 * more misread amounts.
 */
const HEADINGS = ["supplementfacts", "amountperserving", "servingsize"];
const HEADING_SLIPS = 2;

/** The heading of a Drug Facts or Supplement Facts panel. Only a product sold with no prescription has one. */
export const FACTS_PANEL = /\b(drug|supplement)\s+facts\b/i;

/**
 * Whether a row says one of them, run together with other words ("Serving Size15mL") or up to two letters off, but no
 * more than one short: where the edge of view cut the heading it cut the names under it too.
 */
function isHeading(text: string): boolean {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const near = (said: string) =>
    HEADINGS.some(
      (heading) =>
        said.length >= heading.length - 1 && lettersApart(said, heading, HEADING_SLIPS) <= HEADING_SLIPS,
    );
  return (
    HEADINGS.some((heading) => words.join("").includes(heading)) ||
    words.some((_, from) =>
      [1, 2, 3].some((many) => {
        const said = words.slice(from, from + many).join("");
        // A digit may be a letter misread ("Am0unt"), or start what follows ("Size15mL").
        return near(said) || near(said.replace(/\p{N}.*$/u, ""));
      }),
    )
  );
}

/** Drug Facts print columns side by side; Supplement Facts are one table. */
const PANELS = {
  drug: {
    starts: (text: string) => /(?<!in)active\s+ingredients?/i.test(text),
    stops: /^\W*(?:uses?|warnings?|directions?|other\s+information|inactive|questions)\b/i,
    skips: /^\W*\(?\s*in\s+each|^\W*purposes?\W*$/i,
  },
  supplement: {
    starts: isHeading,
    stops: /other\s+ingredients|not\s+established|^\W*[*†]|percent\s+daily|^\W*(?:directions|warning)/i,
    skips: /serving\s+size|servings?\s+per|amount\s+per|daily\s+value|^\W*%/i,
  },
} as const;

/** The supplements by how a panel may write them, each as the list spells it. */
const SUPPLEMENTS = new Map([
  ...SUPPLEMENT_NAMES.map((name): [string, string] => [name.toLowerCase().replace("-", " "), name]),
  // A capital I is read as an L, and Lodine is a medicine.
  ["lodine", "Iodine"],
]);

const supplementNamed = (words: string) => SUPPLEMENTS.get(words.toLowerCase().replaceAll("-", " "));

/** SAMe by its long name, which a look rarely reads whole: the end of it alone is another ingredient. */
const SAME = /\baden\S{0,6}[\s-]{0,2}\S{0,3}m[aeo]thion/i;

/** The supplement that a listed medicine's name is a misreading of, a letter off, as Lodine is of Iodine; else null. */
export function supplementMeant(name: string): string | null {
  const said = name.toLowerCase();
  const own = supplementNamed(said);
  if (own) return own.toLowerCase() === said ? null : own;
  if (!/^\p{L}{5,}$/u.test(said)) return null;
  for (const [word, written] of SUPPLEMENTS) if (lettersApart(said, word, 1) <= 1) return written;
  return null;
}

/** How the lists write a line, where all of it is a name one of them has. */
export const listedName = (text: string, matchName: Names["matchName"]): string | null => {
  const name = supplementNamed(text.trim()) ?? matchName(text);
  return name && (supplementMeant(name) ?? name);
};

/** The one name of the lists that a misread word is a letter off, or two where it is long: a supplement's first, but on a Drug Facts box. */
export const nearListed = (word: string, nearName: Names["nearName"], type?: PanelType): string | null => {
  const said = word.toLowerCase();
  const slips = said.length >= 8 ? 2 : 1;
  const close = (name: string) => lettersApart(said, name.toLowerCase(), slips) <= slips;
  const near = [...SUPPLEMENTS.values()].filter((name) => name.length >= 4 && close(name));
  // On a Drug Facts box a medicine comes before a supplement as near.
  if (near.length && type !== "otc") return near.length === 1 ? near[0]! : null;
  const name = nearName?.(word, type);
  // Never the rest of a name cut short: that much isn't printed there.
  if (name && close(name)) return name;
  return near.length === 1 ? near[0]! : null;
};

/** A percent is of the daily value, never how much. */
const UNITS = [...STRENGTH_UNITS.split("|").filter((unit) => unit !== "%"), "cfu"].join("|");
const AMOUNT = new RegExp(String.raw`(\d+(?:[.,]\d+)*)\s*(${UNITS})(?![\p{L}\p{N}])`, "iu");

/**
 * The number `digits` are part of, null where what is `before` them doesn't tell whether they are the whole of it.
 * Dots in a row lead the eye to it; one alone after a space or a bracket is its decimal point; one right after a word
 * may be either; a comma means digits were cut off.
 */
function wholeNumber(before: string, digits: string): string | null {
  if (!/[.,…]$/.test(before) || /(?:\.\s*\.|…)$|…\s*\.$/.test(before)) return digits;
  const alone = before.endsWith(".") && !/[\p{L})\]]\.$|\p{N}\s*\.$/u.test(before);
  return alone ? `0.${digits}` : null;
}

/** The first amount a row says, and where it stands: its `text` is null where its number can't be told whole. */
export function amountIn(row: string): { at: number; end: number; text: string | null } | null {
  const found = AMOUNT.exec(row);
  if (!found) return null;
  const [all, digits, unit] = found as unknown as [string, string, string];
  const number = wholeNumber(row.slice(0, found.index), digits);
  return {
    at: found.index,
    end: found.index + all.length,
    text: number && `${number} ${UNIT_TEXT[unit.toLowerCase()] ?? unit.toLowerCase()}`,
  };
}

/** A liquid's amount is in so much of it, said after the amount ("160 mg/5 mL") or once over them all ("in each 5 mL"). */
const VOLUME = String.raw`(\d+(?:\.\d+)?)?\s*ml(?![\p{L}\p{N}])`;
const PER_VOLUME = new RegExp(String.raw`^\s*(?:/|per\b)\s*${VOLUME}`, "iu");
const IN_EACH = new RegExp(String.raw`in\s+each\b\D{0,20}?${VOLUME}`, "iu");
const perVolume = (said: RegExpExecArray | null | undefined) =>
  said ? `/${said[1] ? `${said[1]} ` : ""}mL` : "";

type Placed = ScanLine & { box: NonNullable<ScanLine["box"]> };
const middle = ({ box }: Placed) => box.y + box.height / 2;

/**
 * The line that names an amount standing alone in its row: beside it on its left, or right above it. Of two tables
 * side by side, the name nearest on its left is an amount's own.
 */
export function nameNear<Line extends Placed>(
  row: Line,
  rows: readonly Line[],
): { line: Line; beside: boolean } | null {
  const above = (one: Placed) => middle(row) - middle(one);
  const beside = (one: Placed) => Math.abs(above(one)) < 0.6 * row.box.height;
  const rightOf = ({ box }: Placed) => box.x + box.width;
  const [line] = rows
    .filter((one) => one !== row && !AMOUNT.test(one.text))
    .filter((one) =>
      beside(one)
        ? one.box.x < row.box.x
        : above(one) > 0 &&
          above(one) < 2.2 * row.box.height &&
          Math.abs(one.box.x - row.box.x) < 8 * row.box.height,
    )
    .sort(
      (a, b) =>
        Number(beside(b)) - Number(beside(a)) ||
        (beside(a) ? rightOf(b) - rightOf(a) : Math.abs(above(a)) - Math.abs(above(b))),
    );
  return line ? { line, beside: beside(line) } : null;
}

type Names = Pick<LabelLists, "matchName" | "nearName" | "supplements">;

/** The words of a row that a name may be of. */
const wordsOf = (text: string) =>
  text
    .replace(/[(（][^)）]*[)）]?/g, " ")
    // An l read as a stroke: "Doxy/amine".
    .replace(/(?<=\p{L})[/|](?=\p{L})/gu, "l")
    .match(/[\p{L}\p{N}][\p{L}\p{N}-]*/gu) ?? [];

/** The runs of words in it, the longest first: from which word, to which. */
function runsOf(said: readonly string[]): { from: number; to: number; words: string }[] {
  const runs = [];
  for (let many = Math.min(said.length, 5); many > 0; many--)
    for (let from = 0; from + many <= said.length; from++)
      runs.push({ from, to: from + many, words: said.slice(from, from + many).join(" ") });
  return runs;
}

/** The longest run of words in a drug's row that is a listed name, or a letter off: "Buffered aspirin as below" is aspirin. */
function drugIn(text: string, { matchName, nearName }: Names): string | null {
  const said = wordsOf(text);
  for (const { words } of runsOf(said)) {
    const name = matchName(words);
    if (name) return name;
  }
  for (const word of nearName ? said : []) {
    const name = nearName!(word, "otc");
    if (name) return name;
  }
  return null;
}

/** What a supplement is bound to, as a word after its name: more than the medicines' salts ("picolinate"). */
const isBond = (word: string) =>
  isSaltWord(word) || /(?:ate|ide)$|^(?:\d?kcl|salt|dipotassium|natural)$/i.test(word);

/** Names of a group: a row that also names one of it is that one's, "Omega-3 EPA" EPA's. */
const GROUP =
  /^(?:omega-?\s?\d(?: fatty acids)?|(?:essential )?fatty acids|probiotics?|multivitamin|(?:vitamin )?b[ -](?:complex|vitamins)|(?:amino|nucleic) acids|(?:\S+ )?(?:bio)?(?:flavonoids|flavones|flavonols|isoflavones|polyphenols|anthocyanins?|carotenoids|tocopherols|tocotrienols|immunoglobulins))$/i;

/**
 * The supplement a panel's row names, never by a letter off, for a plain word may be near a medicine. The long list
 * only adds: a row keeps the name the common supplements and the medicines have for it, or takes a longer one with
 * that name inside. Else "Lemon pectin" is lemon.
 */
function supplementOf(text: string, names: Names): string | null {
  if (SAME.test(text)) return "SAMe";
  // "Vitamin E as d-alpha tocopheryl succinate" says what it is made from after what it is.
  const source = text.search(/\s(?:as|from)\s/i);
  const before = source > 0 ? supplementOf(text.slice(0, source), names) : null;
  if (before) return before;
  const { matchName, supplements } = names;
  const common = (words: string) => {
    const own = supplementNamed(words) ?? COMMON_SUPPLEMENTS.find(words);
    if (own) return own;
    const name = matchName(words);
    return name && (supplementMeant(name) ?? name);
  };
  const found: { name: string; from: number; to: number; known: boolean }[] = [];
  // Its salt by name: "5-Methyltetrahydrofolate, glucosamine salt".
  for (const { from, to, words } of runsOf(wordsOf(text.replace(/\b\p{L}+\s+salt\b/giu, " ")))) {
    const inside = found.find((one) => from < one.to && to > one.from);
    // Every word of it is another name's: that one is known by it.
    if (inside?.known || (inside && (from < inside.from || to > inside.to))) continue;
    const known = common(words);
    if (inside) inside.known = known !== null;
    else {
      const name = known ?? supplements?.find(words);
      if (name) found.push({ name, from, to, known: known !== null });
    }
  }
  const members = found.filter(({ name }) => !GROUP.test(name));
  // "Methylfolate calcium", "Rubidium chloride": bound to the one right before it. A mineral is, only to an acid.
  const isBound = (one: (typeof found)[number]) =>
    isBond(one.name) &&
    members.some(
      ({ name, to }) => to === one.from && (/(?:ate|acid)$/i.test(name) || (!one.known && !isBond(name))),
    );
  const own = members.filter((one) => !isBound(one)).sort((a, b) => a.from - b.from);
  const known = members.find((one) => one.known && own.includes(one));
  // Of two only the long list has, the plant stands before what is of it: "Oat beta-glucan".
  return (known ?? own.at(-1) ?? found[0])?.name ?? null;
}

/** Shorter names are a letter off too many other words. */
const NEAR_FROM = 7;

/** The one common supplement that words of a panel's row are a letter off: "Magnezium" is magnesium. */
function nearSupplement(text: string): string | null {
  for (const { words } of runsOf(wordsOf(text))) {
    const said = words.toLowerCase().replaceAll("-", " ");
    if (said.length < NEAR_FROM) continue;
    const near = new Set<string>();
    for (const [word, name] of SUPPLEMENTS) if (lettersApart(said, word, 1) <= 1) near.add(name);
    if (near.size === 1) return [...near][0]!;
  }
  return null;
}

const ingredientIn = (text: string, names: Names, supplement: boolean) =>
  supplement ? (supplementOf(text, names) ?? nearSupplement(text)) : drugIn(text, names);

/** A drug's name and a number whose unit was misread ("Examplol 7 rng"): the ingredient is there, how much isn't told. */
const UNTOLD = /^((?:\W*[\p{L}-]+){1,3})[^\p{L}\p{N}]+\d/u;

/** The units a misread one may be: "rng" is mg, "meg" mcg or mg. A "%" or a word is none. */
const MENDED_TO = ["mg", "mcg", "g", "IU"];
/** Words as short that are what they say. */
const NO_UNIT = /^(?:ml|in|m?c?g|iu|oz|of|or|to)$/i;
/**
 * What a row's amount may be where its unit was misread, the likeliest first: only ever to pick. None where no amount
 * was there to misread, or a unit is read, whose number is the trouble.
 */
export function amountsMended(row: string): string[] {
  const [, number, printed] =
    /\p{L}{3}[^\d]*?(?<![\d.,/])(\d+(?:[.,]\d+)?)\s*(\p{L}{1,4})(?![\p{L}\p{N}])/u.exec(row) ?? [];
  if (!number || !printed || NO_UNIT.test(printed) || !Number(number.replace(",", "."))) return [];
  const unit = printed.toLowerCase().replace("rn", "m").replace("q", "g");
  return MENDED_TO.map((to) => ({ to, apart: lettersApart(unit, to.toLowerCase(), 1) }))
    .filter(({ to, apart }) => apart <= 1 && (to.length > 1 || unit === "g"))
    .sort((a, b) => a.apart - b.apart)
    .filter(({ apart }, _, [nearest]) => apart === nearest!.apart)
    .map(({ to }) => `${number} ${to}`);
}

/** Where a view's panel starts, and the rows of its table; null where no such start is in view. */
function tableIn(lines: readonly ScanLine[]) {
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const firstOf = (starts: (text: string) => boolean) =>
    placed.filter((line) => starts(line.text)).sort((a, b) => a.box.y - b.box.y)[0];
  const drug = firstOf(PANELS.drug.starts);
  const start = drug ?? firstOf(PANELS.supplement.starts);
  if (!start) return null;
  const kind = drug ? "drug" : "supplement";
  const { stops, skips } = PANELS[kind];
  const { x, y, width, height } = start.box;
  const purpose = placed.filter(
    (line) =>
      /purpose/i.test(line.text) && Math.abs(middle(line) - middle(start)) < 3 * height && line.box.x > x,
  );
  // As far as the word Purpose on the start's row; with none in view, about three times as wide as the start.
  const right = purpose.length ? Math.max(...purpose.map(({ box }) => box.x + box.width)) : x + 3.2 * width;
  const column = placed
    .filter((line) => line.box.y > y + 0.3 * height)
    .filter(({ box }) => !drug || (box.x >= x - 1.2 * height && box.x < right))
    .sort((a, b) => middle(a) - middle(b));
  const end = column.findIndex((line) => stops.test(line.text));
  const rows = (end < 0 ? column : column.slice(0, end)).filter((line) => !skips.test(line.text));
  return { kind, start, column, rows } as const;
}

/** What of a facts panel a view shows whole: no photo is taken by itself without all three. */
export type PanelSigns = {
  /** Its heading is read, and something printed under its rows. */
  head: boolean;
  end: boolean;
  /** None of what stands between the two touches the picture's edge. */
  inside: boolean;
  /** Where the two stand, and how tall the heading is: a panel held still keeps them. */
  at?: { top: ScanBox; end: ScanBox };
};
/** How near the picture's edge, as a share of it, a row may be cut there. */
const AT_EDGE = 0.01;

/** The signs of a panel whose heading and end are these two lines; `frame`: the picture, in the lines' own places. */
export function panelSigns(
  lines: readonly ScanLine[],
  head: ScanLine | undefined,
  end: ScanLine | undefined,
  frame: ScanBox,
): PanelSigns {
  const [top, last] = [head?.box, end?.box];
  if (!top || !last) return { head: !!top, end: !!last, inside: false };
  const [dx, dy] = [AT_EDGE * frame.width, AT_EDGE * frame.height];
  const isInside = (box: ScanBox) =>
    box.x >= frame.x + dx &&
    box.y >= frame.y + dy &&
    box.x + box.width <= frame.x + frame.width - dx &&
    box.y + box.height <= frame.y + frame.height - dy;
  const inside = lines.every(({ box }) => {
    if (!box) return true;
    const down = box.y + box.height / 2;
    return down < top.y || down > last.y + last.height || isInside(box);
  });
  return { head: true, end: true, inside, at: { top, end: last } };
}

/** The signs of a Drug Facts or Supplement Facts panel: whole from its heading to what stands under its rows. */
export function factsSigns(lines: readonly ScanLine[], frame: ScanBox): PanelSigns {
  const placed = lines.flatMap((line) => (line.box ? [{ ...line, box: line.box }] : []));
  const first = (is: (text: string) => boolean) =>
    placed.filter(({ text }) => is(text)).sort((a, b) => a.box.y - b.box.y)[0];
  const isDrug = (text: string) => /drug\s*facts/i.test(text) || PANELS.drug.starts(text);
  const drug = first(isDrug);
  const head = drug ?? first((text) => isHeading(text) && !/serving|amount/i.test(text));
  const { stops } = PANELS[drug ? "drug" : "supplement"];
  const end =
    head &&
    placed
      .filter((line) => stops.test(line.text) && middle(line) > middle(head) + head.box.height)
      .sort((a, b) => middle(a) - middle(b))[0];
  return panelSigns(lines, head, end, frame);
}

const PERCENT = /\d\s*%/;
/** An amount that is no part of a rate, as a lab's "mg/dL" is. */
const OWN_AMOUNT = new RegExp(String.raw`${AMOUNT.source}(?!\s*/)`, "iu");
/**
 * With no start in view, this many rows with an amount and with a percent are still a supplement's table. Never
 * percents alone, though its units may be misread ("11 rng"): a blood count prints as many.
 */
const TABLE_ROWS = { amounts: 4, percents: 3 };
/** Whether a row ends in an amount's percent of a day's. */
export const isTableRow = (text: string) => {
  const amount = amountIn(text);
  return amount !== null && /^.*\d\s*%[^\p{L}\p{N}]*$/u.test(text.slice(amount.end));
};

/**
 * The rows that say how much in a view of a supplement's table without its start, or none: a part of one is enough, for
 * it is asked only that nothing in such a view names the box. Its amounts and percents may be columns of their own.
 */
export function rowsWithNoStart(lines: readonly ScanLine[]): readonly ScanLine[] {
  if (tableIn(lines)) return [];
  const amounts = lines.filter(({ text }) => OWN_AMOUNT.test(text));
  const percents = lines.filter(({ text }) => PERCENT.test(text));
  const few = lines.some(({ text }) => /daily\s*value/i.test(text)) ? 1 : 2;
  return amounts.length >= few && percents.length >= few ? [...amounts, ...percents] : [];
}

/**
 * The facts panel a view shows, its ingredients read or not: by where its table starts, else by rows of amounts
 * beside percents of a daily value, which only a supplement's has. `printed`: how many rows say how much, whether or
 * not anything names them. Amounts and percents may be columns of their own, so the longer one counts.
 */
export function factsIn(lines: readonly ScanLine[]): { kind: TurnPart["kind"]; printed: number } | null {
  const count = (rows: readonly ScanLine[], what: RegExp) =>
    rows.filter(({ text }) => what.test(text)).length;
  const table = tableIn(lines);
  if (table)
    return {
      kind: table.kind,
      printed: Math.max(count(table.rows, AMOUNT), table.kind === "drug" ? 0 : count(table.rows, PERCENT)),
    };
  const [amounts, percents] = [count(lines, OWN_AMOUNT), count(lines, PERCENT)];
  return amounts >= TABLE_ROWS.amounts && percents >= TABLE_ROWS.percents
    ? { kind: "supplement", printed: Math.max(amounts, percents) }
    : null;
}

/** What a supplement's panel prints of it as food: no ingredient, by any spelling a letter off. */
const AS_FOOD = [
  "calories",
  "energy",
  "fat",
  "totalfat",
  "saturatedfat",
  "transfat",
  "polyunsaturatedfat",
  "monounsaturatedfat",
  "cholesterol",
  "carbohydrate",
  "totalcarbohydrate",
  "fiber",
  "dietaryfiber",
  "solublefiber",
  "insolublefiber",
  "sugar",
  "sugars",
  "totalsugars",
  "addedsugars",
  "includes",
  "sugaralcohol",
  "protein",
  "sodium",
];
/** How a printed name ends where no list has it: a longer row is a sentence. */
const PRINTED_WORDS = 8;
const PRINTED_MAX = 80;

/** The words of a row no list knows, as printed; null where they name no ingredient. */
function printedName(text: string): string | null {
  const said = text
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})]+$/gu, "")
    .trim();
  const letters = said.match(/\p{L}/gu)?.length ?? 0;
  const bare = said
    .replace(/\([^)]*\)?/g, "")
    .toLowerCase()
    .replace(/[^\p{L}]/gu, "");
  const isFood = AS_FOOD.some(
    (word) => bare === word || (bare.length >= NEAR_FROM && lettersApart(bare, word, 1) <= 1),
  );
  return bare.length >= 3 && letters * 2 > said.length && said.length <= PRINTED_MAX && !isFood
    ? said.split(" ").length <= PRINTED_WORDS
      ? said
      : null
    : null;
}

/**
 * Whether a printed name reads as words do: no digit inside one ("Exarnp1e"), a vowel in each long one, and it is no
 * listed name a letter off ("Iran").
 */
const isClear = (name: string) =>
  ![...SUPPLEMENTS.keys()].some(
    (listed) => listed.length > 3 && lettersApart(name.toLowerCase(), listed, 1) <= 1,
  ) &&
  !/[^\p{L}\p{N}\s().,&/'’+:-]/u.test(name) &&
  (name.match(/[\p{L}\p{N}]+/gu) ?? []).every(
    (word) =>
      (/^\p{L}+$/u.test(word) && (word.length < 4 || /[aeiouyáéíóúü]/i.test(word))) ||
      /^(?:\p{L}{0,3}\d+|\d+\p{L})$/u.test(word),
  );

/**
 * The ingredients one view shows, or none. A supplement's row that no list knows is called by its printed words; one
 * with no name stands for those that can't be. A row's name stands before its amount, beside it or right above it.
 */
export function panelParts(lines: readonly ScanLine[], names: Names): TurnPart[] {
  const table = tableIn(lines);
  if (!table) return [];
  const { kind, start, column, rows } = table;
  const drug = kind === "drug";

  // On the start's own row, or the one or two right under it.
  const each = drug
    ? [start, ...column.filter((line) => middle(line) - middle(start) < 3 * start.box.height)]
        .map((line) => IN_EACH.exec(line.text))
        .find(Boolean)
    : null;

  const parts = new Map<string, TurnPart>();
  const untolds = new Map<string, string>();
  /** The words each name was read from. */
  const taken = new Map<string, string>();
  const strangers: TurnPart[] = [];
  for (const row of rows) {
    const amount = amountIn(row.text);
    if (!amount) {
      const untold = drug && UNTOLD.exec(row.text)?.[1];
      const name = untold ? ingredientIn(untold, names, false) : null;
      if (name) untolds.set(name, row.text);
      continue;
    }
    const name = ingredientIn(row.text.slice(0, amount.at), names, !drug);
    const own = /\p{L}{3}/u.test(row.text.slice(0, amount.at));
    const near = own ? null : nameNear(row, rows);
    const found = name ?? (near && ingredientIn(near.line.text, names, !drug));
    // An amount of something no list knows: the panel holds more than is named.
    if (!found && !drug) {
      const printed = printedName(near ? near.line.text : row.text.slice(0, amount.at));
      if (printed && !near?.line.text.match(PANELS.supplement.skips))
        strangers.push({
          name: printed,
          amount:
            amount.text === null ? "" : amount.text + perVolume(PER_VOLUME.exec(row.text.slice(amount.end))),
          kind,
          unlisted: true,
          row: near ? `${near.line.text}${near.beside ? " " : "\n"}${row.text}` : row.text,
        });
      else parts.set("", { name: "", amount: "", kind });
    }
    const words = wordsOf(row.text.slice(0, amount.at)).join(" ").toLowerCase();
    // Another row by a name already taken is another ingredient, whichever it is.
    if (name && !drug && (taken.get(name) ?? words) !== words) parts.set("", { name: "", amount: "", kind });
    if (found && !taken.has(found)) taken.set(found, words);
    if (found && !parts.has(found)) {
      const volume = perVolume(PER_VOLUME.exec(row.text.slice(amount.end)) ?? each);
      parts.set(found, {
        name: found,
        // One that can't be told still says the ingredient is there.
        amount: amount.text === null ? "" : amount.text + volume,
        kind,
        // A name beside its amount is one row in two pieces; one above it is a row of its own.
        row: name || !near ? row.text : `${near.line.text}${near.beside ? " " : "\n"}${row.text}`,
      });
    }
  }
  for (const [name, row] of untolds)
    if (!parts.has(name)) parts.set(name, { name, amount: "", kind, untold: true, row });
  // Its heading read, or a listed one beside it: else it may be any table of amounts, a food's among them.
  const isSupplement =
    lines.some(({ text }) => /supplement\s+facts/i.test(text)) || [...parts.keys()].some(Boolean);
  const isFood = lines.some(({ text }) => /nutrition\s+facts/i.test(text));
  if (strangers.length && (!isSupplement || isFood)) parts.set("", { name: "", amount: "", kind });
  else for (const one of strangers) if (!parts.has(one.name)) parts.set(one.name, one);
  return [...parts.values()];
}

/** Views that must name an ingredient, and that must give it one amount. */
export const NAMED_IN = 2;
export const AMOUNT_IN = 2;
/** The most a medicine's name, strength and serving hold: typed as the schema's, so a change there fails here. */
const NAME_MAX: (typeof MEDICATION_LIMITS)["name"] = 200;
const STRENGTH_MAX: (typeof MEDICATION_LIMITS)["strength"] = 60;
const PER_MAX: (typeof INGREDIENT_LIMITS)["per"] = 40;
/** The most lines a medicine keeps. */
export const LINES_MAX: (typeof INGREDIENT_LIMITS)["lines"] = 40;

/** An ingredient as a turn counted it. */
export type CountedPart = {
  kind: TurnPart["kind"];
  looks: number;
  /** Those of them that read the ingredient and nothing of its amount: they say nothing against one that was read. */
  untold?: number;
  amounts: Readonly<Record<string, number>>;
  /** The printed row each of those amounts was last read from; "" for one that says none. */
  rows?: Readonly<Record<string, string>>;
  /** The names that say all of this one and more, read in one look with it: rows of their own. */
  beside?: readonly string[];
  /** The names spelled much as this one, read in one look with it, where no list has one of the two: other rows. */
  apart?: readonly string[];
  /** No list has it: the name is its printed words. `other`: the looks of the spelling read next most often. */
  unlisted?: true;
  other?: number;
};

/** Whether a line says all of a name, word for word: "Ironwood" says no iron. */
export const says = (line: string, name: string) => {
  const [all, one] = [line, name].map(
    (text) => ` ${(text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ")} `,
  );
  return all!.includes(one!);
};

/** Whether a name says all of another and more after it: its salt. */
export const longer = (name: string, than: string) => name.toLowerCase().startsWith(`${than.toLowerCase()} `);

/** Whether the rest of a longer name is only what the supplement is bound to: still that supplement. */
const isSalt = (name: string, than: string) =>
  name
    .slice(than.length + 1)
    .split(" ")
    .every(isBond);

/** The amount enough looks agree on, none of it a misreading; else null. */
function amountOf({ amounts, looks, untold = 0 }: CountedPart): string | null {
  // Looks that missed what the amount is in still saw the amount.
  const whole = Object.keys(amounts).filter(
    (amount) => amount.includes("/") && amounts[amount]! >= AMOUNT_IN,
  );
  const [most] = Object.entries(amounts)
    .map(([amount, many]): [string, number] => [
      amount,
      many + (whole.includes(amount) ? (amounts[amount.split("/")[0]!] ?? 0) : 0),
    ])
    .sort(([, a], [, b]) => b - a);
  return most && most[1] >= AMOUNT_IN && most[1] * 2 > looks - untold && /[1-9]/.test(most[0])
    ? most[0]
    : null;
}

/** An amount read for an ingredient, and in how many looks: none said for a photo, which has only the one. */
export type AmountRead = {
  amount: string;
  looks?: number;
  /** Which read it, where a photo was taken of what a live scan had read (`joinScans`). */
  by?: "photo" | "scan";
};
/** How one of a panel's lines was read, beside the line itself (`ScannedMedication.lineReads`). */
export type LineRead = {
  /** Every amount read for it, the most often read first. None: its row says no amount, or none that can be told. */
  amounts: readonly AmountRead[];
  /** Its printed row, as the words were read: of the amount most often read, else of the row that says none. */
  row?: string;
  /**
   * Its amount is to be asked: no one amount has enough looks, or another was read more than half as often. Of one no
   * list has, so is a name that may be misread.
   */
  doubt?: true;
  /** No list has it: the line's name is its printed words. */
  unlisted?: true;
};

/** What was read of one ingredient's amount, by the same counts as `amountOf`, which alone says what is filled in. */
function readOf(name: string, part: CountedPart): LineRead {
  const seen = Object.entries(part.amounts).filter(([amount]) => /[1-9]/.test(amount));
  const whole = seen.filter(([amount, looks]) => amount.includes("/") && looks >= AMOUNT_IN);
  // "160 mg" is a look that missed the rest of "160 mg/5 mL": it counts there, and is no other amount.
  const isBare = (amount: string) => whole.some(([one]) => one.split("/")[0] === amount);
  const amounts = seen
    .filter(([amount]) => !isBare(amount))
    .map(([amount, looks]) => ({
      amount,
      looks: looks + (whole.some(([one]) => one === amount) ? (part.amounts[amount.split("/")[0]!] ?? 0) : 0),
    }))
    .sort((a, b) => b.looks - a.looks);
  const [most, next] = amounts;
  const unclear =
    !!part.unlisted && (!isClear(name) || (part.other ?? 0) * 2 > part.looks - (part.other ?? 0));
  const doubt = unclear || (!!most && (amountOf(part) === null || (!!next && next.looks * 2 > most.looks)));
  const row = part.rows?.[most?.amount ?? ""];
  return {
    amounts,
    ...(row && { row }),
    ...(doubt && { doubt }),
    ...(part.unlisted && { unlisted: true as const }),
  };
}

/**
 * Whether a supplement's name and a longer one that starts with it are two rows ("Grape", "Grape seed"): one look
 * read both, or each has its own amount. Never a salt's, nor a drug's.
 */
function isApart(counted: Readonly<Record<string, CountedPart>>, long: string, short: string) {
  const [a, b] = [counted[long]!, counted[short]!];
  if (b.kind === "drug" || isSalt(long, short)) return false;
  const [much, other] = [amountOf(a), amountOf(b)];
  return b.beside?.includes(long) || (much !== null && other !== null && much !== other);
}

/** Two printed names so far apart, as a share of the shorter one's letters, are one name read twice. */
const MISREAD = 0.25;
const wordsIn = (name: string): readonly string[] => name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Two words, or names whose words ran together, a few letters apart; `short`: a short word may have one misread. */
const isNear = (a: string, b: string, short = false) => {
  const least = Math.min(a.length, b.length);
  const slips = Math.max(Number(short && least > 1), Math.floor(MISREAD * least));
  return a === b || (slips > 0 && lettersApart(a, b, slips) <= slips);
};
/**
 * Whether two printed names are one row's, a few letters of it misread. Word by word: "Red fruit blend" and "Green
 * fruit blend" are two, and so are two whose numbers differ ("Omega-3", "Omega-5"). A short word is misread only
 * beside a longer one that fits: "EPA" is no "DPA".
 */
export const isMisread = (a: string, b: string) => {
  const [x, y] = [wordsIn(a), wordsIn(b)];
  const [one, other] = [x, y].map((words) => words.join("").replace(/\D/g, ""));
  if (one && other && one !== other) return false;
  if (x.length !== y.length) return isNear(x.join(""), y.join(""));
  const fits = x.some((word, i) => word.length > 3 && isNear(word, y[i]!));
  return x.every((word, i) => isNear(word, y[i]!, fits));
};

/** Whether only short words tell two such names apart: "Fish oil EPA" and "Fish oil DPA" may be two ingredients. */
const isShortWordApart = (a: string, b: string) => {
  const [x, y] = [wordsIn(a), wordsIn(b)];
  return (
    x.length === y.length && x.every((word, i) => word === y[i] || Math.min(word.length, y[i]!.length) <= 3)
  );
};

/**
 * The ingredients with each row no list knows counted once: spellings a few letters apart are one, by the one most
 * looks gave, and one so near a listed name is that one misread. Two whose amounts are both sure and differ are two,
 * and so are two that one look read, and two no list knows that only a short word tells apart, each in enough looks:
 * each is a row of its own.
 */
function spelledOnce(counted: Readonly<Record<string, CountedPart>>): Readonly<Record<string, CountedPart>> {
  const all = Object.entries(counted);
  if (!all.some(([, one]) => one.unlisted)) return counted;
  const kept = new Map(all.filter(([, one]) => !one.unlisted));
  const listed = [...kept].filter(([name]) => name);
  const isSame = ([known, its]: [string, CountedPart], name: string, one: CountedPart) => {
    const [much, other] = [amountOf(its), amountOf(one)];
    return (
      isMisread(known, name) &&
      !one.apart?.includes(known) &&
      !its.apart?.includes(name) &&
      !(its.unlisted && Math.min(its.looks, one.looks) >= NAMED_IN && isShortWordApart(known, name)) &&
      (much === null || other === null || much === other)
    );
  };
  for (const [name, one] of all
    .filter(([, { unlisted }]) => unlisted)
    .sort(([, a], [, b]) => b.looks - a.looks)) {
    if (listed.some((known) => isSame(known, name, one))) continue;
    const [lead, was] = [...kept].find((known) => known[1].unlisted && isSame(known, name, one)) ?? [];
    if (!lead || !was) {
      kept.set(name, one);
      continue;
    }
    const amounts = { ...was.amounts };
    for (const [amount, looks] of Object.entries(one.amounts))
      amounts[amount] = (amounts[amount] ?? 0) + looks;
    kept.set(lead, {
      ...was,
      looks: was.looks + one.looks,
      amounts,
      rows: { ...one.rows, ...was.rows },
      other: (was.other ?? 0) + one.looks,
    });
  }
  return Object.fromEntries(kept);
}

/** The ingredients enough looks named, in the order of the alphabet, each with the amount enough of them agree on. */
function namedParts(all: Readonly<Record<string, CountedPart>>) {
  const counted = spelledOnce(all);
  const seen = Object.entries(counted).filter(([name, one]) => name && one.looks >= NAMED_IN);
  const drug = seen.filter(([, one]) => one.kind === "drug");
  const named = drug.length ? drug : seen;
  /** `long` is the other name's own row, said in full. */
  const fuller = (long: string, short: string) => longer(long, short) && !isApart(counted, long, short);
  const ownWord = (long: string, short: string) =>
    counted[short]!.kind === "supplement" && !isSalt(long, short);
  // Read shorter in far fewer looks, a name lost its salt there: it is the longer one. So it is wherever the rest
  // is no salt: "Ginkgo" is a look's part of "Ginkgo biloba".
  const whole = named.filter(
    ([name, one]) =>
      !named.some(
        ([other, { looks }]) => fuller(other, name) && (looks >= 2 * one.looks || ownWord(other, name)),
      ),
  );
  // "Magnesium oxide" under "Magnesium" says what it is made from.
  const parts = whole
    .filter(([name]) => !whole.some(([other]) => fuller(name, other)))
    .sort(([a], [b]) => a.localeCompare(b, "en"))
    .map(([name, one]) => ({
      name,
      looks: one.looks,
      told: one.looks - (one.untold ?? 0) >= NAMED_IN,
      amount: amountOf(one),
    }));
  return { parts, counted, drug: drug.length > 0 };
}

/** Whether one look only named an ingredient so far, no other form of one read already: its panel may say more. */
export const hasNew = (counted: Readonly<Record<string, CountedPart>>) => {
  // A row no list knows may be spelled anew in any look: it is waited for no longer.
  const names = Object.keys(counted).filter((name) => name && !counted[name]!.unlisted);
  return names.some(
    (name) =>
      counted[name]!.looks < NAMED_IN &&
      !names.some(
        (other) =>
          (longer(name, other) && !isApart(counted, name, other)) ||
          (longer(other, name) && !isApart(counted, other, name)),
      ),
  );
};

/** How each of a panel's lines was read, by the line's name as `panelIngredients` writes it. */
export function lineReads(all: Readonly<Record<string, CountedPart>>): Readonly<Record<string, LineRead>> {
  const { parts, counted, drug } = namedParts(all);
  return Object.fromEntries(
    parts.map(({ name }) => [drug ? ingredientName(name) : name, readOf(name, counted[name]!)]),
  );
}

/**
 * One medicine's name and strength of all the ingredients: "Aspirin-caffeine", "500 mg-65 mg", in the order of the
 * alphabet, as the list of medicines writes a combination. A strength is each one's or none: half of it would be
 * another. A supplement's are asked about, for its table is long and its rows are easily taken for each other's.
 * `told`: the panel has the say of how much, for some row was read as having an amount, or it has several rows: one
 * strength read elsewhere is not all of theirs. Null: no panel.
 */
export function joinedParts(counted: Readonly<Record<string, CountedPart>>): {
  name: string;
  strength: string | null;
  told: boolean;
  looks: number;
  kind: TurnPart["kind"];
  doubt: { name: boolean; strength: boolean };
} | null {
  const { parts, drug } = namedParts(counted);
  if (!parts.length) return null;
  const more = (counted[""]?.looks ?? 0) >= NAMED_IN;
  const names: string[] = [];
  for (const { name } of parts) {
    // As a combination is written: only its first ingredient starts with a capital.
    const next = drug && names.length ? smallName(name) : name;
    if ([...names, next].join(", ").length <= NAME_MAX) names.push(next);
  }
  const amounts = parts.map(({ amount }) => amount);
  const strength = amounts.every((one) => one !== null) ? amounts.join("-") : null;
  return {
    name: names.join(drug ? "-" : ", "),
    strength: strength && strength.length <= STRENGTH_MAX ? strength : null,
    told: parts.length > 1 || parts.some(({ told }) => told),
    looks: Math.min(...parts.map(({ looks }) => looks)),
    kind: drug ? "drug" : "supplement",
    doubt: {
      name: !drug && parts.length === 1 && more,
      strength: !drug && (parts.length > 1 || more),
    },
  };
}

/** "2 capsules", "1 Tablespoon (15 mL)", "15 mL", "1 fl oz", "1 1/2 tsp", "½ tsp". */
const PART = "[¼-¾⅐-⅞]";
const SERVING = new RegExp(
  String.raw`^(?:\d[\d.,/\s]*${PART}?|${PART}|one|two|three|four)(?:(?:\b|\s).*\p{L}{3}|\s*(?:${UNITS}|(?:fl\.?\s*)?oz|tsp)(?![\p{L}\p{N}]))`,
  "iu",
);

/** How much a supplement's amounts are for, as printed: "2 capsules" of "Serving Size: 2 capsules". */
export function servingIn(lines: readonly ScanLine[]): string | null {
  for (const line of lines) {
    const after = /serving\s+size\b(.*)/i.exec(line.text)?.[1];
    if (after === undefined) continue;
    const { box } = line;
    const beside = lines
      .filter((one) => box && one.box && one.box.x > box.x && one !== line)
      .filter(
        (one) => Math.abs(one.box!.y + one.box!.height / 2 - box!.y - box!.height / 2) < 0.6 * box!.height,
      )
      .sort((a, b) => a.box!.x - b.box!.x)[0]?.text;
    const row = /[\p{L}\p{N}]/u.test(after) ? `size${after}` : (beside ?? "");
    const [, before, printed] = /^((?:size)?[^\p{L}\p{N}]*)(.*)$/u.exec(row)!;
    const digits = /^\d+/.exec(printed!)?.[0];
    const number = digits && wholeNumber(before!, digits);
    if (number === null) continue;
    const said = ((number ?? "") + printed!.slice(digits?.length ?? 0))
      .replace(/(?:servings?|amounts?)\s+per.*/i, "")
      .replace(/[^\p{L}\p{N})]+$/u, "")
      .replace(/\s+/g, " ");
    // A count of something: a row cut before it says neither.
    if (SERVING.test(said) && said.length <= PER_MAX) return said;
  }
  return null;
}

/**
 * The same ingredients, a line each as a medicine keeps them: all of them, however long the name is. `servings`: in
 * how many looks each was read. One ingredient alone is the medicine itself, its strength no line's, unless its
 * amount is said to be for a serving. `named`: the medicine has a name of its own (`frontName`), so one alone is told
 * too, unless that name says it. Null: none to keep.
 */
export function panelIngredients(
  counted: Readonly<Record<string, CountedPart>>,
  servings: Readonly<Record<string, number>>,
  named?: string,
): MedicationIngredients | null {
  const { parts, drug } = namedParts(counted);
  const [serving] = drug ? [] : Object.entries(servings).sort(([, a], [, b]) => b - a);
  const per = serving && serving[1] >= AMOUNT_IN ? serving[0] : undefined;
  const [first] = parts;
  if (!first) return null;
  const told = named !== undefined && !says(named, first.name);
  if (parts.length === 1 && !told && !(per && first.amount)) return null;
  return {
    ...(per && { per }),
    lines: parts.slice(0, LINES_MAX).map(({ name, amount }) => ({
      // As the lists write it, a medicine too: "Copper" and "Manganese" stand in one table.
      name: drug ? ingredientName(name) : name,
      ...(amount && { strength: amount }),
    })),
  };
}
