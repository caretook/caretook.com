import type { Words } from "@caretook/data/i18n";
import type {
  ContactPhone,
  InsurancePlan,
  MedicationContent,
  OutsideContact,
  ProviderPhone,
  ProviderStatus,
  ProviderType,
  SchedulePass,
} from "@caretook/data/schema";
import type { AllergyLike, AllergyState } from "~/lib/medications/allergies";
import type { ConditionLike, ConditionState } from "~/lib/profiles/conditions";
import type { EmergencyMemberRow } from "~/lib/profiles/emergencyList";
import type { BasicLine } from "~/lib/profiles/recipientDisplay";

import { allergySummary, allergyText } from "~/lib/medications/allergies";
import { conditionText } from "~/lib/profiles/conditions";
import { emergencyEntries } from "~/lib/profiles/emergencyList";
import { plansByRank, planTitle } from "~/lib/profiles/recipientDetails";
import { ageText, basicLines, birthdayText } from "~/lib/profiles/recipientDisplay";
import { activeWords } from "~/lib/i18n/useWords";
import { formatDate, medicationTitle, scheduleText } from "@caretook/data/schema";
import { dayInZone } from "@caretook/data/domain";
import { emergencySheet as sheetText, labelWords, medicationPrint, profile } from "@caretook/data/i18n";
import { insuranceRank } from "@caretook/data/labels/profiles";
import { providerType } from "@caretook/data/labels/providers";

// The printable emergency sheet's view model: what
// `profile/print` shows, in the order it shows it. Pure: no React or database
// here; web:unit tests it, and the page renders it from the device's local
// copy (so it opens and prints offline). Imports are relative so web:unit can
// load it without Vite.

export type EmergencyRecipientInput = {
  name: string;
  preferredName?: string | null;
  /** "YYYY-MM-DD", or null when it isn't recorded. */
  dateOfBirth: string | null;
  /** The recipient's IANA zone: the age and the day printed are the recipient's. */
  timeZone: string | null;
  codeStatus: string | null;
  bloodType: string | null;
  primaryLanguage: string | null;
  pronouns: string | null;
  /** The note for helpers. */
  notes: string | null;
};

export type EmergencyDetailsInput = {
  phones: readonly ContactPhone[];
  address: string | null;
  insurance: readonly InsurancePlan[];
  outsideContacts: readonly OutsideContact[];
};

export type EmergencyMedicationInput = Pick<
  MedicationContent,
  "name" | "strength" | "dose" | "directions" | "schedule" | "status" | "pharmacyId"
> & { id: string; deletedAt?: string | null };

export type EmergencyProviderInput = {
  id: string;
  type: ProviderType;
  name: string;
  specialty?: string | null;
  phones: readonly ProviderPhone[];
  isPrimary: boolean;
  status: ProviderStatus;
  deletedAt?: string | null;
};

/** The recipient's allergies, as `allergyState` gives them (on file, "No known allergies", or not recorded). */
export type EmergencyAllergiesInput = AllergyState<AllergyLike>;

/** The recipient's conditions, as `conditionState` gives them (on file, "No known conditions", or not recorded). */
export type EmergencyConditionsInput = ConditionState<ConditionLike>;

export type SheetPhone = { label: string | null; number: string };

export type EmergencySection =
  | { id: "basics"; title: string; lines: BasicLine[] }
  | { id: "note"; title: string; text: string }
  | { id: "contact"; title: string; address: string | null; phones: SheetPhone[] }
  | {
      id: "insurance";
      title: string;
      plans: {
        id: string;
        /** "Primary", "Secondary", "Other". */
        rank: string;
        /** "Medicare · Part A and B". */
        title: string;
        memberId: string;
        groupNumber: string | null;
        phone: string | null;
      }[];
    }
  | {
      id: "emergency";
      title: string;
      contacts: {
        key: string;
        /** 1, 2, 3…: first to call first. */
        position: number;
        name: string;
        relationship: string | null;
        isPrimary: boolean;
        phones: SheetPhone[];
      }[];
    }
  | {
      id: "medications";
      title: string;
      medications: {
        id: string;
        /** "Lisinopril 10 mg". */
        title: string;
        /** "1 tablet · 8:00 and 20:00". */
        howTaken: string;
        directions: string | null;
      }[];
    }
  | {
      id: "allergies";
      title: string;
      /** Each allergy on file, as the printed medication sheets word it: "Penicillin (hives, severe)". */
      allergies: { id: string; text: string; severe: boolean }[];
      /** With none on file: "No known allergies" or "Allergies not recorded", so a blank is never read as none. */
      empty: string | null;
    }
  | {
      id: "conditions";
      title: string;
      /** Each active condition, as `conditionText` words it: "Type 2 diabetes (since 2015; diet-controlled)". */
      conditions: { id: string; text: string }[];
      /** "No known conditions" when that's recorded and none is on file. */
      empty: string | null;
    }
  | {
      id: "careTeam";
      title: string;
      providers: {
        id: string;
        name: string;
        /** The specialty, else the type ("Pharmacy", "Practice"). */
        role: string;
        phone: SheetPhone | null;
      }[];
    };

