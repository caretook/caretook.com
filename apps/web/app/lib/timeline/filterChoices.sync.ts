import type { FilterSheetSection, FilterState } from "~/components/ui/filterModel";
import type { LocalQuery } from "./timeline.sync";
import type { Computed } from "~/lib/sync/deviceRow";

import { useLiveQuery } from "~/lib/sync";
import { FITTING_ROW, LOGGERS_OWN, TRIMMED_NAME } from "./timelineFilterQuery.sync";
import {
  INVOLVED_SECTION,
  LOGGED_BY_SECTION,
  nameChoiceId,
  SYMPTOM_SECTION,
  TAG_SECTION,
  VITAL_SECTION,
} from "./timelineFilterSet";

// Which filter choices would show something: per section (Logged by,
// Involved, Tag, vital types, symptom types), the choices with at least one
// listed entry under the other sections' choices, so the sheet can leave out
// the rest. Kind and When always show every choice. Option ids are the
// sheet's (`timelineFilterSet`): ids in lower case, a typed name as
// `nameChoiceId`, vital types as the spec names them.

/** The sections whose choices are checked, in the sheet's order. */
export const CHECKED_SECTIONS = [
  LOGGED_BY_SECTION,
  INVOLVED_SECTION,
  TAG_SECTION,
  VITAL_SECTION,
  SYMPTOM_SECTION,
] as const;
type CheckedSection = (typeof CHECKED_SECTIONS)[number];

/** The entries a state lists, as a `FROM timeline_entry WHERE …` clause (`filteredCountQuery`'s `from`). */
export type ListedFrom = (state: FilterState) => LocalQuery | null | undefined;

/** Per checked section, the option ids with at least one entry. */
export type AvailableChoices = Readonly<Partial<Record<CheckedSection, ReadonlySet<string>>>>;

/** The ids of the entries `listed` holds, for `timeline_entry.id IN …`. */
const ids = (listed: LocalQuery) => `(SELECT timeline_entry.id ${listed.sql})`;

/** One section's choices among the entries `listed` holds, as rows of `id` in order. */
export const sectionChoicesQuery = (section: CheckedSection, listed: LocalQuery): LocalQuery => {
  const params = [...listed.params];
  switch (section) {
    case LOGGED_BY_SECTION:
      return {
        sql: `SELECT DISTINCT lower(timeline_entry.created_by) AS id FROM timeline_entry
              WHERE timeline_entry.id IN ${ids(listed)} ORDER BY id`,
        params,
      };
    case INVOLVED_SECTION:
      // A member or typed name in a role that fits the entry, or the logger of
      // a vital or given dose with nobody in Gave or Measured (`choicesCondition`).
      return {
        // A typed name comes back trimmed, its letter case folded by `availableFromRow`.
        sql: `SELECT CASE WHEN m.user_id IS NULL THEN 'name:' || ${TRIMMED_NAME} ELSE lower(m.user_id) END AS id
              FROM timeline_entry
              JOIN timeline_entry_member m ON m.entry_id = timeline_entry.id AND m.group_id = timeline_entry.group_id
              WHERE timeline_entry.id IN ${ids(listed)}
                AND (m.user_id IS NOT NULL OR coalesce(${TRIMMED_NAME}, '') <> '') AND ${FITTING_ROW}
              UNION
              SELECT lower(timeline_entry.created_by) FROM timeline_entry
              WHERE timeline_entry.id IN ${ids(listed)} AND ${LOGGERS_OWN} ORDER BY id`,
        params: [...params, ...params],
      };
    case TAG_SECTION:
      return {
        sql: `SELECT DISTINCT lower(l.tag_id) AS id FROM record_tag l
              JOIN timeline_entry ON timeline_entry.id = l.entry_id AND timeline_entry.group_id = l.group_id
              WHERE timeline_entry.id IN ${ids(listed)} ORDER BY id`,
        params,
      };
    case VITAL_SECTION:
      return {
        sql: `SELECT DISTINCT json_extract(r.value, '$.type') AS id
              FROM timeline_entry, json_each(timeline_entry.details, '$.readings') r
              WHERE timeline_entry.kind = 'vital' AND timeline_entry.id IN ${ids(listed)} ORDER BY id`,
        params,
      };
    case SYMPTOM_SECTION:
      return {
        sql: `SELECT DISTINCT lower(timeline_entry.symptom_type_id) AS id FROM timeline_entry
              WHERE timeline_entry.kind = 'symptom' AND timeline_entry.symptom_type_id IS NOT NULL
                AND timeline_entry.id IN ${ids(listed)} ORDER BY id`,
        params,
      };
  }
};

