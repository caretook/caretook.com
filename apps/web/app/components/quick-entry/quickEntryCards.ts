import type { Words } from "@caretook/data/i18n";
import type {
  AssistantAction,
  BatchDose,
  DueDosesInput,
  MedicationPass,
  NewItemDraft,
  QuickEntryKind,
  QuickEntryPart,
  QuickEntryReading,
} from "@caretook/data/schema";

import type { DoseDraft, EntryDraft } from "../../lib/assistant/quickEntryDraft";

import { addDays, dayInZone, titledWarning } from "@caretook/data/domain";
import { ENGLISH, jot } from "@caretook/data/i18n";
import {
  asNeededRounds,
  asNeededWarnings,
  doseWarnings,
  doseWarningText,
  dueDoses,
  givenInBatch,
  medicationTitle,
  nutritionDetailsOf,
  similarSymptoms,
  symptomKey,
  symptomName,
  withBatchDoses,
} from "@caretook/data/schema";
import { appUrls } from "../../lib/app-shell/appUrls";
import { slotNameFor } from "../../lib/assistant/doseSlotWritten";
import { draftState, todoDraftFor } from "../../lib/assistant/quickEntryDraft";
import { MEDICATION_SHEET_STATE } from "../../lib/medications/medicationSheets";
import { PROVIDER_SHEET_STATE } from "../../lib/providers/providerSheetLink";
import { TODO_SHEET_STATE } from "../../lib/todos/todoSheetLink";
import { SHEET_LINK_STATE } from "../../lib/timeline/timelineSheet";

// The pure rules behind quick entry's cards: which reading each part shows,
// its alternatives, what blocks Save, and where Edit goes. web:unit tests it.

// The new item card's wording, shared with the connector's add_provider.
export { newItemPreview } from "@caretook/data/schema";

export type QuickEntryCard = {
  /** Stable while the line's text is: the part's place and its text. */
  key: string;
  text: string;
  /** The reading shown, and its index among the part's readings. */
  reading: QuickEntryReading;
  index: number;
  /** Other readings of the same kind (two medications), as named chips: their index and a label. */
  alternatives: { index: number; label: string }[];
  /** The other kinds the part reads as, one button each ("Make it a note"), on that kind's best reading. */
  kindChoices: { index: number; kind: string; label: string }[];
  /** Messages that stop this card from saving. */
  blocking: string[];
  /** Messages worth a look that don't. */
  notices: string[];
  /** Save opens this card on the new-event page to finish, instead of writing it (`draftCardOf`). */
  opensDraft: boolean;
  /**
   * A symptom whose name is new to the group but like some it has
   * (`withSymptomGates`): the card saves the closest one unasked and offers
   * the others and "Add new" (the name as typed). Save doesn't wait.
   */
  symptomDefault?: SymptomDefault;
  /**
   * A med time card's: the doses Save plans on the line before it
   * (`withPassPlans`), which it counts without. None when there are none.
   */
  planned?: readonly BatchDose[];
  /**
   * A med time card whose med time an earlier card on the line already
   * gives, leaving it nothing (`withPassPlans`): Save leaves it out
   * (`cardActions`), so the line saves the earlier card's doses.
   */
  givenEarlier?: true;
};

/**
 * A symptom card's default: the name as typed, the catalog's closest name
 * it saves as (`using`), and the catalog's other similar names.
 */
export type SymptomDefault = { typed: string; using: string; others: { id: string; name: string }[] };

/**
 * A symptom card's answer, by card key: `use` is the catalog name chosen,
 * null for "Add new". It answers only the name it was given for (`key`).
 */
export type SymptomChoice = { key: string; use: string | null };

/**
 * The parts as a member may save them: a viewer's lose their new medication
 * and provider readings (adding either is a writer's), so no such card shows.
 */
export const partsForRole = (parts: readonly QuickEntryPart[], canWrite: boolean): QuickEntryPart[] =>
  canWrite
    ? [...parts]
    : parts.map((part) => ({ ...part, readings: part.readings.filter((r) => !r.newItem) }));

/** The part's key: its place in the line and its text. */
export const partKey = (index: number, part: QuickEntryPart) => `${index}:${part.text}`;

/**
 * The cards for a line's parts: removed ones left out, each showing the
 * reading chosen for it (the best one until a button picks another). The card's
 * kind is its chip; each other kind is a button ("Make it a note"), and other
 * readings of the same kind are named by what they say ("Metoprolol 25 mg instead").
 */
