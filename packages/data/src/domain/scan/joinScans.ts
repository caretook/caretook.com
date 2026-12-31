import type { AmountRead, LineRead } from "./factsPanel";
import type { ScannedMedication } from "./medicationTarget";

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

/**
 * A box's photo over what the live scan had read of it: the photo's rows and amounts, and the name, type and serving
 * the scan had, which saw it from every side. An amount the two read differently is in doubt, and so is a line only
 * the scan had. Where either saw no panel there is nothing to join: the one that did stands, else the photo.
 */
export function joinScans(live: ScannedMedication, photo: ScannedMedication): ScannedMedication {
  const [had, seen] = [linesOf(live), linesOf(photo)];
  if (!seen.length) return had.length ? live : photo;
  const before = new Map(had.map((line) => [key(line.name), { line, read: readIn(live, line) }]));
  const shown = new Set(seen.map((line) => key(line.name)));
  const joined = [
    ...seen.map((line) => joinLine(line, readIn(photo, line), before.get(key(line.name)))),
    ...had
      .filter((line) => !shown.has(key(line.name)))
      .map((line) => {
        const { amounts } = readIn(live, line);
        // Its row isn't in the photo: there is none to show.
        return { line, read: reading(undefined, amounts.map(as("scan")), amounts.length > 0) };
      }),
  ];
  const per = live.ingredients?.per ?? photo.ingredients?.per;
  const named = live.name !== "" && !isJoined(live.name, had);
  const doubt = [
    ...(live.doubt?.includes("name") ? (["name"] as const) : []),
    ...(photo.doubt ?? []).filter((one) => one !== "name"),
  ];
  return {
    ...photo,
    ...(named && {
      name: live.name,
      nameRead: live.nameRead,
      doubt,
      from: { ...photo.from, name: live.from?.name ?? [] },
      others: { ...photo.others, name: live.others?.name ?? [] },
      othersFrom: { ...photo.othersFrom, name: live.othersFrom?.name ?? {} },
    }),
    ...(live.type && { type: live.type, ...(live.typeSaid && { typeSaid: live.typeSaid }) }),
    // Of one ingredient the strength is its amount.
    strength: joined.length === 1 ? (joined[0]!.line.strength ?? null) : photo.strength,
    form: photo.form ?? live.form,
    quantity: photo.quantity ?? live.quantity,
    ingredients: { ...(per && { per }), lines: joined.map(({ line }) => line) },
    lineReads: Object.fromEntries(joined.map(({ line, read }) => [line.name, read])),
  };
}
