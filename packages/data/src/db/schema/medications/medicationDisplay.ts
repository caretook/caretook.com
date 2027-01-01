import type {
  AsNeededTiming,
  DoseDetails,
  MedicationChangeDetails,
  MedicationFill,
  MedicationForm,
  MedicationSchedule,
  MedicationStatus,
  MedicationStopReason,
  MedicationSummary,
  MedicationTrackedField,
  PassMovedDetails,
  PassTiming,
  ScheduleSlot,
} from "./medication";
import type { IngredientLine, MedicationIngredients, TitledMedication } from "./medicationIngredients";
import type { PassLike } from "./medicationPass";
import type { AsNeededToday, DoseSlot, DoseWarning, DueDoses } from "./dueDoses";

import { servingInNumbers } from "../../../domain/medications/servingInNumbers";
import { addDays } from "../../../domain/core/entryTiming";
import { foldSearchText } from "../../../domain/search/search";
import { shownIngredientName } from "../../../domain/medications/ingredientCase";
import { dayInZone, timeInZone } from "../../../domain/core/zonedDay";
import { isIntervalTiming, isPassSlot, refillOf, slotKey } from "./medication";
import {
  firstIngredients,
  ingredientText,
  ingredientTextPer,
  isSameIngredients,
  medicationTitle,
  namedLines,
  namesEveryIngredient,
  strengthKey,
} from "./medicationIngredients";
import { passLabel, passTimingText, scheduleHasPass, scheduleWithPasses, sortPasses } from "./medicationPass";
import { intervalText } from "./intervalText";
import {
  doseStatus,
  medicationField,
  medicationForm,
  medicationStatus,
  stopReason as stopReasons,
} from "../../../i18n/en/labels/medications";
import { medicationText } from "../../../i18n/en/medicationText";
import { labelWords } from "../../../i18n/labelWords";
import { ENGLISH, listWords, type Words } from "../../../i18n/words";
import { clockText } from "../../../domain/core/clockText";
import { dateTimeFormat } from "../../../domain/core/dateFormat";

// How medications, their schedules, doses and changes read on screen: the
// list, the medication page and its history (and later the timeline's rows,
// Today and the printout). Pure: no React or database here; web:unit tests it.
// Each takes the words to write in (English unless given).

const say = (words: Words) => words.of(medicationText);

/** "a", "a and b", "a, b and c". */
export const listText = listWords;

/**
 * Why a pass can't become timed (every few hours or as needed, by `timing`'s
 * kind): medications in it that have another slot (one medication can't be on
 * two rhythms), named. Null when none does. The field issue is the same on the
 * device and the server.
 */
export const passOtherSlotsIssue = (
  medications: readonly { name: string; schedule: MedicationSchedule }[],
  passId: string,
  timing?: PassTiming,
) => {
  const names = medications
    .filter(
      ({ schedule }) =>
        schedule.type === "scheduled" && schedule.slots.length > 1 && scheduleHasPass(schedule, passId),
    )
    .map((m) => m.name)
    .sort((a, b) => a.localeCompare(b));
  if (names.length === 0) return null;
  const verb = names.length === 1 ? "is" : "are";
  return {
    path: "timing",
    // A refusal's message, so English: a screen finds its words by it (`translatedMessage`).
    message:
      timing?.type === "asNeeded"
        ? `${listText(names)} ${verb} also given at set times, so this med time can't be as needed. Take out those times first.`
        : `${listText(names)} ${verb} also given at other times. Take out those times first.`,
  };
};

/**
 * Why a medication can't take this schedule: it names a live timed pass
 * (every few hours or as needed) beside another slot (one medication can't be
 * on two rhythms). A pass the `stored` schedule already had beside another
 * slot is let through, whatever the order or amounts of either's slots, so
 * such a medication can still be edited. Null when there's nothing to refuse.
 */
export const intervalPassMixIssue = (
  schedule: MedicationSchedule,
  passes: readonly Pick<PassLike, "id" | "name" | "timing" | "deletedAt">[],
  stored: MedicationSchedule | null = null,
) => {
  const mixes = (s: MedicationSchedule | null, passId: string) =>
    s?.type === "scheduled" && s.slots.length > 1 && scheduleHasPass(s, passId);
  const mixed = passes.find(
    (p) => p.timing != null && !p.deletedAt && mixes(schedule, p.id) && !mixes(stored, p.id),
  );
  if (!mixed) return null;
  return {
    path: "schedule.passes",
    message: isIntervalTiming(mixed.timing)
      ? `${mixed.name} is every few hours, so it can't have other times too.`
      : `${mixed.name} is as needed, so it can't have other times too.`,
  };
};

/** What schedule wording needs of a pass (deleted ones too, so old schedules keep their slots: `REMOVED_PASS`). */
export type SchedulePass = Pick<PassLike, "id" | "name" | "time" | "timing" | "sortOrder">;

/** A slot's amount as the schedule shows it: only when it's set and differs from the usual dose. */
const shownAmount = (slot: { amount?: string }, dose: string | null | undefined) => {
  const amount = slot.amount?.trim();
  return amount && amount !== dose?.trim() ? amount : null;
};

