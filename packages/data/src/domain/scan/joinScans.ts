import type { AmountRead, LineRead } from "./factsPanel";
import type { ScannedField, ScannedMedication } from "./medicationTarget";

import { compareStrengths } from "../medications/compareStrengths";
import { strengthKey } from "../medications/strengthKey";
import { isMisread, LINES_MAX, longer } from "./factsPanel";

// A facts panel too big for the live scan is photographed: the photo and what the scan had read by then are two
// readings of one box, joined here line by line. They are never counted together: one photo would weigh as a look
// or as many, and either would be wrong.

type Line = { name: string; strength?: string };

const key = (text: string) => text.toLowerCase().replace(/[\s,]+/g, "");
/**
 * Whether two amounts say the same, in any unit ("1 g", "1000 mg"), one of them perhaps without what it is in
 * ("160 mg", "160 mg/5 mL").
 */
const isSame = (one: string, other: string) => {
  const [a, b] = [strengthKey(one), strengthKey(other)];
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`) || compareStrengths(one, other) === "same";
};

/** Whether a name is its ingredients', all of them joined: the box's own wasn't read. "Zinc" may be a front's. */
const isJoined = (name: string, lines: readonly Line[]) => {
  const words = (text: string): readonly string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const all = lines.flatMap((line) => words(line.name));
  const said = words(name);
  return said.every((word) => all.includes(word)) && all.every((word) => said.includes(word));
};

const linesOf = ({ ingredients }: ScannedMedication) =>
  (ingredients?.lines ?? []).flatMap(({ name, strength }): Line[] =>
    name ? [{ name, ...(strength && { strength }) }] : [],
  );
/** Whether one name is the other, or that cut short. */
const isCut = (one: Line, other: Line) => longer(one.name, other.name) || longer(other.name, one.name);
/**
 * A panel's one ingredient is told as the medicine itself where no name was read off its front (`panelIngredients`):
 * it is a line where the other reading has that ingredient (`among`), or where a photo shows its panel (`shown`),
 * whatever the other named it.
 */
const loneOf = ({ name, strength }: ScannedMedication, among: readonly Line[], shown = false): Line[] => {
  const line = { name, ...(strength && { strength }) };
  const isLine = shown || among.some((one) => key(one.name) === key(name) || isCut(one, line));
  return name && isLine ? [line] : [];
};
const hasName = ({ name, nameRead }: ScannedMedication) => name !== "" || !!nameRead;
const readIn = ({ lineReads = {} }: ScannedMedication, { name, strength }: Line): LineRead =>
  lineReads[name] ?? { amounts: strength ? [{ amount: strength }] : [] };
const as =
  (by: AmountRead["by"]) =>
  ({ amount }: AmountRead): AmountRead => ({ amount, by });
const reading = (
  row: string | undefined,
  amounts: readonly AmountRead[],
  doubt: boolean,
  unlisted?: true,
): LineRead => ({
  amounts,
  ...(unlisted && { unlisted }),
  ...(row && { row }),
  ...(doubt && { doubt }),
});

/** A line the photo shows: its amount stands, and one the scan read otherwise is its rival. */
function joinLine(line: Line, photo: LineRead, had: { line: Line; read: LineRead } | undefined) {
  const [seen] = photo.amounts;
  const [most] = had?.read.amounts ?? [];
  if (seen) {
    // One misread look says nothing against a photo; what the scan had settled on, or read more than once, does.
    const said = had?.line.strength ?? (most && (most.looks ?? 0) > 1 ? most.amount : undefined);
    const rival = said !== undefined && !isSame(said, seen.amount);
    // A name no list has, misread in the photo, stays asked about where the scan never read it.
    const isUnclear = !!photo.unlisted && !!photo.doubt && !had;
    const amounts = [as("photo")(seen), ...(rival ? [as("scan")({ amount: said })] : [])];
    return { line, read: reading(photo.row, amounts, rival || isUnclear, photo.unlisted) };
  }
  // The photo shows no amount there: what the scan was sure of fills it, anything less is asked.
  const sure = had?.read.doubt ? undefined : had?.line.strength;
  return {
    line: { name: line.name, ...(sure && { strength: sure }) },
    read: reading(photo.row, (had?.read.amounts ?? []).map(as("scan")), !sure && !!most),
  };
}

/**
 * The line of the reading before (`had`) that each line of the next one (`seen`) is: of the same name, else the only
 * one whose name is the other's cut short, or, where no list has it (`isUnlisted`), the other's misread.
 */
export function pairedLines(
  had: readonly Line[],
  seen: readonly Line[],
  isUnlisted: (line: Line) => boolean,
): ReadonlyMap<Line, Line> {
  const found = new Map<Line, Line>();
  for (const line of seen) {
    const same = had.find((one) => key(one.name) === key(line.name));
    if (same) found.set(line, same);
  }
  const taken = new Set(found.values());
  const rest = seen.filter((line) => !found.has(line));
  for (const one of had) {
    if (taken.has(one)) continue;
    const [line, ...more] = rest.filter(
      (other) =>
        isCut(one, other) || ((isUnlisted(one) || isUnlisted(other)) && isMisread(one.name, other.name)),
    );
    if (line && !more.length && !found.has(line)) found.set(line, one);
  }
  return found;
}

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";
/** What each value brings with it. */
const WITH = {
  name: ["nameRead"],
  directions: ["schedule", "scheduleNear"],
  type: ["typeSaid"],
} as const satisfies Partial<Record<ScannedField, readonly (keyof ScannedMedication)[]>>;
const FILLS = [
  "name",
  "type",
  "strength",
  "form",
  "directions",
  "quantity",
  "refillsLeft",
  "rxNumber",
  "lastFilledOn",
  "prescriberName",
  "pharmacyName",
] as const;

/** One reading, each value it has none of filled by the other's, with what that one said of it: its rows, its doubt. */
function filledBy(base: ScannedMedication, other: ScannedMedication, named: boolean): ScannedMedication {
  const lacks = (field: (typeof FILLS)[number]) =>
    field === "name" ? !named : isEmpty(base[field]) && !isEmpty(other[field]);
  const taken = FILLS.filter(lacks);
  const isTaken = (field: string) => (taken as readonly string[]).includes(field);
  const said = <Value>(
    ours: Partial<Record<ScannedField, Value>> = {},
    theirs: Partial<Record<ScannedField, Value>> = {},
  ) =>
    Object.fromEntries([
      ...Object.entries(ours).filter(([field]) => !isTaken(field)),
      ...Object.entries(theirs).filter(([field]) => isTaken(field)),
    ]) as Partial<Record<ScannedField, Value>>;
  const values = taken.flatMap((field) =>
    [field, ...(field in WITH ? WITH[field as keyof typeof WITH] : [])].map((one) => [one, other[one]]),
  );
  return {
    ...base,
    ...(Object.fromEntries(values) as Partial<ScannedMedication>),
    doubt: [
      ...(base.doubt ?? []).filter((field) => !isTaken(field)),
      ...(other.doubt ?? []).filter((field) => isTaken(field)),
    ],
    from: said(base.from, other.from),
    others: said(base.others, other.others),
    othersFrom: said(base.othersFrom, other.othersFrom),
  };
}

/** A reading with another look's strength as one more answer, and its own in doubt, where the two differ. */
const withOther = (one: ScannedMedication, strength: string | null): ScannedMedication =>
  !strength || !one.strength || isSame(one.strength, strength)
    ? one
    : {
        ...one,
        doubt: [...new Set([...(one.doubt ?? []), "strength" as const])],
        others: { ...one.others, strength: [...new Set([strength, ...(one.others?.strength ?? [])])] },
      };

/**
 * A box's photo with what the live scan had read of it. The scan saw it from every side, so what it read stands, and
 * the photo fills what it lacks; but of the panel the photo's rows and amounts stand. An amount the two read
 * differently is in doubt, and so is a line only the scan had. Of anything but a box the photo was taken of, it is
 * the photo's that stands.
 */
export function joinScans(live: ScannedMedication, photo: ScannedMedication): ScannedMedication {
  const [lines, others] = [linesOf(live), linesOf(photo)];
  const had = lines.length || !others.length ? lines : loneOf(live, others);
  const seen = others.length || !lines.length ? others : loneOf(photo, lines, !!photo.panel);
  const named = (live.name !== "" && !isJoined(live.name, had)) || !hasName(photo);
  if (!seen.length)
    return had.length
      ? filledBy(live, photo, named)
      : withOther(filledBy(photo, live, hasName(photo) || !hasName(live)), live.strength);
  const isUnlisted = ({ name }: Line) =>
    !!live.lineReads?.[name]?.unlisted || !!photo.lineReads?.[name]?.unlisted;
  const before = pairedLines(had, seen, isUnlisted);
  const shown = new Set(before.values());
  const joined = [
    ...seen.map((line) => {
      const was = before.get(line);
      const { line: said, read } = joinLine(
        line,
        readIn(photo, line),
        was && { line: was, read: readIn(live, was) },
      );
      // The photo's only ingredient, which the scan never saw: which of the two names is right is asked with it.
      const alone = !was && !others.length && read.amounts.length > 0;
      // The longer name is the whole one, as in a turn.
      return {
        line: was && longer(was.name, line.name) ? { ...said, name: was.name } : said,
        read: alone ? { ...read, doubt: true as const } : read,
      };
    }),
    ...had
      .filter((line) => !shown.has(line))
      .map((line) => {
        const read = readIn(live, line);
        const { amounts } = read;
        // Its row isn't in the photo: there is none to show.
        return { line, read: reading(undefined, amounts.map(as("scan")), amounts.length > 0, read.unlisted) };
      }),
  ].slice(0, LINES_MAX);
  const per = live.ingredients?.per ?? photo.ingredients?.per;
  const whole = filledBy(live, photo, named);
  const panel = photo.panel ?? live.panel;
  return {
    ...whole,
    ...(panel && { panel }),
    // Of one ingredient the strength is its amount, asked about by what was read of its line alone.
    strength: joined.length === 1 ? (joined[0]!.line.strength ?? null) : whole.strength,
    doubt: (whole.doubt ?? []).filter((field) => field !== "strength"),
    ingredients: { ...(per && { per }), lines: joined.map(({ line }) => line) },
    lineReads: Object.fromEntries(joined.map(({ line, read }) => [line.name, read])),
  };
}
