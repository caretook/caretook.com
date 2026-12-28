import type { ProposedSchedule, ScannedMedication } from "@caretook/data/domain";
import type { MedicationSchedule, MedicationType } from "@caretook/data/schema";
import type { PickableProvider } from "../providers/providerPicker";
import type { ProviderRole } from "./medicationProviders";

import { readsNoName } from "@caretook/data/domain";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { formString } from "../core/form";
import { fold } from "../providers/providerDirectory";
import { FIELD } from "./medicationFormData";
import { fitsRole } from "./medicationProviders";

// What a scanned label puts in the Add medication form (`MedicationForm`): only
// what the person hasn't filled. A second scan takes the first one's place, so
// no field of one label stands beside another label's. Pure.

/** The form's plain fields a scan fills, each by its posted name. */
const TEXT_FIELDS = {
  name: "name",
  strength: FIELD.strength,
  form: FIELD.form,
  directions: FIELD.directions,
  quantity: FIELD.quantity,
  refillsLeft: FIELD.refillsLeft,
  rxNumber: FIELD.rxNumber,
  lastFilledOn: FIELD.lastFilledOn,
} as const satisfies Partial<Record<keyof ScannedMedication, string>>;
type TextField = keyof typeof TEXT_FIELDS;

/** A picker's choice: a contact there is, or a new one's name, written only on Save. */
export type SuggestedProvider = { id: string | null; newName: string };

/** `doubt`: read, but maybe not right (the scan's own doubt): marked with a "?", never as sure. */
type Filled<Value> = { value: Value; scan: number; doubt?: boolean };
/** By field: what a scan put there, and which scan (a field starts afresh with each). */
export type ScanFill = { [Key in TextField]?: Filled<string> } & {
  /** The name as read when it wasn't sure. */
  nameRead?: ScannedMedication["nameRead"];
  type?: Filled<MedicationType>;
  /** `proposed`: from the directions; else "unknown". */
  /** `doubt`: only near what the directions say. */
  /** `follows`: how many times it has followed the person's own words in the directions since. */
  schedule?: Filled<MedicationSchedule> & { proposed: boolean; follows?: number };
  prescriber?: Filled<SuggestedProvider>;
  pharmacy?: Filled<SuggestedProvider>;
};

/** The longest each may be. One over it is left out: a direction cut short is a wrong direction. */
export const LONGEST: Partial<Record<TextField, number>> = {
  name: MEDICATION_LIMITS.name,
  strength: MEDICATION_LIMITS.strength,
  directions: MEDICATION_LIMITS.directions,
  quantity: MEDICATION_LIMITS.quantity,
  rxNumber: MEDICATION_LIMITS.rxNumber,
};

const textOf = (scan: ScannedMedication, key: TextField) => {
  const value = String(scan[key] ?? "").trim();
  if (value.length > (LONGEST[key] ?? Infinity)) return "";
  return key === "refillsLeft" && Number(value) > MEDICATION_LIMITS.refillsMax ? "" : value;
};

/**
 * A name on no list, as read: filled so, with the nearest offered under it. Not what is no name of its own
 * (`readsNoName`): the name is left empty then, and what was read is shown under it.
 */
export const nameAsRead = ({ nameRead }: Pick<ScannedMedication, "nameRead">) => {
  const read = nameRead?.text ?? "";
  return read.length > (LONGEST.name ?? Infinity) || readsNoName(read) ? "" : read;
};

/** A person's name without title or letters: "Dr. Ana Sample, MD" is the contact "Ana Sample". */
const bareName = (name: string) =>
  fold(name)
    .replace(/^dr\.? /, "")
    .replace(/(?:,? (?:m\.?d|d\.?o|n\.?p|p\.?a|r\.?n|fnp|dds|dmd|dnp|pa-c)\.?)+$/, "")
    .trim();

/** Whether two names are one contact's, their titles and letters aside. */
export const isSamePerson = (a: string, b: string) => bareName(a) !== "" && bareName(a) === bareName(b);

/** The group's contact of that name and kind, else a new one; none when two have the name. */
export function suggestProvider(
  providers: readonly PickableProvider[],
  role: ProviderRole,
  name: string | null,
): SuggestedProvider {
  const bare = bareName(name ?? "");
  const same = bare
    ? providers.filter((p) => !p.deletedAt && fitsRole(role, p.type) && bareName(p.name) === bare)
    : [];
  return { id: same.length === 1 ? same[0]!.id : null, newName: bare && !same.length ? name!.trim() : "" };
}

