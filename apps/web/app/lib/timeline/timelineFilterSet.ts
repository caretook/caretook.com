import type { FilterSheetOption, FilterSheetSection, FilterState } from "~/components/ui/filterModel";
import type {
  InvolvedChoice,
  TimelineChoices,
  TimelineWhen,
  WhenPreset,
  WhenRange,
} from "./timelineFilterQuery.sync";
import type { VitalType } from "@caretook/data/schema";

import { TAG_PARAM, VITAL_TYPES } from "@caretook/data/schema";
import { clearAll, clearSection, showOnly, toggle } from "~/components/ui/filterModel";
import { foldName, WHEN_PRESETS, whenRange } from "./timelineFilterQuery.sync";
import {
  AUTHOR_PARAM,
  isRowId,
  KIND_PARAM,
  PERIOD_PARAM,
  SYMPTOM_PARAM,
  TIMELINE_KINDS,
  VITAL_PARAM,
} from "./timelineFilters";

// The timeline's filter choices in the URL, as the shared filter model's
// state (`FilterState` in `components/ui/filterModel`). Each section's id is
// its URL parameter, repeated for any of:
//
// - `?kind=` (Kind), with `?vital=` (vital types) and `?symptom=` (symptom
//   catalog ids) nested under the vital and symptom kinds;
// - When, pick one: `?when=7d|30d|3m`, `?when=custom` with `?from=`/`?to=`
//   (whole days, either may be missing), or `?period=<care period id>`;
// - `?author=` (Logged by, user ids), `?with=` (Involved: a member's or
//   saved person's id, or a typed name), `?tag=` (tag ids).
//
// Every link built before these sections (one `?kind=`, `?vital=` under
// `kind=vital`, repeated `?symptom=` under `kind=symptom`, one `?author=`,
// one `?tag=`, `?period=` beside `?q=`) reads as the same choices. Values
// that name nothing the reader knows are dropped; whether an id is one of
// the group's (a tag, a member, a period) is the screen's to check. The
// search (`?q=`), the day jump (`?day=`) and parameters this module doesn't
// own are left as they are. Pure, so web:unit tests it.

export const KIND_SECTION = KIND_PARAM;
export const VITAL_SECTION = VITAL_PARAM;
export const SYMPTOM_SECTION = SYMPTOM_PARAM;
export const WHEN_SECTION = "when";
export const LOGGED_BY_SECTION = AUTHOR_PARAM;
export const INVOLVED_SECTION = "with";
export const TAG_SECTION = TAG_PARAM;

export const WHEN_PARAM = "when";
export const FROM_PARAM = "from";
export const TO_PARAM = "to";
/** The When option whose dates are the state's `range`. */
export const CUSTOM_WHEN = "custom";

/** Every parameter the choices own, in the order they're written (`q` keeps its place after Logged by). */
const CHOICE_PARAMS = [
  KIND_PARAM,
  AUTHOR_PARAM,
  WHEN_PARAM,
  FROM_PARAM,
  TO_PARAM,
  PERIOD_PARAM,
  VITAL_PARAM,
  SYMPTOM_PARAM,
  INVOLVED_SECTION,
  TAG_PARAM,
] as const;

const QUERY_PARAM = "q";

/** An Involved option's id for a typed name: `name:` and the name as the filter folds it (`foldName`). */
export const nameChoiceId = (name: string) => `name:${foldName(name)}`;

const NAME_PREFIX = "name:";

/** An Involved option's id: a member's or saved person's own (lower-case), or `nameChoiceId` for a typed name. */
export const involvedChoiceId = (choice: InvolvedChoice) =>
  "personId" in choice ? choice.personId.toLowerCase() : nameChoiceId(choice.name);

/** The Involved choice an option id names, or null for an id that names none. */
const involvedChoice = (id: string): InvolvedChoice | null => {
  if (id.startsWith(NAME_PREFIX)) {
    const name = id.slice(NAME_PREFIX.length).trim();
    return name ? { name } : null;
  }
  return isRowId(id) ? { personId: id.toLowerCase() } : null;
};

/** A `?with=` value as an option id: a member's or saved person's id, else a typed name. */
const involvedFromParam = (value: string): string | null => {
  const name = value.trim();
  if (isRowId(value)) return value.toLowerCase();
  return name ? nameChoiceId(name) : null;
};

/** An Involved option id as its `?with=` value. */
const involvedParam = (id: string) => {
  const choice = involvedChoice(id);
  return !choice ? null : "personId" in choice ? choice.personId : choice.name;
};