export const makeItLabel = (kind: QuickEntryKind, words: Words = ENGLISH) =>
  words.of(jot)(`card.makeIt.${kind}`);

const medicationOf = (reading: QuickEntryReading) => {
  const action = reading.actions[0];
  return action?.type === "logDose" ? action.medicationId : null;
};

export const buildCards = (
  parts: readonly QuickEntryPart[],
  { chosen, removed }: { chosen: ReadonlyMap<string, number>; removed: ReadonlySet<string> },
  titleOf: (reading: QuickEntryReading) => string,
  words: Words = ENGLISH,
): QuickEntryCard[] =>
  parts.flatMap((part, i) => {
    const key = partKey(i, part);
    if (removed.has(key)) return [];
    const wanted = chosen.get(key) ?? 0;
    const index = wanted < part.readings.length ? wanted : 0;
    const reading = part.readings[index]!;
    return [
      {
        key,
        text: part.text,
        reading,
        index,
        alternatives: part.readings.flatMap((r, k) => {
          if (k === index || r.kind !== reading.kind) return [];
          // A dose that asks its amount offers the amounts, by name, only on its own medication's card.
          const sameMedication = medicationOf(r) === medicationOf(reading);
          if (r.amountChoice) return sameMedication ? [{ index: k, label: r.amountChoice }] : [];
          if (r.asksAmount && sameMedication) return [];
          return [{ index: k, label: words.of(jot)("card.instead", { title: titleOf(r) }) }];
        }),
        kindChoices: part.readings.flatMap((r, k) =>
          r.kind !== reading.kind && part.readings.findIndex((o) => o.kind === r.kind) === k
            ? [{ index: k, kind: r.kind, label: makeItLabel(r.kind, words) }]
            : [],
        ),
        blocking: reading.warnings.filter((w) => w.blocking).map((w) => w.message),
        notices: reading.warnings.filter((w) => !w.blocking).map((w) => w.message),
        opensDraft: false,
      },
    ];
  });

/**
 * The catalog check on symptom cards, on the device's
 * catalog: the parser already took an exact match's spelling, so a name
 * with similar ones (`similarSymptoms`) saves as the closest one by
 * default, its card offering the others and "Add new".
 * An answer to "Use <name>" saves that name; "Add new" saves the name as
 * typed. Unlike the symptom sheet, which asks (`SymptomGate`), quick entry
 * doesn't stop the line. Pure.
 */
export const withSymptomGates = (
  cards: readonly QuickEntryCard[],
  catalog: readonly { id: string; name: string }[],
  choices: ReadonlyMap<string, SymptomChoice>,
): QuickEntryCard[] =>
  cards.map((card) => {
    const [action, ...more] = card.reading.actions;
    if (action?.type !== "logSymptom" || more.length) return card;
    const choice = choices.get(card.key);
    if (choice && choice.key === symptomKey(action.name)) {
      if (choice.use === null) return card;
      return { ...card, reading: { ...card.reading, actions: [{ ...action, name: choice.use }] } };
    }
    const { exact, similar } = similarSymptoms(action.name, catalog);
    const [closest, ...others] = similar;
    if (exact || !closest) return card;
    return {
      ...card,
      reading: { ...card.reading, actions: [{ ...action, name: closest.name }] },
      symptomDefault: { typed: symptomName(action.name), using: closest.name, others },
    };
  });

/** What's due at a moment, from the device's rows (`toDueDosesInput`). */
export type DueAt = (at: Date) => Omit<DueDosesInput, "passes"> & {
  passes: readonly (NonNullable<DueDosesInput["passes"]>[number] &
    Pick<MedicationPass, "id" | "name" | "timing" | "deletedAt">)[];
};

/** Within this of now a card reads "Now" (`whenText`): a med time's count there is now's. */
const NOW_WINDOW_MS = 2 * 60_000;

/**
 * A med time card's count, for a line dated `at`: the doses giving it by name
 * then writes (`givenByName` on `dueAt(at)`, the moment Save's runner reads),
 * so a typed time counts its own round. With doses the line plans before it
 * (`planned`), the ones Save's runner writes with them (`givenInBatch`), at
 * any moment. Otherwise within a "Now" of `now`, or before the rows are read,
 * the pass's own count (`open`, now's); none before yesterday, whose rows
 * aren't all here. Pure.
 */
