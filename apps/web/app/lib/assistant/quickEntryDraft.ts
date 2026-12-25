import type {
  ActionOf,
  DoseStatus,
  NewMedicationDraft,
  NewProviderDraft,
  NutritionDetails,
  SymptomDetails,
  VitalDetails,
} from "@caretook/data/schema";

import { MEDICATION_FORMS, PROVIDER_TYPES } from "@caretook/data/schema";
import { syncUserId } from "../sync";

// What quick entry's Edit hands the usual sheets: a draft in history state
// (never in the URL), which the add sheets and the Dose sheet start from.
// web:unit tests it.

/** A symptom, vital or nutrition entry the add sheet starts from (history state, so nothing is in the URL). */
export type EntryDraft = {
  kind: "symptom" | "vital" | "nutrition";
  details: SymptomDetails | VitalDetails | NutritionDetails;
  /** What was eaten or drunk ("lunch"), for a nutrition entry. */
  title?: string | null;
  body: string | null;
  occurredAt: string;
};

/** A dose the Dose sheet starts from. */
export type DoseDraft = {
  status: DoseStatus;
  amount: string | null;
  note: string | null;
  occurredAt: string;
};

/** The history state key both sheets read their draft from. */
export const QUICK_ENTRY_DRAFT = "quickEntryDraft";

/** Whose draft it is: history outlives a session, and the next person's Back reaches it. */
const DRAFT_OWNER = "quickEntryDraftOwner";

/** The history state that opens a draft, for the person whose copy is open. */
export const draftState = (
  draft: EntryDraft | DoseDraft | EventDraft | TodoDraft | NewMedicationDraft | NewProviderDraft,
) => ({ [QUICK_ENTRY_DRAFT]: draft, [DRAFT_OWNER]: syncUserId() });

/** A history state without the draft it carried: what else it says (how its sheet was come to) stays. */
export const withoutDraft = (state: unknown): unknown => {
  if (typeof state !== "object" || state === null) return state;
  const { [QUICK_ENTRY_DRAFT]: _draft, [DRAFT_OWNER]: _owner, ...rest } = state as Record<string, unknown>;
  return rest;
};

/** The state's draft, if it's the person's whose copy is open. */
const draftOf = <T>(state: unknown): T | null =>
  typeof state === "object" &&
  state !== null &&
  QUICK_ENTRY_DRAFT in state &&
  ((state as Record<string, unknown>)[DRAFT_OWNER] ?? null) === syncUserId()
    ? ((state as Record<string, unknown>)[QUICK_ENTRY_DRAFT] as T)
    : null;

/** The add sheet's draft from its history state, if it was opened from quick entry. */
export const entryDraftFrom = (state: unknown) => {
  const draft = draftOf<EntryDraft>(state);
  return draft && (draft.kind === "symptom" || draft.kind === "vital" || draft.kind === "nutrition")
    ? draft
    : null;
};

/** The Dose sheet's draft from its history state, if it was opened from quick entry. */
export const doseDraftFrom = (state: unknown) => {
  const draft = draftOf<DoseDraft>(state);
  return draft && typeof draft.status === "string" ? draft : null;
};

/**
 * A provider event quick entry opens on the new-event page instead of
 * writing it (`entries/new?kind=event`): what that page starts from. Nothing
 * is written until the page's own save.
 */
export type EventDraft = {
  kind: "event";
  /** The event's id once saved, made here: another draft at the same URL is another page. None: the page's own. */
  id?: string;
  title: string;
  occurredAt: string;
  allDay: boolean;
  place: string | null;
  providerIds: string[];
  /** The zone its day and time are in (the recipient's): an all-day event starts at its midnight. */
  timeZone: string;
};

/** The draft for a quick entry event (an `addEvent` action). */
export const eventDraftFor = (action: ActionOf<"addEvent">): EventDraft => ({
  kind: "event",
  id: crypto.randomUUID(),
  title: action.title,
  occurredAt: action.occurredAt,
  allDay: !!action.allDay,
  place: action.place ?? null,
  providerIds: [...action.providerIds],
  timeZone: action.timeZone,
});

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v) => typeof v === "string");