/**
 * A scheduled medication's slots as they read, in the day's order: passes
 * first (in the passes' order), then times of their own by time. A slot in a
 * pass this device doesn't know is left out.
 */
const slotLabels = (
  slots: readonly ScheduleSlot[],
  passes: readonly SchedulePass[],
  dose?: string | null,
  words: Words = ENGLISH,
): string[] => {
  const t = say(words);
  const known = new Map(passes.map((p) => [p.id, p]));
  const inPasses = sortPasses(
    slots.flatMap((slot) => {
      const pass = isPassSlot(slot) ? known.get(slot.passId) : undefined;
      return pass ? [{ ...pass, slot }] : [];
    }),
  );
  const own = slots
    .flatMap((slot) => (isPassSlot(slot) ? [] : [slot]))
    .sort((a, b) => a.time.localeCompare(b.time));
  const label = (name: string, slot: ScheduleSlot) => {
    const amount = shownAmount(slot, dose);
    return amount ? t("schedule.withAmount", { schedule: name, amount }) : name;
  };
  return [
    ...inPasses.map((p) => label(passLabel(p, words), p.slot)),
    ...own.map((slot) => label(clockText(slot.time, words), slot)),
  ];
};

/**
 * "Morning and Evening", "Morning (1000 mg), Evening (500 mg) and 14:00",
 * "8:00 and 20:00", "Every 4 hours, from when given (500 mg)", "As needed,
 * up to 4 in 24 hours, at least 4 hours apart", "As needed, at least 1 hour apart",
 * "As needed, up to 4 in 24 hours", "As needed", "Schedule unknown". Passes read by name, in their order, then
 * times of their own; a slot's (or an interval's) amount shows when it
 * differs from `dose` (the medication's usual dose). In an interval pass it
 * reads as that alone: "Comfort, every 4 hours, from when given".
 */
export const scheduleText = (
  stored: MedicationSchedule,
  passes: readonly SchedulePass[] = [],
  dose?: string | null,
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  const schedule = scheduleWithPasses(stored, passes);
  if (schedule.type === "scheduled")
    return listWords(slotLabels(schedule.slots, passes, dose, words), words) || t("schedule.everyDay");
  if (schedule.type === "interval") {
    const pass = passes.find((p) => p.id === schedule.passId);
    const text = intervalText(schedule, words);
    const label = pass
      ? t("schedule.inPass", { pass: passLabel(pass, words), timing: text })
      : capitalized(text);
    const amount = shownAmount(schedule, dose);
    return amount ? t("schedule.withAmount", { schedule: label, amount }) : label;
  }
  if (schedule.type === "unknown") return t("schedule.unknown");
  return passTimingText(schedule, words) ?? t("schedule.asNeeded");
};

type WithIngredients = { name: string; ingredients: MedicationIngredients | null };

/**
 * The ingredient lines worth showing beside the name: none for a plain
 * medication, nor for one named line that is the medication itself
 * ("Lisinopril 10 mg", lisinopril 10 mg), which its title already says. Either
 * shows once its amount is said to be per something ("250 mg", per 5 mL).
 */
export const shownIngredients = ({ name, ingredients }: WithIngredients): IngredientLine[] => {
  if (!ingredients || (!namedLines(ingredients).length && !ingredients.per)) return [];
  const said =
    ingredients.lines.length === 1 && !ingredients.per && namesEveryIngredient({ name, ingredients });
  return said ? [] : ingredients.lines;
};

const SERVING =
  /^(\d+(?:[.,/]\d+)?) (tablet|capsule|softgel|gumm|lozenge|scoop|teaspoon|tablespoon|packet)(?:s|y|ies)?$/i;
type Serving = "tablet" | "capsule" | "softgel" | "lozenge" | "scoop" | "teaspoon" | "tablespoon" | "packet";
/** A serving as a panel prints it, its number in figures, in the reader's language where it is one we know ("1 tablet"); else as printed. */
const servingText = (printed: string, words: Words) => {
  const per = servingInNumbers(printed);
  const [, number, unit = ""] = (words.language !== ENGLISH.language && SERVING.exec(per.trim())) || [];
  if (!number) return per;
  const known = unit.toLowerCase();
  // A half is said as one: "1/2 tableta".
  const count = number.includes("/") ? 1 : Number(number.replace(",", "."));
  return say(words)(`ingredients.serving.${known === "gumm" ? "gummy" : (known as Serving)}`, {
    count,
    number,
  });
};

/** What the ingredients' amounts are for: "Amounts per 1 tablet". Null when nobody said. */
export const ingredientsPerText = (ingredients: MedicationIngredients | null, words: Words = ENGLISH) =>
  ingredients?.per ? say(words)("ingredients.per", { per: servingText(ingredients.per, words) }) : null;

/**
 * What is in it, short, for a card: "Acetaminophen, Guaifenesin", or "20
 * ingredients". Null for a plain medication, and where its name says them all.
 */
