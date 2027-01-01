import type { MedicationForm } from "../medications/medication";
import type { ProviderType } from "../providers/provider";

import { MEDICATION_LIMITS } from "../medications/medication";
import { isPracticeType, PROVIDER_LIMITS } from "../providers/provider";
import {
  capitalize,
  joinRaw,
  LEADING,
  medicationParts,
  type Word,
  wordsIn,
} from "../../../domain/medications/medicationWords";
import { SPECIALTY_WORDS } from "../../../domain/providers/specialtyWords";
import { foldSearchText } from "../../../domain/search/search";
import { openingNewItem, vocabularyWord } from "../../../domain/assistant/quickEntryVocabulary";
import { quickEntryKind } from "../../../i18n/en/labels/assistant";
import { medicationForm } from "../../../i18n/en/labels/medications";
import { labelWords } from "../../../i18n/labelWords";
import { ENGLISH, type Words } from "../../../i18n/words";

// Quick entry's new medications and providers: a line opening with "new
// med", "started" (with a strength or form), "add provider" and the like
// (the vocabulary's `newMedication` and `newProvider` rows) is read into what
// the Add sheet starts from. Nothing here is an assistant action: the card's
// Save opens the sheet filled in, and the sheet saves as it always does.
// Pure and client-safe. The reading is English only; the card's words
// (`newItemPreview`) follow the words it's given.

/** What the Add medication sheet starts from. */
export type NewMedicationDraft = {
  kind: "medication";
  name: string;
  strength: string | null;
  form: MedicationForm | null;
  directions: string | null;
};

/** What the Add provider sheet starts from. */
export type NewProviderDraft = {
  kind: "provider";
  type: ProviderType;
  name: string;
  specialty: string | null;
  /** A practice or pharmacy the group has, named after "at" ("at Riverside"). */
  practiceId: string | null;
  phone: string | null;
  address: string | null;
};

export type NewItemDraft = NewMedicationDraft | NewProviderDraft;

/** What the app's lists say of a medicine's name. Left out, no name is known. */
export type NewMedicineNames = {
  /** Whether the lists have it, exactly, and the group doesn't by any of its names. */
  isNew: (name: string) => boolean;
  /** The one listed name a letter or two off, for a name no list has: to show, never to put in its place. */
  near: (name: string) => string | null;
};

/** A practice or pharmacy a new clinician can be "at". */
type Practice = { id: string; name: string; type: ProviderType };

/** "dr kim" → "Dr Kim"; a name typed with capitals stays as typed. */
const titleCase = (text: string) =>
  text === text.toLowerCase()
    ? text.replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
    : text;

const clip = (text: string, max: number) => (text.length <= max ? text : text.slice(0, max).trimEnd());
const orNull = (text: string, max: number) => (text ? clip(text, max) : null);

// ---------------------------------------------------------------------------
// Medications
// ---------------------------------------------------------------------------

/** "lisinopril 10 mg tablet once daily": its name, strength, form, and the rest as directions. */
const readMedication = (words: readonly Word[]): NewMedicationDraft => {
  const { name, strength, form, rest } = medicationParts(words);
  return {
    kind: "medication",
    name: clip(name, MEDICATION_LIMITS.name),
    strength,
    form,
    directions: orNull(rest, MEDICATION_LIMITS.directions),
  };
};

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------

/** Specialties typed after a name ("Dr Kim cardiology"), one or two words. */
const SPECIALTIES = SPECIALTY_WORDS.map((phrase) => phrase.split(" "));

/** Words in a name that make it a place, not a person. */
const PRACTICE_WORDS = new Set([
  "clinic",
  "hospital",
  "center",
  "centre",
  "practice",
  "medical",
  "dialysis",
  "imaging",
  "associates",
]);
const PHARMACY_WORDS = new Set(["pharmacy", "drugstore"]);
/** Words in a name that make it a lab, ahead of the practice words ("Example Medical Lab"). */
const LAB_WORDS = new Set(["lab", "labs", "laboratory"]);

