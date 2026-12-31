import type { Words } from "@caretook/data/i18n";
import type {
  MedicationContent,
  TitledMedication,
  MedicationStatus,
  MedicationType,
  ProviderPhone,
  ProviderType,
  SchedulePass,
} from "@caretook/data/schema";

import { formatDate, ingredientsText, medicationTitle, scheduleText } from "@caretook/data/schema";
import { dateTimeFormat, MEDICATION_TYPE_GROUPS } from "@caretook/data/domain";
import { ENGLISH, labelWords, medicationPrint } from "@caretook/data/i18n";
import { medicationForm, medicationStatus, stopReason } from "@caretook/data/labels/medications";
import { medicationTypeGroup } from "@caretook/data/labels/medicationTypes";
import { byNameIn, collatorOf } from "../collator";

// The printable medication sheet's view model: what the print page shows, in
// the order it shows it. Pure: no React or database here; web:unit tests it,
// and the print page renders it from the device's local copy (so it works
// offline). Imports are relative so web:unit can load it without Vite.

/** How long a stopped medication stays on the sheet, in calendar days. */
export const RECENTLY_STOPPED_DAYS = 90;

export type PrintRecipient = {
  name: string;
  preferredName?: string | null;
  /** "YYYY-MM-DD", or null when it isn't recorded. */
  dateOfBirth: string | null;
  /** The recipient's IANA zone: the day printed is the recipient's day. */
  timeZone: string | null;
};

export type PrintMedicationInput = Pick<
  MedicationContent,
  | "form"
  | "dose"
  | "directions"
  | "reason"
  | "schedule"
  | "status"
  | "startedOn"
  | "stoppedOn"
  | "stopReason"
  | "stopNote"
  | "prescriberId"
  | "pharmacyId"
> &
  TitledMedication & {
    id: string;
    /** Missing reads as not set. */ type?: MedicationType | null;
    deletedAt?: string | null;
  };

export type PrintProviderInput = {
  id: string;
  type: ProviderType;
  name: string;
  phones: ProviderPhone[];
  deletedAt?: string | null;
};

export type PrintCurrentRow = {
  id: string;
  /** The medication itself, for its shared display (`MedicationCard`) where the sheet shows it as a card. */
  medication: TitledMedication & { id: string; type?: MedicationType | null };
  /** "Lisinopril 10 mg". */
  title: string;
  /** "Acetaminophen 325 mg, Guaifenesin 200 mg · Amounts per 15 mL": every one. Null for a plain medication. */
  ingredients: string | null;
  form: string | null;
  dose: string | null;
  directions: string | null;
  /** "Morning and Evening", "Morning (1000 mg) and 14:00", "As needed, up to 4 in 24 hours". */
  schedule: string;
  reason: string | null;
  prescriber: string | null;
  /** "Jul 21, 2026", or null. */
  started: string | null;
};

export type PrintTypeGroup = {
  /** Null for the medications with no type. */
  type: MedicationType | null;
  /** "Prescriptions", "Supplements", "Type not set". */
  heading: string;
  rows: PrintCurrentRow[];
};

export type PrintStoppedRow = {
  id: string;
  title: string;
  ingredients: string | null;
  status: Exclude<MedicationStatus, "current">;
  /** "Completed", "Discontinued". */
  statusLabel: string;
  /** "Nov 4, 2026". */
  stopped: string;
  /** "Side effects: dry mouth, confusion", or null (a completed course). */
  why: string | null;
};

export type PrintContact = {
  id: string;
  name: string;
  /** "Prescriber", "Pharmacy" or "Prescriber and pharmacy", in the sheet's language. */
  role: string;
  /** The provider's first phone, or null when there is none. */
  phone: ProviderPhone | null;
};

export type PrintSheet = {
  recipient: {
    /** "Edith Marlowe (Grandma Edie)" when a preferred name differs, else the name. */
    name: string;
    /** "Mar 14, 1941", or null. */
    dateOfBirth: string | null;
  };
  groupName: string;
  /** The recipient's day when printed: "Nov 18, 2026". */
  printedOn: string;
  /** Current medications, grouped by type: a group for each type that has any, Type not set last. */
  currentGroups: PrintTypeGroup[];
  /** The same rows, flat, in group order. */
  current: PrintCurrentRow[];
  stopped: PrintStoppedRow[];
  contacts: PrintContact[];
};

const blank = (value: string | null | undefined) => (value?.trim() ? value.trim() : null);

/** Whether `timeZone` is a zone this device knows. */
export const isZone = (timeZone: string | null | undefined): timeZone is string => {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
};

