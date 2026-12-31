import type { AmountRead, LineRead } from "./factsPanel";
import type { ScannedField, ScannedMedication } from "./medicationTarget";

import { longer } from "./factsPanel";

// A facts panel too big for the live scan is photographed: the photo and what the scan had read by then are two
// readings of one box, joined here line by line. They are never counted together: one photo would weigh as a look
// or as many, and either would be wrong.

type Line = { name: string; strength?: string };

const key = (text: string) => text.toLowerCase().replace(/[\s,]+/g, "");
/** Whether two amounts say the same, one of them perhaps without what it is in ("160 mg", "160 mg/5 mL"). */
const isSame = (one: string, other: string) => {
  const [a, b] = [key(one), key(other)];
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
};

/** Whether a name is only its ingredients', joined: the box's own wasn't read. */
const isJoined = (name: string, lines: readonly Line[]) => {
  const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const all = lines.flatMap((line) => words(line.name));
  return words(name).every((word) => all.includes(word));
};

const linesOf = ({ ingredients }: ScannedMedication) =>
  (ingredients?.lines ?? []).flatMap(({ name, strength }): Line[] =>
    name ? [{ name, ...(strength && { strength }) }] : [],
  );
const readIn = ({ lineReads = {} }: ScannedMedication, { name, strength }: Line): LineRead =>
  lineReads[name] ?? { amounts: strength ? [{ amount: strength }] : [] };
const as =
  (by: AmountRead["by"]) =>
  ({ amount }: AmountRead): AmountRead => ({ amount, by });
const reading = (row: string | undefined, amounts: readonly AmountRead[], doubt: boolean): LineRead => ({
  amounts,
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
    const amounts = [as("photo")(seen), ...(rival ? [as("scan")({ amount: said })] : [])];
    return { line, read: reading(photo.row, amounts, rival) };
  }
  // The photo shows no amount there: what the scan was sure of fills it, anything less is asked.
  const sure = had?.read.doubt ? undefined : had?.line.strength;
  return {
    line: { name: line.name, ...(sure && { strength: sure }) },
    read: reading(photo.row, (had?.read.amounts ?? []).map(as("scan")), !sure && !!most),
  };
}

/** The scan's line each of the photo's is: of the same name, else the only one whose name is the other's cut short. */
function pairs(had: readonly Line[], seen: readonly Line[]): ReadonlyMap<Line, Line> {
  const found = new Map<Line, Line>();
  for (const line of seen) {
    const same = had.find((one) => key(one.name) === key(line.name));
    if (same) found.set(line, same);
  }
  const taken = new Set(found.values());
  const rest = seen.filter((line) => !found.has(line));
  const isCut = (one: Line, other: Line) => longer(one.name, other.name) || longer(other.name, one.name);
  for (const one of had) {
    if (taken.has(one)) continue;
    const [line, ...more] = rest.filter((other) => isCut(one, other));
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

/**
 * A box's photo with what the live scan had read of it. The scan saw it from every side, so what it read stands, and
 * the photo fills what it lacks; but of the panel the photo's rows and amounts stand. An amount the two read
 * differently is in doubt, and so is a line only the scan had. Of anything but a box the photo was taken of, it is
 * the photo's that stands.
 */
export function joinScans(live: ScannedMedication, photo: ScannedMedication): ScannedMedication {
  const [had, seen] = [linesOf(live), linesOf(photo)];
  const named = live.name !== "" && !isJoined(live.name, had);
  if (!seen.length)
    return had.length ? filledBy(live, photo, named || !photo.name) : filledBy(photo, live, !!photo.name);
  const before = pairs(had, seen);
  const shown = new Set(before.values());
  const joined = [
    ...seen.map((line) => {
      const was = before.get(line);
      const { line: said, read } = joinLine(
        line,
        readIn(photo, line),
        was && { line: was, read: readIn(live, was) },
      );
      // The longer name is the whole one, as in a turn.
      return { line: was && longer(was.name, line.name) ? { ...said, name: was.name } : said, read };
    }),
    ...had
      .filter((line) => !shown.has(line))
      .map((line) => {
        const { amounts } = readIn(live, line);
        // Its row isn't in the photo: there is none to show.
        return { line, read: reading(undefined, amounts.map(as("scan")), amounts.length > 0) };
      }),
  ];
  const per = live.ingredients?.per ?? photo.ingredients?.per;
  const whole = filledBy(live, photo, named || !photo.name);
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