export const passOpenAt = (
  pass: { id: string; open?: number },
  at: Date,
  dueAt: DueAt | null,
  now = new Date(),
  planned: readonly BatchDose[] = [],
): number | undefined => {
  if (!dueAt || (!planned.length && Math.abs(at.getTime() - now.getTime()) <= NOW_WINDOW_MS))
    return pass.open;
  const input = dueAt(at);
  if (dayInZone(at, input.timeZone) < addDays(dayInZone(now, input.timeZone), -1)) return undefined;
  return givenInBatch(input, input.passes, pass.id, [...planned]).writes.length;
};

/** A med time card's notice when an earlier card on the line gives it: Save gives it once. */
export const passRepeatText = (passName: string, words: Words = ENGLISH) =>
  passName.trim()
    ? words.of(jot)("card.repeats", { name: passName.trim() })
    : words.of(jot)("card.repeatsUnnamed");

/**
 * The cards with each med time's `planned`: the doses Save's runner plans
 * before it, in the line's order (each logged dose, and each earlier med
 * time's `givenInBatch` at its moment), so its count leaves out a dose the
 * line logs first. A med time left with nothing to give only by an earlier
 * card's doses of it (the same round) is `givenEarlier` (with a notice): Save
 * leaves it out rather than refuse the line; one with no round to give keeps
 * its refusal. The card that opens as the draft isn't in
 * the batch. The same cards when no med time follows a planned dose, or
 * before the rows are read (`dueAt` null). Pure.
 */
export const withPassPlans = (
  cards: QuickEntryCard[],
  dueAt: DueAt | null,
  words: Words = ENGLISH,
): QuickEntryCard[] => {
  if (!dueAt) return cards;
  const planned: BatchDose[] = [];
  /** Each med time's doses its earlier cards plan. */
  const given = new Map<string, Set<BatchDose>>();
  let changed = false;
  const next = cards.map((card) => {
    if (card.opensDraft) return card;
    let before: BatchDose[] | null = null;
    let repeats: string | null = null;
    for (const action of card.reading.actions) {
      if (action.type === "logDose") {
        const { medicationId, status } = action;
        planned.push({ occurredAt: action.occurredAt, details: { medicationId, status } });
        continue;
      }
      if (action.type !== "givePass") continue;
      if (planned.length) before ??= [...planned];
      const input = dueAt(new Date(action.occurredAt));
      const pass = input.passes.find((p) => p.id === action.passId);
      if (!pass || pass.deletedAt) continue;
      const from = planned.length;
      const { writes } = givenInBatch(input, input.passes, pass.id, planned);
      const own = given.get(pass.id);
      if (writes.length) given.set(pass.id, new Set([...(own ?? []), ...planned.slice(from)]));
      else if (own && card.reading.actions.length === 1) {
        // Left nothing only by its earlier cards' doses: the same round, named again.
        const others = planned.filter((dose) => !own.has(dose));
        if (givenInBatch(input, input.passes, pass.id, others).writes.length) repeats = pass.name;
      }
    }
    if (!before) return card;
    changed = true;
    if (repeats === null) return { ...card, planned: before };
    const notices = [...card.notices, passRepeatText(repeats, words)];
    return { ...card, planned: before, notices, givenEarlier: true as const };
  });
  return changed ? next : cards;
};

/** A dose card's notice: an earlier med time on the line gives its medication too. */
export const passGivesText = (passName: string, words: Words = ENGLISH) =>
  passName.trim()
    ? words.of(jot)("card.gives", { name: passName.trim() })
    : words.of(jot)("card.givesUnnamed");

const givesPass = (card: QuickEntryCard) => card.reading.actions.some((a) => a.type === "givePass");
const givesDose = (card: QuickEntryCard) =>
  card.reading.actions.some((a) => a.type === "logDose" && a.status === "given");

/**
 * The cards with a notice (not blocking: a second dose can be meant) on each
 * given dose of a medication an earlier med time on the line gives: Save
 * writes both. The doses are the ones the runner writes (`givenInBatch` at
 * each action's moment, with the line's doses so far). None when the dose is
 * for another slot, the med time's keeping its own, nor for a med time dated
 * before the recipient's today or a dose before yesterday, whose rows aren't
 * all here (`dueAt`: the box's, from yesterday on; null until they're read). Pure.
 */