export type EmergencySectionId = EmergencySection["id"];

/** The sections' order on the sheet. */
export const EMERGENCY_SECTION_ORDER: readonly EmergencySectionId[] = [
  "basics",
  "note",
  "contact",
  "insurance",
  "emergency",
  "medications",
  "allergies",
  "conditions",
  "careTeam",
];

export type EmergencySheet = {
  recipient: {
    /** "Edith Example (Grandma Edie)" when a preferred name differs, else the name. */
    name: string;
    /** "March 14, 1941", or null. */
    born: string | null;
    /** "Age 85" on the recipient's day, or null. */
    age: string | null;
  };
  /** The recipient's day when printed: "Nov 18, 2026". */
  printedOn: string;
  /** Only the sections with something in them, in `EMERGENCY_SECTION_ORDER`. */
  sections: EmergencySection[];
};

const collators = new Map<string, Intl.Collator>();
/** Names sort by the language's own rules. */
const collatorFor = ({ language, locale }: Words) => {
  const key = locale ?? language;
  let collator = collators.get(key);
  if (!collator)
    collators.set(key, (collator = new Intl.Collator(key, { sensitivity: "base", numeric: true })));
  return collator;
};
const byNameIn =
  (collator: Intl.Collator) => (a: { name: string; id: string }, b: { name: string; id: string }) =>
    collator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

const blank = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

const sheetPhone = (phone: { label?: string | null; number: string }): SheetPhone | null => {
  const number = phone.number.trim();
  return number ? { label: blank(phone.label), number } : null;
};
const sheetPhones = (phones: readonly { label?: string | null; number: string }[]) =>
  phones.flatMap((p) => sheetPhone(p) ?? []);

const recipientName = ({ name, preferredName }: EmergencyRecipientInput, words: Words) => {
  const preferred = blank(preferredName);
  const full = blank(name) ?? "";
  if (!preferred || collatorFor(words).compare(preferred, full) === 0) return full || preferred || "";
  return full ? words.of(medicationPrint)("sheet.preferred", { name: full, preferred }) : preferred;
};

const todayIn = (now: Date, timeZone: string | null | undefined) => {
  try {
    return dayInZone(now, timeZone || "UTC");
  } catch {
    return dayInZone(now, "UTC");
  }
};

/**
 * The care team: current, not deleted providers marked primary (clinicians,
 * practices and other contacts by name, then pharmacies by name); when none
 * of them is a pharmacy, the pharmacies current medications are filled at.
 */
const careTeam = (
  providers: readonly EmergencyProviderInput[],
  medications: readonly EmergencyMedicationInput[],
  words: Words,
) => {
  const byName = byNameIn(collatorFor(words));
  const live = providers.filter((p) => !p.deletedAt && p.status === "current");
  const primary = live.filter((p) => p.isPrimary);
  const team = new Map(primary.map((p) => [p.id, p]));
  if (!primary.some((p) => p.type === "pharmacy")) {
    const filledAt = new Set(medications.flatMap((m) => (m.pharmacyId ? [m.pharmacyId] : [])));
    for (const p of live) if (p.type === "pharmacy" && filledAt.has(p.id)) team.set(p.id, p);
  }
  return [...team.values()]
    .sort((a, b) => Number(a.type === "pharmacy") - Number(b.type === "pharmacy") || byName(a, b))
    .map((p) => ({
      id: p.id,
      name: p.name,
      role: blank(p.specialty) ?? labelWords({ providerType }, p.type, words),
      phone: p.phones.map(sheetPhone).find((x) => x !== null) ?? null,
    }));
};

/**
 * The emergency sheet for a care recipient: the name, birthday and age, the
 * day printed (both on the recipient's own day), then, in order and only
 * when there's something to show:
 *
 * - basics (code status first, blood type, language, pronouns);
 * - the note for helpers;
 * - address and phones;
 * - insurance, by rank;
 * - emergency contacts in the group's one order across members and outside
 *   contacts, the primary contact marked;
 * - current medications (not completed, discontinued or deleted) by name,
 *   with dose and schedule;
 * - allergies, whenever they're given: each one on file (most severe first),
 *   else "No known allergies" or "Allergies not recorded";
 * - conditions: the active ones (active first order, with since and note),
 *   or "No known conditions"; left out when not recorded or all resolved;
 * - the care team: primary providers and the pharmacy, with a phone each.
 *
 * `words` is the language it's written in (the one in use unless given);
 * `locale` is for tests, and beats the words' own for dates.
 */
