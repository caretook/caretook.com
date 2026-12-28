// How often a medicine was given, and how, as a paper prints it ("q24h", "by mouth", "cada 8 horas"), told apart so
// the check can say it in the reader's own language. Said only: neither is saved, and words it doesn't know stay as
// printed. Pure.

export type GivenOften =
  | { say: "once" | "daily" | "nightly" | "asNeeded" }
  | { say: "hours" | "minutes" | "days" | "timesADay"; count: number }
  | { say: "hoursRange"; from: number; to: number };

/** `asNeeded`: said beside how often ("every 6 hours as needed"). */
export type GivenEvery = GivenOften & { withAsNeeded?: true };

export type GivenRoute =
  "vein" | "mouth" | "skinUnder" | "muscle" | "skinOn" | "inhaled" | "rectal" | "tongueUnder";

/** The words alone: no case, accents, full stops or doubled spaces. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[.,;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const AS_NEEDED =
  /^(?:(?:only )?(?:as needed|if needed|when needed)|prn|segun (?:sea )?necesario|si es necesario)$/;
const AS_NEEDED_AFTER = / (?:as needed|if needed|when needed|prn|segun (?:sea )?necesario|si es necesario)$/;
const EVERY_SO_MANY =
  /^(?:every|cada|q) ?(\d{1,3})(?: ?(?:to|a|-) ?(\d{1,3}))? ?(h|hrs?|hours?|horas?|m|mins?|minutes?|minutos?|d|days?|dias?)$/;
const TIMES_A_DAY: Readonly<Record<string, number>> = {
  twice: 2,
  two: 2,
  dos: 2,
  three: 3,
  tres: 3,
  four: 4,
  cuatro: 4,
};
const SHORT: Readonly<Record<string, GivenOften>> = {
  once: { say: "once" },
  "one time": { say: "once" },
  "una vez": { say: "once" },
  "una sola vez": { say: "once" },
  daily: { say: "daily" },
  "every day": { say: "daily" },
  "once a day": { say: "daily" },
  "once per day": { say: "daily" },
  "once daily": { say: "daily" },
  "una vez al dia": { say: "daily" },
  "cada dia": { say: "daily" },
  "todos los dias": { say: "daily" },
  diario: { say: "daily" },
  diaria: { say: "daily" },
  "a diario": { say: "daily" },
  bid: { say: "timesADay", count: 2 },
  "twice daily": { say: "timesADay", count: 2 },
  tid: { say: "timesADay", count: 3 },
  qid: { say: "timesADay", count: 4 },
  nightly: { say: "nightly" },
  "every night": { say: "nightly" },
  "cada noche": { say: "nightly" },
};

const often = (text: string): GivenOften | null => {
  if (Object.hasOwn(SHORT, text)) return SHORT[text]!;
  if (AS_NEEDED.test(text)) return { say: "asNeeded" };
  const [, from, to, unit] = EVERY_SO_MANY.exec(text) ?? [];
  if (from && unit) {
    const say = unit.startsWith("h") ? "hours" : unit.startsWith("m") ? "minutes" : "days";
    if (to) return say === "hours" ? { say: "hoursRange", from: Number(from), to: Number(to) } : null;
    return { say, count: Number(from) };
  }
  const [, times] =
    /^(twice|(?:two|three|four|\d{1,2}) times) (?:a|per) day$/.exec(text) ??
    /^((?:dos|tres|cuatro|\d{1,2}) veces) (?:al|por) dia$/.exec(text) ??
    [];
  const count = times && (TIMES_A_DAY[times.split(" ")[0]!] ?? Number(times.split(" ")[0]));
  return count ? { say: "timesADay", count } : null;
};

/** How often, or null where the printed words say something else, or more. */
export const everyOf = (printed: string): GivenEvery | null => {
  const text = plain(printed);
  const alone = often(text);
  if (alone) return alone;
  const before = AS_NEEDED_AFTER.test(text) ? often(text.replace(AS_NEEDED_AFTER, "")) : null;
  return before && { ...before, withAsNeeded: true };
};

const ROUTES: readonly (readonly [GivenRoute, RegExp])[] = [
  ["vein", /^(?:iv|intravenous(?:ly)?|intravenos[oa]|(?:via|por via) intravenosa|into (?:a|the) vein)$/],
  ["mouth", /^(?:by mouth|oral(?:ly)?|po|(?:via|por via) oral|por (?:la )?boca)$/],
  [
    "skinUnder",
    /^(?:subcutaneous(?:ly)?|sub ?q|sc|sq|subcutane[oa]|(?:via|por via) subcutanea|under the skin)$/,
  ],
  ["muscle", /^(?:im|intramuscular(?:ly)?|(?:via|por via) intramuscular|into (?:a|the) muscle)$/],
  ["skinOn", /^(?:topical(?:ly)?|topic[oa])$/],
  ["inhaled", /^(?:inhaled|nebuli[sz]ed|inhalad[oa])$/],
  ["rectal", /^(?:rectal(?:ly)?)$/],
  ["tongueUnder", /^(?:sublingual(?:ly)?)$/],
];

/** How it was given, or null where the printed words say something else, or more. */
export const routeOf = (printed: string): GivenRoute | null => {
  const text = plain(printed);
  return ROUTES.find(([, words]) => words.test(text))?.[0] ?? null;
};