export const withPassNotices = (
  cards: QuickEntryCard[],
  dueAt: DueAt | null,
  now = new Date(),
  words: Words = ENGLISH,
): QuickEntryCard[] => {
  const first = cards.findIndex(givesPass);
  if (!dueAt || first < 0 || !cards.slice(first).some(givesDose)) return cards;
  const { timeZone } = dueAt(now);
  const today = dayInZone(now, timeZone);
  // The line's doses, as its rows will be.
  const planned: BatchDose[] = [];
  /** The ones a med time gives, by their place in `planned`. */
  const given: { index: number; medicationId: string; passName: string; at: number }[] = [];

  /** The name of the med time giving a dose of `planned` twice (the last one planned), or null. */
  const passGiving = (medicationId: string, at: Date) => {
    const also = given.filter((g) => g.medicationId === medicationId);
    if (!also.length || dayInZone(at, timeZone) < addDays(today, -1)) return null;
    const last = new Date(Math.max(at.getTime(), ...also.map((g) => g.at)));
    const input = dueAt(last);
    const slotsWith = (doses: readonly BatchDose[]) => dueDoses(withBatchDoses(input, doses)).matched;
    const answers = (slots: ReturnType<typeof slotsWith>, index: number) =>
      slots.find((s) => s.dose?.id === `planned:${index}`);
    const before = slotsWith(planned.slice(0, -1));
    const after = slotsWith(planned);
    const moved = also.find(({ index }) => {
      const had = answers(before, index);
      const has = answers(after, index);
      return had && !(has && had.at === has.at);
    });
    if (moved) return moved.passName;
    return answers(after, planned.length - 1) ? null : also.at(-1)!.passName;
  };

  return cards.map((card) => {
    if (card.blocking.length || card.opensDraft) return card;
    const notices: string[] = [];
    for (const action of card.reading.actions) {
      if (action.type !== "givePass" && action.type !== "logDose") continue;
      const at = new Date(action.occurredAt);
      if (action.type === "logDose") {
        const { medicationId, status } = action;
        planned.push({ occurredAt: action.occurredAt, details: { medicationId, status } });
        const passName = status === "given" ? passGiving(medicationId, at) : null;
        if (passName !== null) notices.push(passGivesText(passName, words));
        continue;
      }
      const input = dueAt(at);
      const pass = input.passes.find((p) => p.id === action.passId);
      if (!pass || pass.deletedAt) continue;
      const start = planned.length;
      const { writes } = givenInBatch(input, input.passes, pass.id, planned);
      if (dayInZone(at, timeZone) < today) continue;
      writes.forEach(({ medicationId }, i) =>
        given.push({ index: start + i, medicationId, passName: pass.name, at: at.getTime() }),
      );
    }
    return notices.length ? { ...card, notices: [...card.notices, ...notices] } : card;
  });
};

/**
 * The cards with the Dose sheet's warnings (`doseWarnings`, in its words) on
 * each given dose: its slot already given by a saved dose, an as-needed one
 * at its maximum over 24 hours, a least gap not yet passed. A notice, not a refusal: a second
 * dose can be meant. Each is checked against the slot Save writes it against
 * (`slotNameFor`), so one between a given slot and an open one warns when
 * it's written against the given one. An as-needed med time given by name has
 * its round's (`asNeededRounds`), each after its medication's title, as
 * Today's Given all words them. A dose from before yesterday, whose slots
 * aren't all here, is checked only as as needed (`asNeededWarnings`). `dueAt` is
 * null until the rows are read: the same cards. Pure.
 */