/** `state` with one section's choices off (the others', the range included, kept). */
export const withoutSection = (state: FilterState, sectionId: string): FilterState => ({
  ...state,
  chosen: { ...state.chosen, [sectionId]: [] },
});

/**
 * Every checked section's choices in one query: one row, each section's ids
 * as a JSON array in a column named for it; each section's own choices left
 * out, the other sections' kept. Null when `listed` can't say what a state
 * lists.
 */
export const availableChoicesQuery = (state: FilterState, listed: ListedFrom): LocalQuery | null => {
  const parts: LocalQuery[] = [];
  for (const section of CHECKED_SECTIONS) {
    const from = listed(withoutSection(state, section));
    if (!from) return null;
    const query = sectionChoicesQuery(section, from);
    parts.push({
      sql: `(SELECT json_group_array(id) FROM (${query.sql})) AS "${section}"`,
      params: query.params,
    });
  }
  return { sql: `SELECT ${parts.map((p) => p.sql).join(", ")}`, params: parts.flatMap((p) => p.params) };
};

/** `availableChoicesQuery`'s row: per section, its ids as a JSON array. */
export type ChoiceRow = Computed<Partial<Record<CheckedSection, string | null>>>;

/** A typed name's id as the sheet's (`nameChoiceId`); any other id as it is. */
const sheetId = (id: string) => (id.startsWith("name:") ? nameChoiceId(id.slice("name:".length)) : id);

/** `availableChoicesQuery`'s row as sets per section (a section with no ids has none), typed names folded. */
export const availableFromRow = (row: ChoiceRow): AvailableChoices =>
  Object.fromEntries(
    CHECKED_SECTIONS.map((section) => {
      const ids = JSON.parse(row[section] ?? "[]") as (string | null)[];
      return [section, new Set(ids.filter((id): id is string => id !== null).map(sheetId))];
    }),
  );

// One array for every render: its identity says the watch hasn't answered yet.
const UNANSWERED: ChoiceRow[] = [];
const NOTHING: LocalQuery = { sql: "SELECT NULL AS nothing WHERE 0", params: [] };

/**
 * The choices with entries, watched while the caller is mounted (the open
 * sheet); null until the first answer, or when there's no query.
 */
export function useAvailableChoices(query: LocalQuery | null): AvailableChoices | null {
  const { sql, params } = query ?? NOTHING;
  const [row] = useLiveQuery<ChoiceRow>(sql, params, UNANSWERED);
  return query && row ? availableFromRow(row) : null;
}

/**
 * `sections` without the choices `available` rules out: in the checked
 * sections (nested ones included) an option with no entries goes unless it
 * is on, and a checked section left with no option goes too. Kind and When,
 * and every section before the answer (`available` null), stay as they are.
 */
export function keepAvailable(
  sections: readonly FilterSheetSection[],
  available: AvailableChoices | null,
  state: FilterState,
): FilterSheetSection[] {
  if (!available) return [...sections];
  const prune = (section: FilterSheetSection): FilterSheetSection | null => {
    const has = (CHECKED_SECTIONS as readonly string[]).includes(section.id)
      ? available[section.id as CheckedSection]
      : undefined;
    const on = state.chosen[section.id] ?? [];
    const options = section.options
      .filter((o) => !has || has.has(o.id) || on.includes(o.id))
      .map((o) => {
        if (!o.sub) return o;
        const { sub, ...rest } = o;
        const kept = prune(sub);
        return kept ? { ...rest, sub: kept } : rest;
      });
    return has && !options.length ? null : { ...section, options };
  };
  return sections.flatMap((s) => prune(s) ?? []);
}