const isPreset = (value: string): value is WhenPreset => (WHEN_PRESETS as readonly string[]).includes(value);

/** A real calendar day written `YYYY-MM-DD`. */
const isDay = (value: string | null | undefined): value is string => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

const unique = (values: readonly string[]) => [...new Set(values)];

/** Kinds known to the timeline, each once, in `TIMELINE_KINDS` order. */
const cleanKinds = (values: readonly string[]) =>
  TIMELINE_KINDS.filter((kind) => values.includes(kind)) as string[];

/** Vital types known to the spec, each once, in `VITAL_TYPES` order. */
const cleanVitals = (values: readonly string[]) =>
  VITAL_TYPES.filter((type) => values.includes(type)) as string[];

/** Row ids, lower-case, each once, in the order given. */
const cleanIds = (values: readonly string[]) =>
  unique(values.filter((v) => isRowId(v)).map((v) => v.toLowerCase()));

/** Involved ids that name a choice, each once, in the order given. */
const cleanInvolved = (ids: readonly string[]) =>
  unique(ids.flatMap((id) => (involvedChoice(id) ? [involvedChoiceId(involvedChoice(id)!)] : [])));

/**
 * The When choice from its option id and range: a preset, `custom` with at
 * least one valid day (a range given backwards is kept as given:
 * `whenRange` turns it round), or a period id. Null for anything else.
 */
const cleanWhen = (id: string | undefined, range: FilterState["range"]) => {
  if (!id) return null;
  if (isPreset(id)) return { id };
  if (id === CUSTOM_WHEN) {
    const from = isDay(range?.from) ? range.from : undefined;
    const to = isDay(range?.to) ? range.to : undefined;
    return from || to ? { id, range: { ...(from && { from }), ...(to && { to }) } } : null;
  }
  return isRowId(id) ? { id: id.toLowerCase() } : null;
};

/** The state with every unknown value dropped, and a kind's narrowing only while its kind is on. */
const clean = (state: FilterState): FilterState => {
  const ids = (section: string) => state.chosen[section] ?? [];
  const kinds = cleanKinds(ids(KIND_SECTION));
  const when = cleanWhen(ids(WHEN_SECTION)[0], state.range);
  const chosen: Record<string, string[]> = {
    [KIND_SECTION]: kinds,
    [VITAL_SECTION]: kinds.includes("vital") ? cleanVitals(ids(VITAL_SECTION)) : [],
    [SYMPTOM_SECTION]: kinds.includes("symptom") ? cleanIds(ids(SYMPTOM_SECTION)) : [],
    [WHEN_SECTION]: when ? [when.id] : [],
    [LOGGED_BY_SECTION]: cleanIds(ids(LOGGED_BY_SECTION)),
    [INVOLVED_SECTION]: cleanInvolved(ids(INVOLVED_SECTION)),
    [TAG_SECTION]: cleanIds(ids(TAG_SECTION)),
  };
  const kept = Object.fromEntries(Object.entries(chosen).filter(([, values]) => values.length > 0));
  return when?.range ? { chosen: kept, range: when.range } : { chosen: kept };
};

/** The timeline's choices in a search string (`location.search`, with or without the `?`). */
export const readChoices = (search: string): FilterState => readParams(new URLSearchParams(search));

const readParams = (params: URLSearchParams): FilterState => {
  const all = (key: string) => params.getAll(key);
  const when = params.get(WHEN_PARAM);
  const period = params.get(PERIOD_PARAM);
  const whenId = when && (isPreset(when) || when === CUSTOM_WHEN) ? when : period;
  const range = {
    ...(params.get(FROM_PARAM) && { from: params.get(FROM_PARAM)! }),
    ...(params.get(TO_PARAM) && { to: params.get(TO_PARAM)! }),
  };
  return clean({
    chosen: {
      [KIND_SECTION]: all(KIND_PARAM),
      [VITAL_SECTION]: all(VITAL_PARAM),
      [SYMPTOM_SECTION]: all(SYMPTOM_PARAM),
      [WHEN_SECTION]: whenId ? [whenId] : [],
      [LOGGED_BY_SECTION]: all(AUTHOR_PARAM),
      [INVOLVED_SECTION]: all(INVOLVED_SECTION).flatMap((v) => involvedFromParam(v) ?? []),
      [TAG_SECTION]: all(TAG_PARAM),
    },
    range,
  });
};