export const ingredientSummary = (medication: WithIngredients, words: Words = ENGLISH) => {
  const named = namedLines(medication.ingredients);
  if (!named.length || namesEveryIngredient(medication)) return null;
  return firstIngredients(named).length === named.length
    ? named.map((line) => shownIngredientName(line.name)).join(", ")
    : say(words)("ingredients.count", { count: named.length });
};

/**
 * A medication's short name, for the timeline and wherever a dose is logged:
 * "Lisinopril 10 mg", "Hydrocodone-acetaminophen 5-325 mg", and the name alone
 * where its ingredients would have to be listed ("Daytime Cold").
 */
export const shortMedicationName = (medication: TitledMedication) => {
  const { name, ingredients = null } = medication;
  return medicationTitle(medication, { bare: ingredientSummary({ name, ingredients }) !== null });
};

/**
 * The short name where someone picks a medication or gives a dose of it (a
 * choice, a button, the dialog it opens): one that shares it with another
 * (`toldApart`) says how it differs, "Daytime Cold (Acetaminophen 325 mg)".
 */
export const chosenMedicationName = (medication: TitledMedication) => {
  const short = shortMedicationName(medication);
  return medication.apart ? `${short} (${medication.apart})` : short;
};

/**
 * What a card says of a medication: its short name, and under it (`within`)
 * what is in it where the name doesn't say; with every strength where another
 * has the same name (`toldApart`).
 */
export const medicationCardText = (medication: TitledMedication, words: Words = ENGLISH) => {
  const { name, ingredients = null, apart } = medication;
  return {
    name: shortMedicationName(medication),
    within:
      (apart && ingredientsText({ name, ingredients }, words)) ||
      ingredientSummary({ name, ingredients }, words),
  };
};

const foldedName = (name: string | undefined) => foldSearchText(name ?? "").trim();

/**
 * How `one` differs from each of `others`, all of one short name, in as few
 * ingredients as it takes (one, for one other), never the whole list: this is
 * said on a button. One that holds only what another holds too says how many.
 */
const apartFrom = (
  one: MedicationIngredients | null,
  others: readonly (MedicationIngredients | null)[],
  words: Words,
) => {
  if (!one || !namedLines(one).length) return null;
  // An amount always says what it is for: "100 mg" of a liquid is no dose.
  const linesOf = (it: MedicationIngredients | null) =>
    (it?.lines ?? []).map((line) => ({
      text: ingredientTextPer(line, it?.per),
      key: JSON.stringify([
        foldedName(line.name),
        strengthKey(ingredientTextPer({ strength: line.strength }, it?.per)),
      ]),
    }));
  const own = linesOf(one);
  let left = others
    .filter((other) => !isSameIngredients(one, other))
    .map((other) => ({ keys: new Set(linesOf(other).map(({ key }) => key)), per: other?.per }));
  const said: string[] = [];
  while (left.length) {
    const lacking = own.map(({ text, key }) => ({
      text,
      key,
      by: left.filter(({ keys }) => !keys.has(key)),
    }));
    const best = lacking.reduce((most, line) => (line.by.length > most.by.length ? line : most));
    if (!best.by.length) break;
    said.push(best.text);
    left = left.filter(({ keys }) => keys.has(best.key));
  }
  if (left.length)
    said.push(
      one.per && left.every(({ per }) => strengthKey(per) !== strengthKey(one.per))
        ? servingInNumbers(one.per)
        : say(words)("ingredients.count", { count: own.length }),
    );
  return said.join(", ") || null;
};

/**
 * The medications of a list a dose is logged from, each whose short name is
 * another's too marked with what tells it from that one (`apart`), so nobody
 * gives the wrong one of two strengths. `counts`: the ones someone can choose
 * between, all unless given.
 */
export const toldApart = <M extends TitledMedication & { id: string }>(
  medications: readonly M[],
  words: Words = ENGLISH,
  counts: (medication: M) => boolean = () => true,
): (M & { apart?: string | null })[] => {
  const named = medications.map((m) => ({
    m,
    short: counts(m) ? foldedName(shortMedicationName(m)) : null,
  }));
  return named.map(({ m, short }) => {
    const others = named.filter((other) => short !== null && other.short === short && other.m.id !== m.id);
    const apart = apartFrom(
      m.ingredients ?? null,
      others.map((other) => other.m.ingredients ?? null),
      words,
    );
    return apart ? { ...m, apart } : m;
  });
};

/** Every ingredient and what the amounts are for, as one text, for paper; null where there is nothing to add. */
export const ingredientsText = (medication: WithIngredients, words: Words = ENGLISH) => {
  const lines = shownIngredients(medication);
  if (!lines.length) return null;
  const per = ingredientsPerText(medication.ingredients, words);
  return [lines.map(ingredientText).join(", "), ...(per ? [per] : [])].join(" · ");
};

/**
 * A medication's form, dose and schedule, for a list row: "Tablet · 1 tablet · 8:00 and 20:00". `schedule`
 * false leaves the schedule out, where the row says it another way ("Set schedule"); it can then be empty.
 */
