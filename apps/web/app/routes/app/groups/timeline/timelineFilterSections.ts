import type { FilterSheetOption, FilterSheetSection, FilterState } from "~/components/ui/filterModel";
import type { PeriodChoice } from "~/lib/care-periods/periodSearch";
import type { AvailableChoices } from "~/lib/timeline/filterChoices.sync";
import type { WhenPreset } from "~/lib/timeline/timelineFilterQuery.sync";

import { labelWords, timelineFilters, type Words } from "@caretook/data/i18n";
import { filterName } from "@caretook/data/labels/filters";
import { entryKinds } from "@caretook/data/labels/timeline";
import { vital } from "@caretook/data/labels/vitals";
import { VITAL_TYPES } from "@caretook/data/schema";
import { keepAvailable } from "~/components/ui/filterModel";
import { choiceText } from "~/lib/care-periods/periodSearch";
import { activeWords } from "~/lib/i18n/useWords";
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
// (members, saved people, then typed names) and Tag (while the group has tags). Option ids are the URL's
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
  /** The saved people without an account on the group's entries (`useGroupEntryContacts`). */
  contacts: readonly { id: string; name: string; type: string }[];
  /** The typed names on the group's entries (`useGroupTypedNames`). */
  names: readonly string[];
  /** The group's tags, A to Z (a tag's color marks its chip). */
  tags: readonly { id: string; name: string; color?: string | null }[];
};

/** The When presets' names (`words`: the language in use unless given). */
export const whenLabels = (words: Words = activeWords()): Record<WhenPreset, string> => {
  const t = words.of(timelineFilters);
  return { "7d": t("when.last7d"), "30d": t("when.last30d"), "3m": t("when.last3m") };
};

/** A folded section's line while nothing is on in it. */
export const timelineAnyLabels = (words: Words = activeWords()): Readonly<Record<string, string>> => {
  const t = words.of(timelineFilters);
  return {
    [KIND_SECTION]: t("any.kind"),
    [WHEN_SECTION]: t("any.when"),
    [LOGGED_BY_SECTION]: t("any.loggedBy"),
    [INVOLVED_SECTION]: t("any.involved"),
    [TAG_SECTION]: t("any.tag"),
  };
};

const byName = (locale: string | undefined) => (a: FilterMember, b: FilterMember) =>
  (a.name ?? "").localeCompare(b.name ?? "", locale);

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

const memberOption = (m: FilterMember, id: string, former: string): FilterSheetOption => {
  const name = m.name || former;
  return { id, label: name, person: { id: m.userId, name, image: m.image } };
};

/** A member no longer in the group, still chosen: named as a former one. */
const formerOption = (id: string, former: string): FilterSheetOption | null =>
  id.startsWith("name:") ? null : { id, label: former, person: { id, name: former } };

const sub = (id: string, title: string, options: FilterSheetOption[]): FilterSheetSection | undefined =>
  options.length ? { id, title, pick: "any", options } : undefined;

/** The timeline's filter sections, in the sheet's order, without the choices `available` rules out. */
export function timelineFilterSections(
  data: TimelineSectionData,
  state: FilterState,
  available: AvailableChoices | null = null,
  words: Words = activeWords(),
): FilterSheetSection[] {
  const t = words.of(timelineFilters);
  const former = t("former");
  const chosen = (section: string) => state.chosen[section] ?? [];
  const vitals = VITAL_TYPES.filter(
    (type) => data.vitalTypes.includes(type) || chosen(VITAL_SECTION).includes(type),
  );
  const chosenSymptoms = chosen(SYMPTOM_SECTION).map((id) => id.toLowerCase());
  const symptoms = withChosen(
    data.symptomTypes
      .filter((type) => type.used || chosenSymptoms.includes(type.id.toLowerCase()))
      .map((type) => ({ id: type.id.toLowerCase(), label: type.name })),
    state,
    SYMPTOM_SECTION,
    (id) => ({ id, label: t("removedSymptom") }),
  );
  const kinds = TIMELINE_KINDS.map((kind): FilterSheetOption => {
    const nested =
      kind === "vital"
        ? sub(
            VITAL_SECTION,
            labelWords({ filterName }, "vital", words),
            vitals.map((type) => ({ id: type, label: labelWords({ vital }, type, words) })),
          )
        : kind === "symptom"
          ? sub(SYMPTOM_SECTION, labelWords({ filterName }, "symptom", words), symptoms)
          : undefined;
    return { id: kind, label: labelWords({ entryKinds }, kind, words), ...(nested && { sub: nested }) };
  });
  const members = [...data.members].sort(byName(words.locale));
  const involved = withChosen(
    [
      ...members.map((m) => memberOption(m, involvedChoiceId({ personId: m.userId }), former)),
      ...data.contacts.map(({ id, name }) => ({
        id: involvedChoiceId({ personId: id }),
        label: name,
        person: { id, name },
      })),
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
        : formerOption(id, former),
  );
  const tags = data.tags.map((tag) => ({ id: tag.id.toLowerCase(), label: tag.name }));
  const sections: FilterSheetSection[] = [
    { id: KIND_SECTION, title: labelWords({ filterName }, "kind", words), pick: "any", options: kinds },
    {
      id: WHEN_SECTION,
      title: t("sections.when"),
      pick: "one",
      options: [
        ...WHEN_PRESETS.map((id) => ({ id, label: whenLabels(words)[id] })),
        ...data.periods.map((p) => ({ id: p.id.toLowerCase(), label: choiceText(p) })),
        { id: CUSTOM_WHEN, label: t("when.custom"), range: true },
      ],
    },
    {
      id: LOGGED_BY_SECTION,
      title: t("sections.loggedBy"),
      pick: "any",
      people: true,
      options: withChosen(
        members.map((m) => memberOption(m, m.userId.toLowerCase(), former)),
        state,
        LOGGED_BY_SECTION,
        (id) => formerOption(id, former),
      ),
    },
    { id: INVOLVED_SECTION, title: t("sections.involved"), pick: "any", people: true, options: involved },
    // No tags, no Tag section.
    ...(tags.length
      ? [
          {
            id: TAG_SECTION,
            title: labelWords({ filterName }, "tag", words),
            pick: "any" as const,
            options: tags,
          },
        ]
      : []),
  ];
  return keepAvailable(sections, available, state);
}