export const withDoseWarnings = (
  cards: QuickEntryCard[],
  dueAt: DueAt | null,
  now = new Date(),
  words: Words = ENGLISH,
): QuickEntryCard[] => {
  if (!dueAt || !cards.some((c) => givesDose(c) || givesPass(c))) return cards;
  const input = dueAt(now);
  const yesterday = addDays(dayInZone(now, input.timeZone), -1);
  let due: ReturnType<typeof dueDoses> | null = null;
  return cards.map((card) => {
    if (card.blocking.length || card.opensDraft) return card;
    const notices: string[] = [];
    for (const action of card.reading.actions) {
      if (action.type === "givePass") {
        const at = new Date(action.occurredAt);
        if (card.givenEarlier) continue;
        due ??= dueDoses(input);
        const round = asNeededRounds(due, input.passes).find((r) => r.passId === action.passId);
        for (const warning of round?.warnings(at) ?? []) {
          const about = round!.medications.find((a) => a.medication.id === warning.medicationId);
          const title = about ? medicationTitle(about.medication) : "";
          notices.push(titledWarning(title, doseWarningText(warning, input.timeZone, words)));
        }
        continue;
      }
      if (action.type !== "logDose" || action.status !== "given") continue;
      due ??= dueDoses(input);
      const { medicationId, status, occurredAt } = action;
      if (dayInZone(new Date(occurredAt), input.timeZone) < yesterday) {
        for (const warning of asNeededWarnings(due, { medicationId, status, occurredAt }, now))
          notices.push(doseWarningText(warning, input.timeZone, words));
        continue;
      }
      // Checked as the slot Save's runner writes it against (`slotNameFor`).
      const named = slotNameFor(due, medicationId, new Date(occurredAt));
      for (const warning of doseWarnings(due, { medicationId, status, occurredAt, ...named }, now))
        notices.push(doseWarningText(warning, input.timeZone, words));
    }
    return notices.length ? { ...card, notices: [...card.notices, ...notices] } : card;
  });
};

/** What the box remembers per card: the reading chosen, the cards removed, a refusal's message, a symptom's answer. */
export type QuickEntryCardState = {
  chosen: ReadonlyMap<string, number>;
  removed: ReadonlySet<string>;
  errors: ReadonlyMap<string, string>;
  symptoms?: ReadonlyMap<string, SymptomChoice>;
};

const keepMapKeys = <V>(map: ReadonlyMap<string, V>, keys: ReadonlySet<string>): ReadonlyMap<string, V> =>
  [...map.keys()].every((k) => keys.has(k)) ? map : new Map([...map].filter(([k]) => keys.has(k)));

/**
 * Card state only for the keys of the current parts, so a removal never
 * outlives the text it belonged to. A map or set with nothing to drop comes
 * back as the same object, so applying this while rendering can't loop.
 */
export const pruneCardState = (
  parts: readonly QuickEntryPart[],
  { chosen, removed, errors, symptoms }: QuickEntryCardState,
): QuickEntryCardState => {
  const keys = new Set(parts.map((part, i) => partKey(i, part)));
  return {
    chosen: keepMapKeys(chosen, keys),
    removed: [...removed].every((k) => keys.has(k))
      ? removed
      : new Set([...removed].filter((k) => keys.has(k))),
    errors: keepMapKeys(errors, keys),
    ...(symptoms && { symptoms: keepMapKeys(symptoms, keys) }),
  };
};

type Place = { start: number; end: number };

/**
 * Where each part stands in the line, from its first word to its last: one put together from words that stood
 * apart holds what is between them. Null where its words aren't the line's.
 */
export const placesOf = (text: string, parts: readonly QuickEntryPart[]): (Place | null)[] => {
  let from = 0;
  return parts.map((part) => {
    const whole = text.indexOf(part.text, from);
    let place: Place | null = whole < 0 ? null : { start: whole, end: whole + part.text.length };
    if (!place) {
      let at = from;
      for (const word of part.text.split(/[\s,;]+/).filter(Boolean)) {
        const found = text.indexOf(word, at);
        if (found < 0) return null;
        at = found + word.length;
        place = { start: place?.start ?? found, end: at };
      }
    }
    if (place) from = place.end;
    return place;
  });
};

const shared = (a: Place, b: Place) => Math.min(a.end, b.end) - Math.max(a.start, b.start);

/**
 * The line with the words from `start` up to `end` rewritten as `said`, and its cards as the person left them. The
 * line read again may join parts that stood apart, so the words of a card taken away go from the line with it. A
 * card made another kind stays that kind, found by its place.
 */