export const medicationSummaryLine = (
  {
    form,
    dose,
    schedule,
  }: {
    form: MedicationForm | null;
    dose: string | null;
    schedule: MedicationSchedule;
  },
  passes: readonly SchedulePass[] = [],
  words: Words = ENGLISH,
  { schedule: withSchedule = true }: { schedule?: boolean } = {},
) =>
  [
    form ? labelWords({ medicationForm }, form, words) : null,
    dose?.trim() || null,
    withSchedule && scheduleText(schedule, passes, dose, words),
  ]
    .filter(Boolean)
    .join(" · ");

/** A calendar day ("2026-11-10") as it reads: "Nov 10, 2026". Days have no zone, so none shifts it. */
export const formatDate = (day: string, locale?: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return dateTimeFormat(locale, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
};

/**
 * Why and when a medication stopped, or null for a current one:
 * "Completed Nov 10, 2026", "Discontinued Nov 2, 2026 · Side effects",
 * "Completed, date unknown".
 */
export const stoppedText = (
  {
    status,
    stoppedOn,
    stopReason,
  }: { status: MedicationStatus; stoppedOn: string | null; stopReason: MedicationStopReason | null },
  locale?: string,
  words: Words = ENGLISH,
) => {
  if (status === "current") return null;
  const text = stoppedOn
    ? say(words)(`stopped.${status}`, { date: formatDate(stoppedOn, locale ?? words.locale) })
    : say(words)(`stopped.${status}Unknown`);
  return status === "discontinued" && stopReason
    ? say(words)("stopped.withReason", {
        stopped: text,
        reason: labelWords({ stopReason: stopReasons }, stopReason, words),
      })
    : text;
};

// ---------------------------------------------------------------------------
// Doses and changes
// ---------------------------------------------------------------------------

/** What a dose entry says: "Given 1 tablet", "Skipped", "Refused". */
export const doseText = (
  { status, amount }: Pick<DoseDetails, "status" | "amount">,
  words: Words = ENGLISH,
): string =>
  status === "given" && amount?.trim()
    ? say(words)("dose.given", { amount: amount.trim() })
    : labelWords({ doseStatus }, status, words);

/** The slot a dose answers, when it answers one: "8:00 dose". */
export const doseSlotText = ({ scheduledFor }: Pick<DoseDetails, "scheduledFor">, words: Words = ENGLISH) =>
  scheduledFor ? say(words)("dose.slot", { time: clockText(scheduledFor, words) }) : null;

/** One tracked field's value in a change: the schedule and form as they read, an empty one as "none". */
const fieldValue = (
  field: MedicationTrackedField,
  summary: MedicationSummary | undefined,
  passes: readonly SchedulePass[],
  words: Words,
): string => {
  const value = summary?.[field];
  if (value === null || value === undefined || value === "") return say(words)("change.none");
  if (field === "schedule") return scheduleText(value as MedicationSchedule, passes, null, words);
  if (field === "form") return labelWords({ medicationForm }, value as MedicationForm, words).toLowerCase();
  return value as string;
};

/**
 * What a schedule edit did, slot by slot, when it stayed at set times:
 * "added to Evening", "removed from Morning", "added 14:00", "removed 21:00",
 * "Morning amount 500 mg → 1000 mg". Null when the edit isn't that kind (a
 * switch to or from as needed, or a new maximum), which reads as the whole
 * schedule before and after.
 */
export const scheduleChangeParts = (
  before: MedicationSchedule | undefined,
  after: MedicationSchedule | undefined,
  passes: readonly SchedulePass[] = [],
  words: Words = ENGLISH,
): string[] | null => {
  const t = say(words);
  if (before?.type !== "scheduled" || after?.type !== "scheduled") return null;
  const byKey = (slots: readonly ScheduleSlot[]) => new Map(slots.map((slot) => [slotKey(slot), slot]));
  const was = byKey(before.slots);
  const now = byKey(after.slots);
  const passOf = new Map(passes.map((p) => [p.id, p]));
  const name = (slot: ScheduleSlot) => {
    if (!isPassSlot(slot)) return clockText(slot.time, words);
    const pass = passOf.get(slot.passId);
    return pass ? passLabel(pass, words) : t("change.aPass");
  };
  // Passes in their order (unknown ones last), then times by time.
  const passRank = new Map(sortPasses(passes).map((p, index) => [p.id, index]));
  const rank = (slot: ScheduleSlot) =>
    isPassSlot(slot)
      ? `0 ${String(passRank.get(slot.passId) ?? passes.length).padStart(3, "0")} ${slot.passId}`
      : `1 ${slot.time}`;
  const order = (slots: ScheduleSlot[]) => [...slots].sort((a, b) => rank(a).localeCompare(rank(b)));
  const withAmount = (slot: ScheduleSlot) =>
    slot.amount ? t("schedule.withAmount", { schedule: name(slot), amount: slot.amount }) : name(slot);
  const added = order(after.slots.filter((slot) => !was.has(slotKey(slot))));
  const removed = order(before.slots.filter((slot) => !now.has(slotKey(slot))));
  const amounts = order(
    after.slots.filter((slot) => {
      const old = was.get(slotKey(slot));
      return old && (old.amount ?? null) !== (slot.amount ?? null);
    }),
  );

  const parts: string[] = [];
  const addedPasses = added.filter(isPassSlot);
  const addedTimes = added.filter((slot) => !isPassSlot(slot));
  const removedPasses = removed.filter(isPassSlot);
  const removedTimes = removed.filter((slot) => !isPassSlot(slot));
  if (addedPasses.length)
    parts.push(t("change.addedTo", { passes: listWords(addedPasses.map(withAmount), words) }));
  if (addedTimes.length)
    parts.push(t("change.added", { times: listWords(addedTimes.map(withAmount), words) }));
  if (removedPasses.length)
    parts.push(t("change.removedFrom", { passes: listWords(removedPasses.map(name), words) }));
  if (removedTimes.length)
    parts.push(t("change.removed", { times: listWords(removedTimes.map(name), words) }));
  for (const slot of amounts) {
    const usual = t("change.usualDose");
    const before = was.get(slotKey(slot))?.amount ?? usual;
    parts.push(t("change.amount", { slot: name(slot), before, after: slot.amount ?? usual }));
  }
  return parts;
};

/**
 * The edits a change made, as phrases after "Changed" ("dose 10 mg → 20 mg,
 * form tablet → capsule"), and a schedule edit's own phrases ("added to
 * Evening"), kept apart so each reads on its own.
 */
const editsText = (details: MedicationChangeDetails, passes: readonly SchedulePass[], words: Words) => {
  const fields: string[] = [];
  let schedule: string[] = [];
  for (const field of details.fields ?? []) {
    if (field === "schedule") {
      const parts = scheduleChangeParts(details.before?.schedule, details.after?.schedule, passes, words);
      if (parts) {
        schedule = parts;
        continue;
      }
    }
    fields.push(
      say(words)("change.field", {
        field: labelWords({ medicationField }, field, words),
        before: fieldValue(field, details.before, passes, words),
        after: fieldValue(field, details.after, passes, words),
      }),
    );
  }
  return [
    ...(fields.length ? [say(words)("change.fields", { fields: fields.join(", ") })] : []),
    ...schedule,
  ];
};

/** A stop's or restart's own words ("Discontinued: side effects", "Resumed"), or null for an edit. */
const stopOrRestart = (details: MedicationChangeDetails, words: Words): string | null => {
  if (details.change === "resumed") return say(words)("change.resumed");
  if (details.change !== "stopped") return null;
  const stopped = details.stopStatus ?? "discontinued";
  const status = labelWords({ medicationStatus }, stopped, words);
  return stopped === "discontinued" && details.stopReason
    ? say(words)("change.stoppedWhy", {
        status,
        reason: labelWords({ stopReason: stopReasons }, details.stopReason, words).toLowerCase(),
      })
    : status;
};

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** A fill's day as it reads in a change: "Dec 20", with its year unless it is `year` (the save's). A calendar day: no zone moves it. */
const fillDay = (day: string, year: string | undefined, words: Words) => {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return dateTimeFormat(words.locale, {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: day.slice(0, 4) === year ? undefined : "numeric",
  }).format(date);
};