export const emergencySheet = ({
  recipient,
  details,
  members,
  medications,
  providers,
  allergies,
  conditions,
  passes = [],
  now,
  locale: givenLocale,
  words = activeWords(),
}: {
  recipient: EmergencyRecipientInput | null;
  details: EmergencyDetailsInput;
  members: readonly EmergencyMemberRow[];
  medications: readonly EmergencyMedicationInput[];
  providers: readonly EmergencyProviderInput[];
  /** Null or left out leaves the section out (no recipient to have any). */
  allergies?: EmergencyAllergiesInput | null;
  /** Null or left out leaves the section out, as does "not recorded". */
  conditions?: EmergencyConditionsInput | null;
  /** The group's passes, deleted ones too: schedules read by pass name, as the medication screens do. */
  passes?: readonly SchedulePass[];
  now: Date;
  locale?: string;
  words?: Words;
}): EmergencySheet => {
  const t = words.of(sheetText);
  const locale = givenLocale ?? words.locale;
  const byName = byNameIn(collatorFor(words));
  const zone = recipient?.timeZone ?? null;
  const sections: EmergencySection[] = [];

  const lines = recipient ? basicLines(recipient, words) : [];
  if (lines.length) sections.push({ id: "basics", title: t("sections.basics"), lines });

  const note = blank(recipient?.notes);
  if (note) sections.push({ id: "note", title: t("sections.note"), text: note });

  const address = blank(details.address);
  const phones = sheetPhones(details.phones);
  if (address || phones.length)
    sections.push({ id: "contact", title: t("sections.contact"), address, phones });

  const plans = plansByRank(details.insurance).map((p) => ({
    id: p.id,
    rank: labelWords({ insuranceRank }, p.rank, words),
    title: planTitle(p),
    memberId: p.memberId,
    groupNumber: blank(p.groupNumber),
    phone: blank(p.phone),
  }));
  if (plans.length) sections.push({ id: "insurance", title: t("sections.insurance"), plans });

  const contacts = emergencyEntries(members, details.outsideContacts).map((e, i) => ({
    key: e.key,
    position: i + 1,
    name: e.name,
    relationship: e.relationship,
    isPrimary: e.isPrimary,
    phones: sheetPhones(e.phones),
  }));
  if (contacts.length) sections.push({ id: "emergency", title: t("sections.emergency"), contacts });

  const current = medications.filter((m) => !m.deletedAt && m.status === "current");
  const meds = [...current].sort(byName).map((m) => ({
    id: m.id,
    title: medicationTitle(m),
    howTaken: [blank(m.dose), scheduleText(m.schedule, passes, m.dose, words)].filter(Boolean).join(" · "),
    directions: blank(m.directions),
  }));
  if (meds.length) sections.push({ id: "medications", title: t("sections.medications"), medications: meds });

  if (allergies)
    sections.push({
      id: "allergies",
      title: t("sections.allergies"),
      allergies:
        allergies.kind === "recorded"
          ? allergies.allergies.map((a) => ({
              id: a.id,
              text: allergyText(a, words),
              severe: a.severity === "severe",
            }))
          : [],
      empty: allergies.kind === "recorded" ? null : allergySummary(allergies, words),
    });

  if (conditions?.kind === "none")
    sections.push({
      id: "conditions",
      title: t("sections.conditions"),
      conditions: [],
      empty: words.of(profile)("conditions.none"),
    });
  else if (conditions?.kind === "recorded" && conditions.active.length)
    sections.push({
      id: "conditions",
      title: t("sections.conditions"),
      conditions: conditions.active.map((c) => ({ id: c.id, text: conditionText(c, words) })),
      empty: null,
    });

  const team = careTeam(providers, current, words);
  if (team.length) sections.push({ id: "careTeam", title: t("sections.careTeam"), providers: team });

  return {
    recipient: {
      name: recipient ? recipientName(recipient, words) : "",
      born: recipient?.dateOfBirth ? birthdayText(recipient.dateOfBirth, locale, words.language) : null,
      age: recipient ? ageText(recipient.dateOfBirth, zone, now, words) : null,
    },
    printedOn: formatDate(todayIn(now, zone), locale),
    sections,
  };
};