export const rewriteLine = (
  { text, parts, state }: { text: string; parts: readonly QuickEntryPart[]; state: QuickEntryCardState },
  { start, end, said }: Place & { said: string },
  read: (line: string) => readonly QuickEntryPart[],
) => {
  const places = placesOf(text, parts);
  const isRemoved = parts.map((part, i) => state.removed.has(partKey(i, part)));
  const edits = [{ start, end, said }];
  places.forEach((place, i) => {
    if (!place || !isRemoved[i]) return;
    if (place.start < end && place.end > start) {
      // "a half, metformin at 8": what stands after the half's own comma was taken away with it.
      if (place.end > end && /^\s*[,;]/.test(text.slice(end)))
        edits.push({ start: end, end: place.end, said: "" });
      return;
    }
    if (places.some((other, k) => other && !isRemoved[k] && shared(place, other) > 0)) return;
    // With what joined it to the rest: the word or mark before it, or after the line's first.
    const before = text.slice(0, place.start);
    const joined = /(?:\s*(?:[;,.\n&+]|\b(?:and|then|plus)\b))*\s*$/i.exec(before)![0].length;
    const isFirst = joined === before.length;
    const after = isFirst
      ? /^(?:\s*(?:[;,.\n&+]|\b(?:and|then|plus)\b))*\s*/i.exec(text.slice(place.end))![0].length
      : 0;
    edits.push({ start: place.start - joined, end: place.end + after, said: "" });
  });
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  let next = "";
  let at = 0;
  let own = { start: 0, end: 0 };
  /** Where a place in the old line stands in the new one. */
  const moves: { from: number; by: number }[] = [];
  for (const edit of edits) {
    // Two cards taken away side by side share the mark between them.
    const cut = Math.max(edit.start, at);
    next += text.slice(at, cut);
    if (edit.start === start && edit.said) own = { start: next.length, end: next.length + said.length };
    next += edit.said;
    at = Math.max(edit.end, cut);
    moves.push({ from: at, by: next.length - at });
  }
  next += text.slice(at);
  const to = (place: number) => place + (moves.filter(({ from }) => from <= place).at(-1)?.by ?? 0);

  const nextParts = read(next);
  const nextPlaces = placesOf(next, nextParts);
  const chosen = new Map<string, number>();
  const removed = new Set<string>();
  const symptoms = new Map<string, SymptomChoice>();
  nextParts.forEach((part, i) => {
    const place = nextPlaces[i];
    let from = -1;
    let most = 0;
    places.forEach((was, k) => {
      if (!place || !was) return;
      // The number is its own part's; the half's words said after it are no part's any more.
      const isOwn = was.start <= start && start < was.end;
      const now = isOwn
        ? { start: to(was.start), end: Math.max(own.end, to(was.end)) }
        : { start: was.start < end && was.end > start ? own.end : to(was.start), end: to(was.end) };
      const length = shared(place, now);
      if (length > most) [most, from] = [length, k];
    });
    const old = parts[from];
    if (!old) return;
    const [was, now] = [partKey(from, old), partKey(i, part)];
    const isSame = old.text === part.text;
    if (isSame && isRemoved[from]) removed.add(now);
    const picked = state.chosen.get(was);
    if (picked !== undefined) {
      const kind = old.readings[picked]?.kind;
      const index = isSame ? picked : part.readings.findIndex((reading) => reading.kind === kind);
      if (index >= 0) chosen.set(now, index);
    }
    const answer = isSame && state.symptoms?.get(was);
    if (answer) symptoms.set(now, answer);
  });
  return { text: next, chosen, removed, symptoms };
};

/**
 * Every card's actions, in order, with the card each came from (for a
 * refusal's message). A med time an earlier card already gives
 * (`givenEarlier`) writes nothing, so it's left out.
 */
export const cardActions = (cards: readonly QuickEntryCard[]) =>
  cards.flatMap((card) =>
    card.givenEarlier
      ? []
      : card.reading.actions.map((action) => ({
          action,
          key: card.key,
          ...(card.reading.typedTime && { typedTime: true as const }),
        })),
  );

/** Whether a card waits on something: a blocking message (a symptom's default doesn't wait). */
const waits = (card: QuickEntryCard) => card.blocking.length > 0;

/** Whether the cards can be saved: at least one, and none blocked. */
export const canSaveCards = (cards: readonly QuickEntryCard[]) =>
  cards.length > 0 && cards.every((c) => !waits(c));

/** "Saved 3 entries", "Saved 1 entry", "Saved 1 todo", "Saved 2 entries and 1 todo". */
export const savedText = (count: number, todos = 0, words: Words = ENGLISH) => {
  const t = words.of(jot);
  const entries = count - todos;
  if (!todos) return t("saved.entries", { count });
  if (!entries) return t("saved.todos", { count: todos });
  const both = `${entries === 1 ? "one" : "many"}${todos === 1 ? "One" : "Many"}` as const;
  return t(`saved.both.${both}`, { entries, todos });
};

