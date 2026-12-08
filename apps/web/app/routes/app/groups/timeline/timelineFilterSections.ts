import type { FilterSheetOption, FilterSheetSection, FilterState } from "~/components/ui/filterModel";
import type { PeriodChoice } from "~/lib/care-periods/periodSearch";
import type { AvailableChoices } from "~/lib/timeline/filterChoices.sync";
import type { WhenPreset } from "~/lib/timeline/timelineFilterQuery.sync";

import { VITAL_TYPES, VITALS } from "@caretook/data/schema";
import { choiceText } from "~/lib/care-periods/periodSearch";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { keepAvailable } from "~/lib/timeline/filterChoices.sync";
import { WHEN_PRESETS } from "~/lib/timeline/timelineFilterQuery.sync";
import { TIMELINE_KINDS } from "~/lib/timeline/timelineFilters";
import {
  CUSTOM_WHEN,
  INVOLVED_SECTION,
  involvedChoiceId,
  KIND_SECTION,
  LOGGED_BY_SECTION,
  nameChoiceId,
  SYMPTOM_SECTION,
  TAG_SECTION,
  VITAL_SECTION,
  WHEN_SECTION,
} from "~/lib/timeline/timelineFilterSet";

// The timeline's filter sheet as the shared model's sections (`ui/filters`),
// from the group's data: Kind (vital types under Vitals, symptom types under
// Symptoms), When (presets, care periods, custom dates), Logged by, Involved
// (members, then typed names) and Tag (while the group has tags). Option ids are the URL's
// (`lib/timeline/timelineFilterSet`). A choice that is on keeps its chip even
// when the data no longer offers it. A person, tag or type with no entries
// under the other sections' choices goes once `available` says so
// (`keepAvailable`). Pure, so the screen stays thin.

/** A member, as the people sections show them. */
export type FilterMember = { userId: string; name: string | null; image: string | null };

export type TimelineSectionData = {
  /** The vital types the group has readings of (any order). */
  vitalTypes: readonly string[];
  /** The group's symptom catalog, each with whether it has live symptoms (`symptomFilterQuery`). */
  symptomTypes: readonly { id: string; name: string; used: number }[];
  /** The group's care periods, newest first. */
  periods: readonly PeriodChoice[];
  members: readonly FilterMember[];
  /** The typed names on the group's entries (`useGroupTypedNames`). */
  names: readonly string[];
  /** The group's tags, A to Z. */
  tags: readonly { id: string; name: string }[];
};

export const WHEN_LABELS: Record<WhenPreset, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "3m": "Last 3 months",
};

/** A folded section's line while nothing is on in it. */
export const TIMELINE_ANY_LABELS: Readonly<Record<string, string>> = {
  [KIND_SECTION]: "All kinds",
  [WHEN_SECTION]: "Any time",
  [LOGGED_BY_SECTION]: "Anyone",
  [INVOLVED_SECTION]: "Anyone",
  [TAG_SECTION]: "Any tag",
};

const FORMER_MEMBER = "Former member";
const REMOVED_SYMPTOM = "Removed symptom";

const byName = (a: FilterMember, b: FilterMember) => (a.name ?? "").localeCompare(b.name ?? "");

/**
 * `options`, then an option for each id on in `sectionId` that none of them is
 * (`extra` names it). Ids compare lower-cased, as the URL keeps them.
 */
const withChosen = (
  options: FilterSheetOption[],
  state: FilterState,
  sectionId: string,
  extra: (id: string) => FilterSheetOption | null,
) => [
  ...options,
  ...(state.chosen[sectionId] ?? []).flatMap((id) =>
    options.some((o) => o.id.toLowerCase() === id.toLowerCase()) ? [] : (extra(id) ?? []),
  ),
];

const memberOption = (m: FilterMember, id: string): FilterSheetOption => {
  const name = m.name || FORMER_MEMBER;
  return { id, label: name, person: { id: m.userId, name, image: m.image } };
};

/** A member no longer in the group, still chosen: named as a former one. */
const formerOption = (id: string): FilterSheetOption | null =>
  id.startsWith("name:") ? null : { id, label: FORMER_MEMBER, person: { id, name: FORMER_MEMBER } };

const sub = (id: string, title: string, options: FilterSheetOption[]): FilterSheetSection | undefined =>
  options.length ? { id, title, pick: "any", options } : undefined;

/** The timeline's filter sections, in the sheet's order, without the choices `available` rules out. */
export function timelineFilterSections(
  data: TimelineSectionData,
  state: FilterState,
  available: AvailableChoices | null = null,
): FilterSheetSection[] {
  const chosen = (section: string) => state.chosen[section] ?? [];
  const vitals = VITAL_TYPES.filter((t) => data.vitalTypes.includes(t) || chosen(VITAL_SECTION).includes(t));
  const chosenSymptoms = chosen(SYMPTOM_SECTION).map((id) => id.toLowerCase());
  const symptoms = withChosen(
    data.symptomTypes
      .filter((t) => t.used || chosenSymptoms.includes(t.id.toLowerCase()))
      .map((t) => ({ id: t.id.toLowerCase(), label: t.name })),
    state,
    SYMPTOM_SECTION,
    (id) => ({ id, label: REMOVED_SYMPTOM }),
  );
  const kinds = TIMELINE_KINDS.map((kind): FilterSheetOption => {
    const nested =
      kind === "vital"
        ? sub(
            VITAL_SECTION,
            "Vital type",
            vitals.map((t) => ({ id: t, label: VITALS[t].label })),
          )
        : kind === "symptom"
          ? sub(SYMPTOM_SECTION, "Symptom", symptoms)
          : undefined;
    return { id: kind, label: KIND_META[kind].plural, ...(nested && { sub: nested }) };
  });
  const members = [...data.members].sort(byName);
  const involved = withChosen(
    [
      ...members.map((m) => memberOption(m, involvedChoiceId({ userId: m.userId }))),
      ...data.names.map((name) => ({
        id: nameChoiceId(name),
        label: name,
        person: { id: nameChoiceId(name), name },
      })),
    ],
    state,
    INVOLVED_SECTION,
    (id) =>
      id.startsWith("name:")
        ? { id, label: id.slice("name:".length), person: { id, name: id.slice("name:".length) } }
        : formerOption(id),
  );
  const tags = data.tags.map((t) => ({ id: t.id.toLowerCase(), label: t.name }));
  const sections: FilterSheetSection[] = [
    { id: KIND_SECTION, title: "Kind", pick: "any", options: kinds },
    {
      id: WHEN_SECTION,
      title: "When",
      pick: "one",
      options: [
        ...WHEN_PRESETS.map((id) => ({ id, label: WHEN_LABELS[id] })),
        ...data.periods.map((p) => ({ id: p.id.toLowerCase(), label: choiceText(p) })),
        { id: CUSTOM_WHEN, label: "Custom dates", range: true },
      ],
    },
    {
      id: LOGGED_BY_SECTION,
      title: "Logged by",
      pick: "any",
      people: true,
      options: withChosen(
        members.map((m) => memberOption(m, m.userId.toLowerCase())),
        state,
        LOGGED_BY_SECTION,
        formerOption,
      ),
    },
    { id: INVOLVED_SECTION, title: "Involved", pick: "any", people: true, options: involved },
    // No tags, no Tag section.
    ...(tags.length ? [{ id: TAG_SECTION, title: "Tag", pick: "any" as const, options: tags }] : []),
  ];
  return keepAvailable(sections, available, state);
}
