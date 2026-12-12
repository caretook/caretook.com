import type { MedicationStatus, MedicationType } from "@caretook/data/schema";

import type { TagsByRecord } from "../providers/providerDirectory";

import { MEDICATION_STATUSES } from "@caretook/data/schema";
import { fold, hasTag, queryTokens } from "../providers/providerDirectory";
import { tagIdsOf, tagIdsOn } from "../tags/tagFilter";
import { MEDICATION_TYPES } from "@caretook/data/domain";

// The medication list: its filters in the URL (`?q=`, `?status=`, `?type=`, `?tag=`), the
// display order, and search matching. Pure: no React or database here; the
// list uses it, and web:unit tests it.
//
// Like `providerDirectory`: unknown values read as "no filter", a change that
// changes nothing returns the search as it was, and parameters this module
// doesn't own are kept.

export type MedicationFilters = {
  /** What's typed in the search box (trimmed), or "". */
  q: string;
  /** One status, or null for all of them (current first, the rest below). */
  status: MedicationStatus | null;
  /** The types chosen (any of them); none is every type. */
  types: readonly MedicationType[];
  /** The tag ids chosen (any of them). Whether the group has them is the screen's to check (`activeTag`). */
  tags?: readonly string[];
};

/** The filter sheet's sections' ids. */
export const TYPE_SECTION = "type";
export const TAG_SECTION = "tag";

export const QUERY_PARAM = "q";
export const STATUS_PARAM = "status";
export const TYPE_PARAM = "type";

export const isMedicationStatus = (value: string | null): value is MedicationStatus =>
  (MEDICATION_STATUSES as readonly string[]).includes(value ?? "");

export const isMedicationType = (value: string | null): value is MedicationType =>
  (MEDICATION_TYPES as readonly string[]).includes(value ?? "");

/** The filters in a search string (`location.search`, with or without the `?`); `?type=` and `?tag=` repeat. */
export const parseMedicationFilters = (search: string): MedicationFilters => {
  const params = new URLSearchParams(search);
  const status = params.get(STATUS_PARAM);
  return {
    q: (params.get(QUERY_PARAM) ?? "").trim(),
    status: isMedicationStatus(status) ? status : null,
    types: [...new Set(params.getAll(TYPE_PARAM).filter(isMedicationType))],
    tags: tagIdsOf(params),
  };
};

/** Search for `q` (trimmed; empty clears the search): the search goes first, every other parameter stays. */
export const setQuery = (search: string, q: string) => {
  const params = new URLSearchParams(search);
  params.delete(QUERY_PARAM);
  const out = new URLSearchParams();
  if (q.trim()) out.set(QUERY_PARAM, q.trim());
  for (const [key, value] of params) out.append(key, value);
  const text = out.toString();
  return text ? `?${text}` : "";
};

// ---------------------------------------------------------------------------
// Order and matching
// ---------------------------------------------------------------------------

export type ListedMedication = {
  id: string;
  name: string;
  reason: string | null;
  status: MedicationStatus;
  /** Null for a medication added before types existed. */
  type: MedicationType | null;
};

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** The display order: current first, then the rest, each by name (then id, so it's stable). */
export const compareMedications = (a: ListedMedication, b: ListedMedication) =>
  Number(a.status !== "current") - Number(b.status !== "current") ||
  collator.compare(a.name, b.name) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Whether a medication matches every word of the search, each somewhere in
 * its name or the reason it's taken: "blood" finds the blood pressure
 * tablet. Case and accents are ignored; no words match all.
 */
export const matchesMedication = (medication: ListedMedication, tokens: string[]) => {
  if (tokens.length === 0) return true;
  const haystack = fold(`${medication.name} ${medication.reason ?? ""}`);
  return tokens.every((token) => haystack.includes(token));
};

/** Whether a medication carries any of the tags; no tags keeps every one. */
const hasAnyTag = (tags: TagsByRecord | undefined, id: string, chosen: readonly string[]) =>
  chosen.length === 0 || chosen.some((tag) => hasTag(tags, id, tag));

export type MedicationList<M extends ListedMedication> = {
  /** Current medications that match, by name. */
  current: M[];
  /** Completed and discontinued ones that match, by name: listed below the current ones. */
  stopped: M[];
};

/**
 * The list for these filters: the medications that match the types, status,
 * tags (by `tags`; pass only the ones `activeTag` knows) and search,
 * in display order.
 */
export const medicationList = <M extends ListedMedication>(
  medications: readonly M[],
  filters: MedicationFilters,
  tags?: TagsByRecord,
): MedicationList<M> => {
  const tokens = queryTokens(filters.q);
  const matching = medications
    .filter((m) => filters.types.length === 0 || (!!m.type && filters.types.includes(m.type)))
    .filter((m) => hasAnyTag(tags, m.id, filters.tags ?? []))
    .filter((m) => !filters.status || m.status === filters.status)
    .filter((m) => matchesMedication(m, tokens))
    .sort(compareMedications);
  return {
    current: matching.filter((m) => m.status === "current"),
    stopped: matching.filter((m) => m.status !== "current"),
  };
};

/**
 * The choices that would show something, per section: the types of the
 * medications the other filters (status, tags, search) leave, and the tags
 * on the ones the types, status and search leave. Current and stopped rows
 * both count; a section ignores its own choices.
 */
export const medicationChoices = (
  medications: readonly ListedMedication[],
  filters: MedicationFilters,
  tags?: TagsByRecord,
): { [TYPE_SECTION]: Set<string>; [TAG_SECTION]: Set<string> } => {
  const listed = (f: MedicationFilters) => {
    const { current, stopped } = medicationList(medications, f, tags);
    return [...current, ...stopped];
  };
  const types = new Set<string>();
  for (const m of listed({ ...filters, types: [] })) if (m.type) types.add(m.type);
  const onTags = listed({ ...filters, tags: [] }).map((m) => m.id);
  return { [TYPE_SECTION]: types, [TAG_SECTION]: tagIdsOn(onTags, tags ?? new Map()) };
};