/**
 * `search` with its choices replaced by `state`'s (unknown values dropped):
 * kind, Logged by, the search where it was, When, vital types, symptom
 * types, Involved, tags, then every other parameter as it was (`?day=`
 * included). Kinds and vital types in their lists' order, ids in the
 * state's. Empty when nothing is left.
 */
export const writeChoices = (search: string, state: FilterState) =>
  writeKept(keptParams(new URLSearchParams(search)), state);

/** What a write keeps from a search: its `?q=` values, and every parameter the choices don't own, in order. */
type Kept = { q: string[]; rest: [string, string][] };

const OWNED = new Set<string>([...CHOICE_PARAMS, QUERY_PARAM]);

const keptParams = (params: URLSearchParams): Kept => ({
  q: params.getAll(QUERY_PARAM),
  rest: [...params].filter(([key]) => !OWNED.has(key)),
});

const writeKept = ({ q, rest }: Kept, state: FilterState) => {
  const { chosen, range } = clean(state);
  const ids = (section: string) => chosen[section] ?? [];
  const out = new URLSearchParams();
  const put = (key: string, values: readonly string[]) => values.forEach((v) => out.append(key, v));
  put(KIND_PARAM, ids(KIND_SECTION));
  put(AUTHOR_PARAM, ids(LOGGED_BY_SECTION));
  put(QUERY_PARAM, q);
  const when = ids(WHEN_SECTION)[0];
  if (when && (isPreset(when) || when === CUSTOM_WHEN)) out.set(WHEN_PARAM, when);
  else if (when) out.set(PERIOD_PARAM, when);
  if (when === CUSTOM_WHEN && range?.from) out.set(FROM_PARAM, range.from);
  if (when === CUSTOM_WHEN && range?.to) out.set(TO_PARAM, range.to);
  put(VITAL_PARAM, ids(VITAL_SECTION));
  put(SYMPTOM_PARAM, ids(SYMPTOM_SECTION));
  put(
    INVOLVED_SECTION,
    ids(INVOLVED_SECTION).flatMap((id) => involvedParam(id) ?? []),
  );
  put(TAG_PARAM, ids(TAG_SECTION));
  for (const [key, value] of rest) out.append(key, value);
  const text = out.toString();
  return text ? `?${text}` : "";
};

/**
 * The timeline's sections as the model's rules need them: every kind (with
 * its vital and symptom types nested), every When option, and in the other
 * sections the ids on plus `extra` (the one being tapped). The sheet's own
 * sections carry labels and the group's data; these carry only ids.
 */
const ruleSections = (state: FilterState, extra?: { sectionId: string; optionId: string }) => {
  const options = (sectionId: string, base: readonly string[] = []): FilterSheetOption[] =>
    unique([
      ...base,
      ...(state.chosen[sectionId] ?? []),
      ...(extra?.sectionId === sectionId ? [extra.optionId] : []),
    ]).map((id) => ({ id, label: id, ...(id === CUSTOM_WHEN && { range: true }) }));
  const sub = (id: string, base?: readonly string[]): FilterSheetSection => ({
    id,
    title: id,
    pick: "any",
    options: options(id, base),
  });
  const kinds = TIMELINE_KINDS.map((kind): FilterSheetOption => ({
    id: kind,
    label: kind,
    ...(kind === "vital" && { sub: sub(VITAL_SECTION, VITAL_TYPES) }),
    ...(kind === "symptom" && { sub: sub(SYMPTOM_SECTION) }),
  }));
  return [
    { id: KIND_SECTION, title: KIND_SECTION, pick: "any", options: kinds },
    { id: WHEN_SECTION, title: WHEN_SECTION, pick: "one", options: options(WHEN_SECTION, [...WHEN_PRESETS]) },
    sub(LOGGED_BY_SECTION),
    sub(INVOLVED_SECTION),
    sub(TAG_SECTION),
  ] satisfies FilterSheetSection[];
};

/**
 * Tap one choice (the model's `toggle`): any of within a section, When pick
 * one; a kind turned off takes its types with it, a type turned on turns
 * its kind on. An id the reader wouldn't know changes nothing.
 */
export const toggleChoice = (search: string, sectionId: string, optionId: string) => {
  const state = readChoices(search);
  return writeChoices(
    search,
    toggle(ruleSections(state, { sectionId, optionId }), state, sectionId, optionId),
  );
};