/** The new-event page's draft from its history state, if quick entry opened it (anything malformed is dropped). */
export const eventDraftFrom = (state: unknown): EventDraft | null => {
  const draft = draftOf<Partial<Record<keyof EventDraft, unknown>>>(state);
  if (!draft || typeof draft !== "object" || draft.kind !== "event") return null;
  const { id, title, occurredAt, allDay, place, providerIds, timeZone } = draft;
  if (typeof title !== "string" || typeof occurredAt !== "string" || Number.isNaN(Date.parse(occurredAt)))
    return null;
  if (typeof timeZone !== "string" || !isStrings(providerIds)) return null;
  return {
    kind: "event",
    ...(typeof id === "string" && UUID.test(id) && { id }),
    title,
    occurredAt,
    allDay: allDay === true,
    place: typeof place === "string" && place.trim() ? place : null,
    providerIds: [...providerIds],
    timeZone,
  };
};

const text = (value: unknown) => (typeof value === "string" ? value : "");
const textOrNull = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
const oneOf = <T extends string>(options: readonly T[], value: unknown): T | null =>
  (options as readonly unknown[]).includes(value) ? (value as T) : null;

/** A todo the add-todo sheet starts from (`todos/new`). */
export type TodoDraft = {
  kind: "todo";
  title: string;
  assigneeId: string | null;
  dueOn: string | null;
  dueTime: string | null;
  providerId: string | null;
  medicationId: string | null;
  eventId: string | null;
  /** RRULE text; the sheet ignores one that doesn't parse. */
  repeatRule: string | null;
};

/** The draft for a quick entry todo (an `addTodo` action). */
export const todoDraftFor = (action: ActionOf<"addTodo">): TodoDraft => ({
  kind: "todo",
  title: action.title,
  assigneeId: action.assigneeId ?? null,
  dueOn: action.dueOn ?? null,
  dueTime: action.dueTime ?? null,
  providerId: action.providerId ?? null,
  medicationId: action.medicationId ?? null,
  eventId: action.eventId ?? null,
  repeatRule: action.repeatRule ?? null,
});

const matching = (pattern: RegExp, value: unknown) =>
  typeof value === "string" && pattern.test(value) ? value : null;

/** The add-todo sheet's draft from its history state, if quick entry opened it (anything malformed is dropped). */
export const todoDraftFrom = (state: unknown): TodoDraft | null => {
  const draft = draftOf<Record<string, unknown>>(state);
  if (!draft || typeof draft !== "object" || draft.kind !== "todo" || typeof draft.title !== "string")
    return null;
  return {
    kind: "todo",
    title: draft.title,
    assigneeId: textOrNull(draft.assigneeId),
    dueOn: matching(/^\d{4}-\d{2}-\d{2}$/, draft.dueOn),
    dueTime: matching(/^\d{2}:\d{2}$/, draft.dueTime),
    providerId: textOrNull(draft.providerId),
    medicationId: textOrNull(draft.medicationId),
    eventId: textOrNull(draft.eventId),
    repeatRule: textOrNull(draft.repeatRule),
  };
};

/**
 * The Add medication sheet's draft from its history state, if quick entry
 * opened it ("new med lisinopril 10 mg tablet"): name, strength, form and
 * directions (anything malformed is dropped). The sheet saves as it always does.
 */
export const medicationDraftFrom = (state: unknown): NewMedicationDraft | null => {
  const draft = draftOf<Record<string, unknown>>(state);
  if (!draft || typeof draft !== "object" || draft.kind !== "medication") return null;
  return {
    kind: "medication",
    name: text(draft.name),
    strength: textOrNull(draft.strength),
    form: oneOf(MEDICATION_FORMS, draft.form),
    directions: textOrNull(draft.directions),
  };
};

/** The Add provider sheet's draft from its history state, if quick entry opened it ("add provider Dr Kim cardiology"). */
export const providerDraftFrom = (state: unknown): NewProviderDraft | null => {
  const draft = draftOf<Record<string, unknown>>(state);
  if (!draft || typeof draft !== "object" || draft.kind !== "provider") return null;
  return {
    kind: "provider",
    type: oneOf(PROVIDER_TYPES, draft.type) ?? "clinician",
    name: text(draft.name),
    specialty: textOrNull(draft.specialty),
    practiceId: textOrNull(draft.practiceId),
    phone: textOrNull(draft.phone),
    address: textOrNull(draft.address),
  };
};