/** What is known of a fill, in order: its quantity, the refills left and (`rx`) its Rx number. */
const fillFacts = (fill: MedicationFill, words: Words, rx = false) => [
  ...(fill.quantity?.trim() ? [fill.quantity.trim()] : []),
  ...(fill.refillsLeft === null ? [] : [say(words)("change.refillsLeft", { count: fill.refillsLeft })]),
  ...(rx && fill.rxNumber?.trim() ? [say(words)("change.rx", { number: fill.rxNumber.trim() })] : []),
];

/**
 * A refill's own words, mid-sentence: "refilled Dec 20: 30 tablets, 2 refills
 * left", what isn't known left out, and "refilled, date not known: …" where
 * the day wasn't read. Null for a change with no refill.
 */
const refillText = (details: MedicationChangeDetails, savedAt: string | undefined, words: Words) => {
  const refill = refillOf(details);
  if (!refill) return null;
  const t = say(words);
  const refilled = refill.day
    ? t("change.refilled", { date: fillDay(refill.day, savedAt?.slice(0, 4), words) })
    : t("change.refilledUnknown");
  const facts = fillFacts(refill.after, words);
  return facts.length ? t("change.refillFacts", { refilled, facts: facts.join(", ") }) : refilled;
};

/**
 * The fill a refill replaced, as the line under it in the history: "Before:
 * filled Nov 20, 30 tablets, 3 refills left, Rx 1234567". Null for a change
 * with no refill, or when the fill before had none of the four.
 */
export const refillBeforeText = (
  details: MedicationChangeDetails,
  words: Words = ENGLISH,
  savedAt?: string,
): string | null => {
  const before = refillOf(details)?.before;
  if (!before) return null;
  const t = say(words);
  const facts = [
    ...(before.lastFilledOn
      ? [t("change.filledOn", { date: fillDay(before.lastFilledOn, savedAt?.slice(0, 4), words) })]
      : []),
    ...fillFacts(before, words, true),
  ];
  return facts.length ? t("change.refillBefore", { facts: facts.join(", ") }) : null;
};