/**
 * What the cards say, for screen readers: "2 cards: Vital, BP 130/85 mmHg; Dose, Metformin 500 mg".
 * Each card's notices follow its title, in the order shown.
 */
export const cardsAnnouncement = (
  cards: readonly QuickEntryCard[],
  titleOf: (r: QuickEntryReading, card: QuickEntryCard) => string,
  words: Words = ENGLISH,
) => {
  const t = words.of(jot);
  return cards.length
    ? t("card.announce", {
        count: cards.length,
        cards: cards
          .map((c) =>
            [
              c.reading.label,
              titleOf(c.reading, c),
              ...c.notices,
              ...(waits(c) ? [t("card.cantSaveYet")] : []),
            ].join(", "),
          )
          .join("; "),
      })
    : "";
};

// ---------------------------------------------------------------------------
// Edit: the usual sheet, filled in
// ---------------------------------------------------------------------------

/**
 * Where Edit takes a card: symptoms and vitals to the add sheet, doses to
 * the Dose sheet on that medication (a pass's Given all to the Dose sheet on
 * the pass), each filled in through history state
 * (and coming back to the timeline on close). A todo opens the add-todo
 * sheet, filled in the same way (closing comes back). Notes, events and lab results
 * have no sheet: their page is where they're written, so Edit saves the
 * card and opens it.
 */
export const editTarget = (
  action: AssistantAction,
  groupId: string,
  search?: string,
  /** The line couldn't tell the amount: the Dose sheet starts empty, not on the usual dose. */
  asksAmount = false,
): { to: string; state: Record<string, unknown> } | "saveAndOpen" => {
  const state = (draft: EntryDraft | DoseDraft) => ({ ...SHEET_LINK_STATE, ...draftState(draft) });
  switch (action.type) {
    case "logVital":
      return {
        to: appUrls.newSheet(groupId, "vital", { type: action.readings[0]?.type, search }),
        state: state({
          kind: "vital",
          details: { readings: action.readings },
          body: action.note ?? null,
          occurredAt: action.occurredAt,
        }),
      };
    case "logSymptom":
      return {
        to: appUrls.newSheet(groupId, "symptom", { search }),
        state: state({
          kind: "symptom",
          details: { name: action.name, severity: action.severity ?? null },
          body: action.note ?? null,
          occurredAt: action.occurredAt,
        }),
      };
    case "logNutrition":
      return {
        to: appUrls.newSheet(groupId, "nutrition", { search }),
        state: state({
          kind: "nutrition",
          details: nutritionDetailsOf(action),
          title: action.title ?? null,
          body: action.note ?? null,
          occurredAt: action.occurredAt,
        }),
      };
    case "logDose":
      return {
        to: appUrls.newDose(groupId, { medicationId: action.medicationId, search }),
        state: state({
          status: action.status,
          amount: asksAmount ? "" : (action.amount ?? null),
          note: action.note ?? null,
          occurredAt: action.occurredAt,
        }),
      };
    case "givePass":
      // The Dose sheet on that pass: its medications one by one, with Given all.
      return {
        to: appUrls.newDose(groupId, { passId: action.passId, search }),
        state: { ...SHEET_LINK_STATE },
      };
    case "addTodo":
      return {
        to: appUrls.newTodo(groupId),
        state: { ...TODO_SHEET_STATE, ...draftState(todoDraftFor(action)) },
      };
    case "addNote":
    case "addEvent":
    case "addLabResults":
      return "saveAndOpen";
  }
};

/**
 * The entry to open after a line saved: its id when the whole line wrote
 * exactly one thing and it's a note, an event or lab results (their pages hold the live
 * document, and the results' form); nothing otherwise (several entries, a vital, a dose, a todo).
 * `saved` is each action's type with the ids it wrote, in order. Pure.
 */
export const openAfterSave = (
  saved: readonly { type: AssistantAction["type"]; ids: readonly string[] }[],
): string | null => {
  const written = saved.filter((s) => s.ids.length > 0);
  const only = written.length === 1 ? written[0]! : null;
  if (!only || only.ids.length !== 1) return null;
  return only.type === "addNote" || only.type === "addEvent" || only.type === "addLabResults"
    ? only.ids[0]!
    : null;
};