/** Show only one choice (the model's `showOnly`: a row's kind icon or avatar); the other sections stay. */
export const showOnlyChoice = (search: string, sectionId: string, optionId: string) => {
  const state = readChoices(search);
  return writeChoices(
    search,
    showOnly(ruleSections(state, { sectionId, optionId }), state, sectionId, optionId),
  );
};

/**
 * A row's show-only link (`showOnlyChoice`), or `search` itself when that
 * already shows (however its parameters are ordered). The page's search is
 * read once and each choice's link made once, for as long as the search
 * stays the same; another search starts again.
 */
export const showOnlyLinks = () => {
  let last: { search: string; link: (sectionId: string, optionId: string) => string } | null = null;
  return (search: string, sectionId: string, optionId: string) => {
    if (last?.search !== search) last = { search, link: linksFor(search) };
    return last.link(sectionId, optionId);
  };
};

const linksFor = (search: string) => {
  const params = new URLSearchParams(search);
  const state = readParams(params);
  const kept = keptParams(params);
  const shown = writeKept(kept, state);
  const made = new Map<string, string>();
  return (sectionId: string, optionId: string) => {
    const key = `${sectionId}\n${optionId}`;
    let link = made.get(key);
    if (link === undefined) {
      const next = writeKept(
        kept,
        showOnly(ruleSections(state, { sectionId, optionId }), state, sectionId, optionId),
      );
      link = next === shown ? search : next;
      made.set(key, link);
    }
    return link;
  };
};

/** Clear one section (a kind's types with Kind), or every choice with no section; the search and the rest stay. */
export const clearChoices = (search: string, sectionId?: string) => {
  const state = readChoices(search);
  return writeChoices(search, sectionId ? clearSection(ruleSections(state), state, sectionId) : clearAll());
};

/** The care period chosen as When, or null. */
export const choicePeriod = (state: FilterState): string | null => {
  const id = clean(state).chosen[WHEN_SECTION]?.[0];
  return id && !isPreset(id) && id !== CUSTOM_WHEN ? id : null;
};

/**
 * Whether the timeline shows nutrition and nothing else of it is left out: one
 * kind, no Logged by, Involved or tag, and no search. When and a care period
 * don't matter: they pick days, and each day is still whole. Nor does a tag
 * the group doesn't have (`isTag`), which filters nothing.
 */
export const nutritionOnly = (state: FilterState, q: string, isTag: (id: string) => boolean): boolean => {
  const { chosen } = clean(state);
  const kinds = chosen[KIND_SECTION] ?? [];
  const narrowed =
    [LOGGED_BY_SECTION, INVOLVED_SECTION].some((id) => chosen[id]?.length) ||
    chosen[TAG_SECTION]?.some(isTag);
  return kinds.length === 1 && kinds[0] === "nutrition" && !narrowed && !q.trim();
};

/** The When choice, as `whenRange` takes it; null for any time. */
export const choiceWhen = (state: FilterState): TimelineWhen | null => {
  const { chosen, range } = clean(state);
  const id = chosen[WHEN_SECTION]?.[0];
  if (!id) return null;
  if (isPreset(id)) return { preset: id };
  if (id === CUSTOM_WHEN) return { from: range?.from ?? null, to: range?.to ?? null };
  return { period: id };
};

/** The ids chosen in each section that names what an entry is or who logged it; empty for none. */
export const chosenIds = (state: FilterState) => {
  const { chosen } = clean(state);
  const ids = (section: string) => chosen[section] ?? [];
  return {
    kinds: ids(KIND_SECTION) as TimelineChoices["kinds"][number][],
    vitals: ids(VITAL_SECTION) as VitalType[],
    symptoms: ids(SYMPTOM_SECTION),
    loggedBy: ids(LOGGED_BY_SECTION),
  };
};

/**
 * The choices as the query takes them (`choicesCondition`), When resolved
 * from `now` (presets, ending at `until`; null for no end: `whenRange`) or
 * the chosen care period's `periodRange` (null when it isn't on the track:
 * no When narrowing).
 */
export const queryChoices = (
  state: FilterState,
  now: Date,
  periodRange: WhenRange | null = null,
  until: Date | null = now,
): TimelineChoices => {
  const { chosen } = clean(state);
  const ids = (section: string) => chosen[section] ?? [];
  return {
    ...chosenIds(state),
    involved: ids(INVOLVED_SECTION).flatMap((id) => involvedChoice(id) ?? []),
    tags: ids(TAG_SECTION),
    when: whenRange(choiceWhen(state), now, periodRange, until),
  };
};