/**
 * What a change entry says: "Started", "Changed dose 1 tablet → 2 tablets",
 * "Added to Evening", "Morning amount 500 mg → 1000 mg", "Discontinued: side
 * effects", "Completed", "Resumed". A stop or restart saved with field edits
 * adds them ("Resumed; changed dose …"). `passes` (deleted ones too) name the
 * passes a schedule edit touched. A refill reads "Refilled Dec 20: 30 tablets,
 * 2 refills left", and is the last part of a change that did more. `savedAt`
 * is the entry's time (ISO): a refill's day in its year reads without the year.
 */
export const changeText = (
  details: MedicationChangeDetails,
  passes: readonly SchedulePass[] = [],
  words: Words = ENGLISH,
  savedAt?: string,
): string => {
  if (details.change === "started") return say(words)("change.started");
  const edits = editsText(details, passes, words);
  const lead = stopOrRestart(details, words);
  const refill =
    refillText(details, savedAt, words) ??
    (details.change === "refilled" ? say(words)("change.refilledUnknown") : null);
  const parts = [...(lead ? [lead] : []), ...edits, ...(refill ? [refill] : [])];
  return parts.length ? capitalized(parts.join("; ")) : say(words)("change.changed");
};

/** As needed with its limits, inside a sentence: "as needed (up to 4 in 24 hours, at least 4 hours apart)". */
const asNeededInChange = ({ maxPerDay: max, minMinutes }: AsNeededTiming, words: Words) => {
  const t = say(words);
  if (minMinutes) {
    const count = minMinutes / 60;
    return max ? t("change.asNeededMaxGap", { max, count }) : t("change.asNeededGap", { count });
  }
  return max ? t("change.asNeededMax", { max }) : t("change.asNeeded");
};

/** A pass's timing (or its clock `time`) as a pass-moved entry words it, mid-sentence. */
const timingInChange = (timing: PassTiming, time: string, words: Words) => {
  if (!timing) return clockText(time, words);
  return timing.type === "asNeeded" ? asNeededInChange(timing, words) : intervalText(timing, words);
};

/**
 * What a pass-moved entry says: "Morning moved 8:00 → 8:30"; for a change of
 * timing, "Comfort: from 8:00 to every 4 hours, from when given" or "Comfort:
 * from every 4 hours, from when given to as needed (up to 4 in 24 hours)"; and when
 * only an interval's first dose moved, "Comfort: next dose time changed".
 */
export const passMovedText = (
  { passName, beforeTime, afterTime, beforeTiming = null, afterTiming = null }: PassMovedDetails,
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  const pass = passName;
  if (!beforeTiming && !afterTiming)
    return t("change.moved", {
      pass,
      before: clockText(beforeTime, words),
      after: clockText(afterTime, words),
    });
  const before = timingInChange(beforeTiming, beforeTime, words);
  const after = timingInChange(afterTiming, afterTime, words);
  return before === after ? t("change.nextDose", { pass }) : t("change.timing", { pass, before, after });
};

/**
 * Schedule times are the recipient's: say so when the viewer's device is in
 * another zone ("Times are in New York time"), else null. The recipient's
 * place, when set for that zone, names it instead of the zone's city
 * ("Times are in Springfield, OR time"; B-2498, as B-2465's timeline text).
 */
export const scheduleZoneNote = (
  recipientZone: string | null,
  deviceZone: string,
  words: Words = ENGLISH,
  home?: { timeZone: string | null; place: string | null } | null,
) => {
  if (!recipientZone || recipientZone === deviceZone) return null;
  const place =
    (home?.place && home.timeZone === recipientZone ? home.place : null) ??
    recipientZone.split("/").at(-1)?.replaceAll("_", " ") ??
    recipientZone;
  return say(words)("schedule.zone", { place });
};

// ---------------------------------------------------------------------------
// Today and Due now
// ---------------------------------------------------------------------------

/** A moment as the recipient's clock reads it: "8:05", "20:00". */
export const clockAt = (iso: string, timeZone: string, words: Words = ENGLISH) =>
  clockText(timeInZone(new Date(iso), timeZone), words);

/** A slot's state as it reads: "Due", "Overdue", "Later", "Given 8:05", "Skipped", "Refused", "Not recorded". */
export const slotStateText = (
  slot: Pick<DoseSlot, "state" | "dose">,
  timeZone: string,
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  switch (slot.state) {
    case "upcoming":
      return t("dose.later");
    case "due":
    case "overdue":
    case "missed":
      return t(`dose.${slot.state}`);
    case "given":
      return slot.dose
        ? t("dose.givenAt", { time: clockAt(slot.dose.occurredAt, timeZone, words) })
        : labelWords({ doseStatus }, "given", words);
    case "skipped":
    case "refused":
      return labelWords({ doseStatus }, slot.state, words);
  }
};

/**
 * An as-needed medication's last 24 hours: "2 of 4 in the last 24 hours", "1
 * in the last 24 hours", "None in the last 24 hours".
 */