const NAMED = { prescriber: "prescriberName", pharmacy: "pharmacyName" } as const;
/** The contact a scan's prescriber or pharmacy is: the one the person picked, else the one of that name. */
export function scannedProvider(
  providers: readonly PickableProvider[],
  role: ProviderRole,
  scan: Pick<ScannedMedication, "prescriberName" | "pharmacyName" | "picked">,
): SuggestedProvider {
  const name = scan[NAMED[role]];
  const picked = name ? scan.picked?.[role] : undefined;
  if (picked === undefined) return suggestProvider(providers, role, name);
  return picked ? { id: picked, newName: "" } : { id: null, newName: name!.trim() };
}

const PICKERS = {
  prescriber: { id: FIELD.prescriberId, newName: FIELD.newPrescriber, from: "prescriberName" },
  pharmacy: { id: FIELD.pharmacyId, newName: FIELD.newPharmacy, from: "pharmacyName" },
} as const;

/**
 * The form's fill after a scan. `posted`: the form as it stands. `before`: what
 * an earlier scan put in it. `touched`: whether the person chose the type or the
 * schedule, which a scan then leaves alone.
 */
export function fillFromScan({
  scan,
  posted,
  before,
  touched,
  providers,
  turn,
}: {
  scan: ScannedMedication;
  posted: FormData;
  before: ScanFill;
  touched: { type: boolean; schedule: boolean };
  providers: readonly PickableProvider[];
  /** This scan's number, from 1. */
  turn: number;
}): ScanFill {
  const now = (field: string) => formString(posted, field).trim();
  const fill: ScanFill = { ...before, nameRead: null };
  const filled = new Set<TextField>();
  for (const key of Object.keys(TEXT_FIELDS) as TextField[]) {
    const is = now(TEXT_FIELDS[key]);
    // Empty, or still the last scan's.
    if (is && is !== before[key]?.value) continue;
    const value = textOf(scan, key) || (key === "name" ? nameAsRead(scan) : "");
    if (!value && !is) continue;
    // Directions are never sure: a camera rarely sees all of them round a bottle.
    const doubt = key === "directions" || scan.doubt?.includes(key);
    fill[key] = { value, scan: turn, ...(value && doubt && { doubt: true }) };
    filled.add(key);
  }
  // The picks stand while the box holds what was read (or nothing): not beside a name the person typed.
  if (filled.has("name") || !now("name")) fill.nameRead = scan.nameRead;

  for (const role of Object.keys(PICKERS) as ProviderRole[]) {
    const { id, newName, from } = PICKERS[role];
    const [isId, isNew] = [now(id), now(newName)];
    const last = before[role]?.value;
    if ((isId || isNew) && (isId !== (last?.id ?? "") || isNew !== last?.newName)) continue;
    const value = scannedProvider(providers, role, scan);
    if (value.id || value.newName || isId || isNew)
      fill[role] = {
        value,
        scan: turn,
        ...((value.id || value.newName) && scan.doubt?.includes(from) && { doubt: true }),
      };
  }

  // The latest scan's guess at the type, or none: one that says none takes an earlier scan's guess away.
  if (!touched.type) {
    if (scan.type) fill.type = { value: scan.type, scan: turn };
    else delete fill.type;
  }
  // The schedule goes with the directions read: not beside directions the person typed.
  if (!touched.schedule && (filled.has("directions") || !now(FIELD.directions)))
    fill.schedule = {
      value: scan.schedule ?? { type: "unknown" },
      proposed: scan.schedule !== null,
      scan: turn,
      ...(scan.scheduleNear && { doubt: true }),
    };
  return fill;
}

/** Every so many hours counts from when it was read: as said again, it is the same schedule. */
const sameSchedule = (a: MedicationSchedule, b: MedicationSchedule) =>
  JSON.stringify({ ...a, startsAt: null }) === JSON.stringify({ ...b, startsAt: null });

/**
 * The fill once the person has changed the directions a scan filled: the schedule that came with them follows, to
 * what the words say now (in doubt where it is only near that), or to none known where they say none. Asked only while the schedule is still the scan's.
 */
export function followDirections(fill: ScanFill, says: ProposedSchedule | null): ScanFill {
  const { schedule } = fill;
  const value = says?.schedule ?? { type: "unknown" };
  if (!schedule || (sameSchedule(schedule.value, value) && !!schedule.doubt === !!says?.near)) return fill;
  return {
    ...fill,
    schedule: {
      value,
      proposed: says !== null,
      scan: schedule.scan,
      follows: (schedule.follows ?? 0) + 1,
      ...(says?.near && { doubt: true }),
    },
  };
}

/** Whether a scan read anything a form can take. */
export const readAnything = ({ doubt: _, ...scan }: ScannedMedication) =>
  Object.values(scan).some((value) => value !== null && value !== "");