/** The calendar day ("YYYY-MM-DD") it is in `timeZone` (the device's when it's missing or unknown). */
export const dayIn = (now: Date, timeZone: string | null | undefined) => {
  const parts = Object.fromEntries(
    dateTimeFormat("en-US", {
      ...(isZone(timeZone) ? { timeZone } : {}),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
};

/** `day` ("YYYY-MM-DD") moved by `days` calendar days. */
export const addDays = (day: string, days: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const recipientName = ({ name, preferredName }: PrintRecipient, words: Words) => {
  const preferred = blank(preferredName);
  const full = blank(name) ?? "";
  if (!preferred || collatorOf(words).compare(preferred, full) === 0) return full || preferred || "";
  return full ? words.of(medicationPrint)("sheet.preferred", { name: full, preferred }) : preferred;
};

/**
 * The sheet for a group's medications:
 *
 * - current medications, grouped by type (Prescription, Over the counter,
 *   Supplement, Other, then none; empty groups left out), each by name;
 * - medications completed or discontinued in the last 90 days (the stop day
 *   on or after the recipient's today less 90), most recently stopped first;
 * - every prescriber and pharmacy those name, once each (a provider that is
 *   both says so), prescribers then pharmacies, each by name, with its first
 *   phone. A provider deleted since keeps its name in the table but isn't
 *   listed to call.
 *
 * Deleted medications are left out. `words` is the language it's written in
 * (English unless given); `locale` is for tests, and beats the words' own.
 */
export const printSheet = ({
  recipient,
  groupName = "",
  medications,
  providers,
  passes = [],
  now,
  locale: givenLocale,
  words = ENGLISH,
}: {
  recipient: PrintRecipient | null;
  groupName?: string;
  medications: readonly PrintMedicationInput[];
  providers: readonly PrintProviderInput[];
  /** The group's passes, deleted ones too: schedules read by pass name. */
  passes?: readonly SchedulePass[];
  now: Date;
  locale?: string;
  words?: Words;
}): PrintSheet => {
  const t = words.of(medicationPrint);
  const byName = byNameIn(collatorOf(words));
  const locale = givenLocale ?? words.locale;
  const today = dayIn(now, recipient?.timeZone);
  const cutoff = addDays(today, -RECENTLY_STOPPED_DAYS);
  const live = medications.filter((m) => !m.deletedAt);
  const providerById = new Map(providers.map((p) => [p.id, p]));
  const nameOf = (id: string | null) => (id ? (providerById.get(id)?.name ?? null) : null);

  const currentLive = live.filter((m) => m.status === "current");
  const currentMeds = MEDICATION_TYPE_GROUPS.flatMap((type) =>
    currentLive.filter((m) => (m.type ?? null) === type).sort(byName),
  );
  const stoppedMeds = live
    .filter(
      (m): m is PrintMedicationInput & { status: "completed" | "discontinued"; stoppedOn: string } =>
        m.status !== "current" && !!m.stoppedOn && m.stoppedOn >= cutoff,
    )
    .sort((a, b) => (a.stoppedOn < b.stoppedOn ? 1 : a.stoppedOn > b.stoppedOn ? -1 : byName(a, b)));

  const currentRows = new Map<string, PrintCurrentRow>();
  for (const m of currentMeds)
    currentRows.set(m.id, {
      id: m.id,
      medication: m,
      title: medicationTitle(m, { bare: true }),
      ingredients: ingredientsText({ name: m.name, ingredients: m.ingredients ?? null }, words),
      form: m.form ? labelWords({ medicationForm }, m.form, words) : null,
      dose: blank(m.dose),
      directions: blank(m.directions),
      schedule: scheduleText(m.schedule, passes, m.dose, words),
      reason: blank(m.reason),
      prescriber: nameOf(m.prescriberId),
      started: m.startedOn ? formatDate(m.startedOn, locale) : null,
    });
  const currentGroups: PrintTypeGroup[] = MEDICATION_TYPE_GROUPS.flatMap((type) => {
    const rows = currentMeds
      .filter((m) => (m.type ?? null) === type)
      .map((m) => currentRows.get(m.id) as PrintCurrentRow);
    return rows.length
      ? [
          {
            type,
            heading: type ? labelWords({ medicationTypeGroup }, type, words) : t("sheet.typeNotSet"),
            rows,
          },
        ]
      : [];
  });
  const current = currentGroups.flatMap((g) => g.rows);

  const stopped: PrintStoppedRow[] = stoppedMeds.map((m) => {
    const reason =
      m.status === "discontinued" && m.stopReason ? labelWords({ stopReason }, m.stopReason, words) : null;
    const note = blank(m.stopNote);
    return {
      id: m.id,
      title: medicationTitle(m, { bare: true }),
      ingredients: ingredientsText({ name: m.name, ingredients: m.ingredients ?? null }, words),
      status: m.status,
      statusLabel: labelWords({ medicationStatus }, m.status, words),
      stopped: formatDate(m.stoppedOn, locale),
      why: reason && note ? t("sheet.stopWhy", { reason, note }) : (reason ?? note),
    };
  });

  // Who to call: every prescriber and pharmacy on the sheet, once.
  const roles = new Map<string, { prescriber: boolean; pharmacy: boolean }>();
  const mark = (id: string | null, role: "prescriber" | "pharmacy") => {
    if (!id) return;
    const seen = roles.get(id) ?? { prescriber: false, pharmacy: false };
    seen[role] = true;
    roles.set(id, seen);
  };
  for (const m of [...currentMeds, ...stoppedMeds]) {
    mark(m.prescriberId, "prescriber");
    mark(m.pharmacyId, "pharmacy");
  }
  const contacts = [...roles]
    .flatMap(([id, role]): (PrintContact & { pharmacyOnly: boolean })[] => {
      const provider = providerById.get(id);
      if (!provider || provider.deletedAt) return [];
      const label =
        role.prescriber && role.pharmacy
          ? t("list.contacts.both")
          : role.prescriber
            ? t("list.contacts.prescriber")
            : t("list.contacts.pharmacy");
      const phone = provider.phones.find((p) => blank(p.number)) ?? null;
      return [{ id, name: provider.name, role: label, phone, pharmacyOnly: !role.prescriber }];
    })
    .sort((a, b) => Number(a.pharmacyOnly) - Number(b.pharmacyOnly) || byName(a, b))
    .map(({ pharmacyOnly: _pharmacyOnly, ...contact }) => contact);

  return {
    recipient: {
      name: recipient ? recipientName(recipient, words) : "",
      dateOfBirth: recipient?.dateOfBirth ? formatDate(recipient.dateOfBirth, locale) : null,
    },
    groupName,
    printedOn: formatDate(today, locale),
    currentGroups,
    current,
    stopped,
    contacts,
  };
};