export const asNeededCountText = (
  { count, max }: { count: number; max: number | null },
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  if (max !== null) return t("asNeeded.ofMax", { given: count, max });
  return count ? t("asNeeded.given", { given: count }) : t("asNeeded.none");
};

/** Yesterday's missed slots on one line: "Not recorded yesterday: Metformin 500 mg at 20:00 and …", or null. */
export const missedText = (
  slots: readonly (Pick<DoseSlot, "time"> & { medication: TitledMedication })[],
  words: Words = ENGLISH,
): string | null => {
  const t = say(words);
  const doses = slots.map((s) =>
    t("dose.missedAt", { medication: shortMedicationName(s.medication), time: clockText(s.time, words) }),
  );
  return doses.length ? t("dose.missedYesterday", { doses: listWords(doses, words) }) : null;
};

/** Why a dose about to be logged may be a mistake, in words. */
export const doseWarningText = (warning: DoseWarning, timeZone: string, words: Words = ENGLISH): string => {
  const t = say(words);
  switch (warning.type) {
    case "alreadyGiven":
      return t("dose.alreadyGiven", {
        time: clockText(warning.time, words),
        givenAt: clockAt(warning.givenAt, timeZone, words),
      });
    case "overMax":
      return t(warning.around ? "dose.mostAround" : "dose.most", {
        given: warning.count,
        max: warning.max,
      });
    case "tooSoon":
      return t("dose.tooSoon", {
        givenAt: clockAt(warning.givenAt, timeZone, words),
        count: warning.minMinutes / 60,
      });
  }
};

/**
 * When an as-needed medication's next dose is allowed, in words, while that is
 * ahead (`nextAt`): "Next dose from 14:00", "Next dose from 2:00 tomorrow" when
 * it falls on the recipient's tomorrow, and "Next dose from 0:30 on Monday" a
 * day later (24 hours from late on the night before the clocks go forward).
 * Else null.
 */
export const nextAllowedText = (
  item: Pick<AsNeededToday, "nextAt">,
  due: Pick<DueDoses, "day" | "timeZone">,
  words: Words = ENGLISH,
): string | null => {
  if (!item.nextAt) return null;
  const time = clockAt(item.nextAt, due.timeZone, words);
  const t = say(words);
  const day = dayInZone(new Date(item.nextAt), due.timeZone);
  if (day <= due.day) return t("dose.nextFrom", { time });
  if (day === addDays(due.day, 1)) return t("dose.nextFromTomorrow", { time });
  const weekday = dateTimeFormat(words.locale ?? "en", { weekday: "long", timeZone: due.timeZone }).format(
    new Date(item.nextAt),
  );
  return t("dose.nextFromDay", { time, day: weekday });
};

/**
 * When a medication was last given, on the recipient's clock: "Last dose: today at 10:05", "yesterday at", else its
 * day ("Dec 27 at", with the year when it isn't this one); null is "No dose logged yet".
 */
export const lastDoseText = (
  givenAt: string | null,
  due: Pick<DueDoses, "day" | "timeZone">,
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  if (!givenAt) return t("dose.noneYet");
  const time = clockAt(givenAt, due.timeZone, words);
  const day = dayInZone(new Date(givenAt), due.timeZone);
  if (day === due.day) return t("dose.lastToday", { time });
  if (day === addDays(due.day, -1)) return t("dose.lastYesterday", { time });
  const said = dateTimeFormat(words.locale ?? "en", {
    month: "short",
    day: "numeric",
    ...(day.slice(0, 4) !== due.day.slice(0, 4) && { year: "numeric" }),
    timeZone: due.timeZone,
  }).format(new Date(givenAt));
  return t("dose.lastOn", { day: said, time });
};

/**
 * A slot given more than once, in words, or null when it was given once:
 * "Given twice: 8:00 and 8:20" (each dose's time in the recipient's zone).
 */
export const extraDoseText = (
  slot: Pick<DoseSlot, "dose" | "extra"> & { state: DoseSlot["state"] },
  timeZone: string,
  words: Words = ENGLISH,
): string | null => {
  if (slot.state !== "given" || !slot.dose || !slot.extra.length) return null;
  const doses = [slot.dose, ...slot.extra].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const at = listWords(
    doses.map((d) => clockAt(d.occurredAt, timeZone, words)),
    words,
  );
  return doses.length === 2
    ? say(words)("dose.twice", { times: at })
    : say(words)("dose.often", { times: doses.length, at });
};

const OVER_MAX = { 1: "dose.overMaxOnce", 2: "dose.overMaxTwice" } as const;

/**
 * An as-needed medication past its maximum, in words, or null within it: "Given 3
 * times in the last 24 hours (most 2): 8:00, 12:00 and 16:00".
 */
export const overMaxText = (
  item: { count: number; max: number | null; extra: readonly unknown[]; givenAt: readonly string[] },
  timeZone: string,
  words: Words = ENGLISH,
): string | null => {
  if (item.max === null || !item.extra.length) return null;
  const key = OVER_MAX[item.count as 1 | 2] ?? "dose.overMax";
  const at = listWords(
    item.givenAt.map((time) => clockAt(time, timeZone, words)),
    words,
  );
  return say(words)(key, { times: item.count, max: item.max, at });
};