const PHONE_PART = /^\+?[\d(][\d().+-]*$/;
const digits = (text: string) => text.replace(/\D/g, "").length;
/** A street number: "12", "400a" (not a phone's digits). */
const STREET_NUMBER = /^\d{1,6}[a-z]?$/;

const foldWords = (text: string) => foldSearchText(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** The group's practice, pharmacy or place of no set kind a place names: its whole name, or its name's start ("Riverside"). */
const practiceNamed = (place: readonly Word[], practices: readonly Practice[]) => {
  const said = place.map((w) => w.w).filter(Boolean);
  if (!said.length) return null;
  return (
    practices.find((p) => {
      const name = foldWords(p.name);
      return said.length <= name.length && said.every((w, k) => name[k] === w) && said.join("").length >= 4;
    }) ?? null
  );
};

/** "Dr Kim cardiology 555-0100 at 12 Main St": name, specialty, phone, and a practice or address. */
const readProvider = (words: readonly Word[], practices: readonly Practice[]): NewProviderDraft => {
  const taken = new Set<number>();
  // The phone: a run of digit groups with 7 or more digits.
  let phone: string | null = null;
  for (let i = 0; i < words.length && !phone; i++) {
    let j = i;
    // A comma ends it ("555-0100, 12 Main St").
    while (j < words.length && PHONE_PART.test(words[j]!.lower) && /\d/.test(words[j]!.lower))
      if (/,$/.test(words[j++]!.raw)) break;
    const run = words.slice(i, j);
    if (run.length && digits(run.map((w) => w.lower).join("")) >= 7) {
      phone = clip(joinRaw(run), PROVIDER_LIMITS.phoneNumber);
      for (let k = i; k < j; k++) taken.add(k);
    }
  }
  // A place: after "at", or from a street number on.
  const at = words.findIndex((w, i) => !taken.has(i) && w.w === "at");
  const street = words.findIndex(
    (w, i) => i > 0 && !taken.has(i) && STREET_NUMBER.test(w.lower) && /\p{L}/u.test(words[i + 1]?.w ?? ""),
  );
  const placeFrom = at >= 0 ? at : street;
  const place: Word[] = [];
  if (placeFrom >= 0)
    words.forEach((w, i) => {
      if (i < placeFrom || taken.has(i)) return;
      taken.add(i);
      if (i !== at) place.push(w);
    });
  // A specialty phrase among the words left.
  let specialty: string | null = null;
  for (let i = 0; i < words.length && !specialty; i++) {
    const found = SPECIALTIES.find((s) => s.every((w, k) => !taken.has(i + k) && words[i + k]?.w === w));
    if (found && i > 0) {
      specialty = capitalize(joinRaw(words.slice(i, i + found.length)));
      found.forEach((_, k) => taken.add(i + k));
    }
  }
  // The name: the words up to the first field, or to a comma ("Dr Kim, heart doctor").
  const name: Word[] = [];
  let i = 0;
  for (; i < words.length && !taken.has(i); i++) {
    if (!name.length && LEADING.has(words[i]!.w)) continue;
    name.push(words[i]!);
    if (/,$/.test(words[i]!.raw)) {
      i++;
      break;
    }
  }
  // With no specialty named, what's left before the next field is one ("Dr Kim, heart doctor, 555-0100").
  if (!specialty) {
    const rest: Word[] = [];
    for (; i < words.length && !taken.has(i); i++) rest.push(words[i]!);
    if (rest.length) specialty = capitalize(joinRaw(rest));
  }
  const nameText = titleCase(joinRaw(name));
  const nameWords = name.map((w) => w.w);
  const type: ProviderType = nameWords.some((w) => PHARMACY_WORDS.has(w))
    ? "pharmacy"
    : nameWords.some((w) => LAB_WORDS.has(w))
      ? "lab"
      : nameWords.some((w) => PRACTICE_WORDS.has(w))
        ? "practice"
        : "clinician";
  const practice = type === "clinician" ? practiceNamed(place, practices) : null;
  return {
    kind: "provider",
    type,
    name: clip(nameText, PROVIDER_LIMITS.name),
    specialty: specialty && clip(specialty, PROVIDER_LIMITS.specialty),
    practiceId: practice?.id ?? null,
    phone,
    address: practice ? null : orNull(joinRaw(place), PROVIDER_LIMITS.address),
  };
};

// ---------------------------------------------------------------------------
// The line
// ---------------------------------------------------------------------------

/** Words that open how often a medicine is taken: after a listed name they are its directions. */
const HOW_OFTEN =
  /^(?:once|twice|(?:\d+|two|three|four) ?(?:x|times)|daily|nightly|weekly|every|each|at (?:bedtime|night)|in the (?:morning|evening)|as needed|prn|bid|tid|qid|qhs)\b/i;
/** "started on eliquis", "started taking metformin": no part of the name. */
const AFTER_STARTED = new Set(["on", "taking"]);

/** A listed name the group doesn't have, with nothing after it but how often ("metformin twice a day"); else as read. */
const readListed = (words: readonly Word[], names: NewMedicineNames | undefined) => {
  const draft = readMedication(words);
  if (!names || names.isNew(draft.name)) return { draft, isNew: !!names };
  for (const count of [3, 2, 1]) {
    const directions = joinRaw(words.slice(count));
    const name = capitalize(joinRaw(words.slice(0, count)));
    if (draft.strength || draft.form || !HOW_OFTEN.test(directions) || !names.isNew(name)) continue;
    return {
      draft: { ...draft, name, directions: orNull(directions, MEDICATION_LIMITS.directions) },
      isNew: true,
    };
  }
  return { draft, isNew: false };
};

/** How sure a reading of a new item is: above a loose name match's dose or note. */
const NEW_ITEM_CONFIDENCE = 0.97;
/** "started metformin" with no strength or form may be something else started: offered, not first. */
const STARTED_ALONE_CONFIDENCE = 0.35;
/** "metformin 500 mg twice a day" says no act: just above the repeating todo its "daily" makes. */
const LISTED_ALONE_CONFIDENCE = 0.86;

/**
 * A whole line that is a listed medicine the group doesn't have, its strength, its form and how often, and nothing
 * else: a medication to add. First with a strength or directions; by its name alone, or with an amount that may
 * be a dose ("insulin 10 units"), only offered. Pure.
 */
export const readListedMedicine = (
  text: string,
  names: NewMedicineNames,
): { draft: NewMedicationDraft; confidence: number } | null => {
  const { draft, isNew } = readListed(wordsIn(text), names);
  if (!isNew || (draft.directions && !HOW_OFTEN.test(draft.directions))) return null;
  const isSure = !!draft.directions || (!!draft.strength && /^[\d.]+ (?:mg|mcg|g)$/.test(draft.strength));
  return { draft, confidence: isSure ? LISTED_ALONE_CONFIDENCE : STARTED_ALONE_CONFIDENCE };
};

/**
 * The new medication or provider a part asks for, when it opens with one of
 * the vocabulary's new-item phrases, with how sure that is; null otherwise.
 * "started" needs a medication's name after it, and ranks first only with a
 * strength or a form ("started lisinopril 10 mg"), or a name `names` has. `near`: a listed name its own,
 * which no list has, is a letter or two off. Pure.
 */
export const readNewItem = (
  text: string,
  practices: readonly Practice[],
  names?: NewMedicineNames,
): { draft: NewItemDraft; confidence: number; near?: string | null } | null => {
  const words = wordsIn(text);
  const opening = openingNewItem(words.map((w) => w.w));
  if (!opening) return null;
  const rest = words.slice(opening.used.length);
  if (opening.entry.role === "newProvider")
    return {
      draft: readProvider(
        rest,
        practices.filter((p) => isPracticeType(p.type) || p.type === "place"),
      ),
      confidence: NEW_ITEM_CONFIDENCE,
    };
  const said = opening.entry.wholeLine || !AFTER_STARTED.has(rest[0]?.w ?? "") ? rest : rest.slice(1);
  const { draft, isNew } = readListed(said, names);
  const near = !isNew && draft.name ? names?.near(draft.name) : null;
  if (opening.entry.wholeLine) return { draft, confidence: NEW_ITEM_CONFIDENCE, near };
  if (!draft.name) return null;
  const isSure = isNew || draft.strength || draft.form;
  return { draft, confidence: isSure ? NEW_ITEM_CONFIDENCE : STARTED_ALONE_CONFIDENCE, near };
};

/** Whether a line opens with a phrase that keeps it whole ("add provider Dr Kim, cardiology"). */
export const keepsNewItemLine = (line: string) =>
  !!openingNewItem(line.split(/\s+/).slice(0, 4).map(vocabularyWord))?.entry.wholeLine;

/**
 * A new item card's wording: its name ("Lisinopril", or "New medication"
 * with none), and what else the sheet will start with ("10 mg · Tablet ·
 * once daily"; "Cardiology · 555-0100"). `practiceName` names a practice it's
 * at. Quick entry's cards (in the screen's `words`) and the connector's
 * add_provider (in English) answer with it.
 */
export const newItemPreview = (
  draft: NewItemDraft,
  practiceName?: (id: string) => string | undefined,
  words: Words = ENGLISH,
): { title: string; detail: string | null; when: string } => {
  const parts =
    draft.kind === "medication"
      ? [draft.strength, draft.form && labelWords({ medicationForm }, draft.form, words), draft.directions]
      : [draft.specialty, draft.practiceId && practiceName?.(draft.practiceId), draft.phone, draft.address];
  return {
    title: draft.name || labelWords({ quickEntryKind }, draft.kind, words),
    detail: parts.filter(Boolean).join(" · ") || null,
    when: "",
  };
};