/**
 * Whether Save will open an entry's page: the line has a provider event that
 * opens as the draft, or writes one note, event or lab results and nothing else. Known
 * before the write, so the landing can begin in the tap. Not a new
 * medication or provider (its Add sheet isn't an entry's page). Pure.
 */
export const opensEntryPage = (cards: readonly QuickEntryCard[]) => {
  const { draft, rest } = draftCardOf(cards);
  if (draft) return !draft.reading.newItem;
  return openAfterSave(cardActions(rest).map(({ action }) => ({ type: action.type, ids: [""] }))) !== null;
};

/**
 * Whether Save leaves you where you are though the line is a lone note: it's
 * your first in the group (`hasOwnNote` false; null, not known yet, isn't),
 * and the line writes nothing else. Pure.
 */
export const staysPut = (cards: readonly QuickEntryCard[], hasOwnNote: boolean | null) => {
  if (hasOwnNote !== false) return false;
  const { draft, rest } = draftCardOf(cards);
  const [only, ...more] = cardActions(rest);
  return !draft && !more.length && only?.action.type === "addNote";
};

// ---------------------------------------------------------------------------
// The event draft: a provider event opens on the new-event page to finish
// ---------------------------------------------------------------------------

/**
 * Whether a reading is an event with a provider and no text (it can open as
 * the draft). One with a text is written, and opens as any lone event.
 */
export const isDraftReading = (reading: QuickEntryReading) => {
  const [action, ...more] = reading.actions;
  return !more.length && action?.type === "addEvent" && action.providerIds.length > 0 && !action.text;
};

/** What a second new medication or provider in one line says: only one Add sheet can open. */
export const ONE_NEW_ITEM = jot.text.card.oneNewItem;

/**
 * Marks the card that opens to finish (`buildCards` leaves it to this): the
 * first new medication or provider (its Add sheet), else the first event
 * with a provider and no text (the new-event page). Any later new item is blocked (`ONE_NEW_ITEM`).
 */
export const markDraft = (
  cards: QuickEntryCard[],
  { words = ENGLISH }: { words?: Words } = {},
): QuickEntryCard[] => {
  const newItem = cards.findIndex((c) => !!c.reading.newItem);
  const event = cards.findIndex((c) => isDraftReading(c.reading));
  const first = newItem >= 0 ? newItem : event;
  if (first < 0) return cards;
  return cards.map((c, i) =>
    i === first
      ? { ...c, opensDraft: true }
      : c.reading.newItem
        ? { ...c, blocking: [...c.blocking, words.of(jot)("card.oneNewItem")] }
        : c,
  );
};

/**
 * What Save does with a line: the card that opens as the draft (or null),
 * and the rest, written as one batch. Only the first provider event without
 * a text opens; any other is written directly. Pure.
 */
export const draftCardOf = (cards: readonly QuickEntryCard[]) => {
  const draft = cards.find((c) => c.opensDraft) ?? null;
  return { draft, rest: cards.filter((c) => c !== draft) };
};

// ---------------------------------------------------------------------------
// New medications and providers: Save opens the Add sheet filled in
// ---------------------------------------------------------------------------

/**
 * Where a new medication or provider card opens: the Add sheet (over the
 * medication list, or the directory) with the draft in history state, and
 * the sheet's own state, so closing it comes back here. Nothing is written
 * until the sheet saves. Pure.
 */
export const newItemTarget = (
  draft: NewItemDraft,
  groupId: string,
): { to: string; state: Record<string, unknown> } =>
  draft.kind === "medication"
    ? {
        to: appUrls.newMedication(groupId, "list"),
        state: { ...MEDICATION_SHEET_STATE, ...draftState(draft) },
      }
    : {
        to: appUrls.newProvider(groupId, draft.type === "clinician" ? {} : { type: draft.type }),
        state: { ...PROVIDER_SHEET_STATE, ...draftState(draft) },
      };

/** A new item card's line: "Opens Add a medication to finish". */
export const newItemLine = (draft: NewItemDraft, words: Words = ENGLISH) =>
  words.of(jot)(draft.kind === "medication" ? "card.opensAdd.medication" : "card.opensAdd.provider");

/** The draft card's line: "Opens to finish · Dr. Elena Alvarez · Wed, Nov 25". */
export const draftSummary = (providerNames: readonly string[], when: string, words: Words = ENGLISH) =>
  [words.of(jot)("card.opensToFinish"), providerNames.join(", "), when].filter(Boolean).join(" · ");