/** A due slot as a Due now item or Dose sheet choice: "Metformin 500 mg · 20:00 dose, overdue". */
export const dueSlotLabel = (
  slot: Pick<DoseSlot, "time" | "state"> & { medication: TitledMedication },
  words: Words = ENGLISH,
): string =>
  say(words)(slot.state === "overdue" ? "dose.overdueSlot" : "dose.dueSlot", {
    medication: chosenMedicationName(slot.medication),
    time: clockText(slot.time, words),
  });

// ---------------------------------------------------------------------------
// Passes as Today, the Dose sheet and Upcoming show them (`duePasses`)
// ---------------------------------------------------------------------------

/** What pass wording needs of a `DuePass`. */
type PassWording = {
  name: string | null;
  time: string;
  state: "upcoming" | "due" | "overdue" | "done";
  partly: boolean;
  open: readonly unknown[];
  slots: readonly { medication: TitledMedication }[];
};

/** A pass's name, or, for a time of its own, its medication: "Morning", "Metformin 500 mg". */
export const passTitle = (pass: Pick<PassWording, "name" | "slots">, nameOf = shortMedicationName) =>
  pass.name ?? (pass.slots[0] ? nameOf(pass.slots[0].medication) : "");

/** A pass's title where it is given: of a time of its own, which of two medications of one name (`chosenMedicationName`). */
const givenPassTitle = (pass: Pick<PassWording, "name" | "slots">) => passTitle(pass, chosenMedicationName);

/** A pass's state as it reads: "Later", "Due", "Overdue", "Done"; while partly done, "Due · 1 left". */
export const passStateText = (
  pass: Pick<PassWording, "state" | "partly" | "open">,
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  const state = t(`dose.${pass.state === "upcoming" ? "later" : pass.state}`);
  return pass.partly ? t("pass.left", { state, count: pass.open.length }) : state;
};

/** "1 medication", "3 medications". */
export const medicationCountText = (count: number, words: Words = ENGLISH): string =>
  say(words)("pass.medications", { count });

/** Who logged a pass so far: "Ann logged 2 of 3", "Ann and you logged 3 of 3", or null. */
export const passLoggedText = (
  pass: Pick<PassWording, "slots" | "open"> & { loggedBy: readonly { userId: string }[] },
  nameOf: (userId: string) => string,
  words: Words = ENGLISH,
): string | null => {
  if (!pass.loggedBy.length) return null;
  const logged = pass.slots.length - pass.open.length;
  const names = listWords(
    pass.loggedBy.map((l) => nameOf(l.userId)),
    words,
  );
  return say(words)("pass.loggedBy", { names, logged, all: pass.slots.length });
};

/** What Undo's status says after Given all: "Morning logged", "Metformin 500 mg logged". */
export const passLoggedLabel = (pass: Pick<PassWording, "name" | "slots">, words: Words = ENGLISH): string =>
  say(words)("pass.logged", { pass: passTitle(pass) });

/**
 * A due pass as one tap (quick entry's chip, easy mode's Now block): "Give
 * evening meds (4)", with how many are still open. A pass already called
 * "… meds" isn't doubled; a time of its own is named by its medication. A
 * pass's name is lower-cased in English only, where it reads as a word.
 */
export const givePassText = (
  pass: Pick<PassWording, "name" | "slots" | "open">,
  words: Words = ENGLISH,
): string => {
  const named = pass.name?.trim();
  const title = !named
    ? givenPassTitle(pass)
    : words.language === "en"
      ? named.toLocaleLowerCase("en-US")
      : named;
  const bare =
    !pass.name || /\b(meds|medications?|medicines?|pills|medicamentos?|medicinas?|pastillas)$/i.test(title);
  return say(words)(bare ? "pass.give" : "pass.giveMeds", { pass: title, open: pass.open.length });
};

/** Given all's accessible name: "Given all: Morning, 8:00". */
export const givenAllLabel = (
  pass: Pick<PassWording, "name" | "slots" | "time">,
  words: Words = ENGLISH,
): string => say(words)("pass.givenAll", { pass: givenPassTitle(pass), time: clockText(pass.time, words) });

// ---------------------------------------------------------------------------
// Pass logs on the timeline (`groupPassLogs`)
// ---------------------------------------------------------------------------

/**
 * A pass log's line on the timeline: "Morning: 3 given, 1 refused". The
 * counts read given, skipped, refused, leaving out none; a log whose pass
 * isn't on the device is "Medications".
 */
export const passLogText = (
  name: string | null | undefined,
  counts: Record<DoseDetails["status"], number>,
  words: Words = ENGLISH,
): string => {
  const t = say(words);
  const parts = (["given", "skipped", "refused"] as const)
    .filter((status) => counts[status] > 0)
    .map((status) => t(`pass.${status}`, { count: counts[status] }));
  return t("pass.log", {
    pass: name?.trim() || t("pass.medicationsName"),
    counts: parts.join(", ") || t("pass.nothing"),
  });
};
