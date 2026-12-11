import type { ReactNode } from "react";
import type { LinkChip } from "./chips";
import type { MenuEntry } from "./menuModel";
import type { StackPerson } from "./AvatarStack";

import { SEPARATOR } from "./menuModel";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";

/**
 * The filter menu's data: what callers pass to `FilterMenu`, and what it
 * works out from them (the count, the chips, the menu's entries). Pure (no
 * React Aria), so the rules are unit-tested. The URL is the state: every
 * option, chip and Clear filters is a search string the caller built.
 */

/** One choice in a filter: its label, and the search string choosing it leads to. */
export type FilterOption = { id: string; label: string; search: string };

/** One filter: a titled single choice. A section on its default counts for nothing. */
export type FilterSection = {
  id: string;
  /** The section's heading in the menu ("Status"). */
  title: string;
  options: readonly FilterOption[];
  /** The option in effect (an id that isn't an option's reads as the default). */
  current: string;
  /** The option meaning "no filter" ("All"): no count, no chip. */
  defaultId: string;
  /** The chip's text when it should read differently from the current option's label. */
  chipLabel?: string;
};

/** An extra removable chip after the sections' (the Planner's author): not counted. */
export type FilterExtraChip = {
  id: string;
  label: string;
  /** Where its ✕ goes: the search without this filter. */
  search: string;
  /** Its accessible name. Default: "<label>: clear this filter". */
  name?: string;
  /** A decorative node before the label (an avatar). */
  leading?: ReactNode;
};

/** The option in effect, unless it's the default (or not an option). */
const currentOption = (section: FilterSection) =>
  section.options.find((o) => o.id === section.current && o.id !== section.defaultId);

/** The sections off their default, with the option in effect. */
const activeSections = (sections: readonly FilterSection[]) =>
  sections.flatMap((section) => {
    const option = currentOption(section);
    return option ? [{ section, option }] : [];
  });

/** How many filters are on: sections off their default (extra chips don't count). */
export const filterCount = (sections: readonly FilterSection[]) => activeSections(sections).length;

/** The button's name (and title): "Filter", or "Filter, N on". */
export const filterButtonName = (count: number) =>
  count > 0 ? textOf(common)("kit.filterOn", { count }) : textOf(common)("kit.filter");

const clearName = (label: string) => textOf(common)("kit.clearFilter", { label });

/**
 * The chips row: one removable chip per section off its default (its ✕
 * goes to that section's default option's search), then the extra chips.
 * The chips carry no trailing ✕: the component adds it.
 */
export function filterChips(
  sections: readonly FilterSection[],
  extra: readonly FilterExtraChip[] = [],
): LinkChip[] {
  const fromSections = activeSections(sections).flatMap(({ section, option }) => {
    const back = section.options.find((o) => o.id === section.defaultId);
    if (!back) return [];
    const label = section.chipLabel ?? option.label;
    return [{ id: section.id, label, name: clearName(label), to: { search: back.search }, current: true }];
  });
  const extras = extra.map((chip) => ({
    id: chip.id,
    label: chip.label,
    name: chip.name ?? clearName(chip.label),
    to: { search: chip.search },
    current: true,
    leading: chip.leading,
  }));
  return [...fromSections, ...extras];
}

/** A menu item's id: the section's and the option's, so options in two sections never clash. */
const itemId = (section: FilterSection, option: FilterOption) => `${section.id}:${option.id}`;

export const CLEAR_FILTERS_ID = "clear-filters";

/**
 * The menu's entries: a titled single-selection section per filter (the
 * current option checked; a choice goes to its search), then, while any
 * filter is on, a separator and "Clear filters" (going to `clear`).
 */
export function filterMenuEntries(
  sections: readonly FilterSection[],
  clear: string,
  go: (search: string) => void,
): MenuEntry[] {
  const entries: MenuEntry[] = sections.map((section) => {
    const selected = currentOption(section) ?? section.options.find((o) => o.id === section.defaultId);
    return {
      type: "section",
      id: section.id,
      title: section.title,
      items: section.options.map((option) => ({ id: itemId(section, option), label: option.label })),
      selection: {
        selected: selected ? itemId(section, selected) : "",
        onChange: (id) => {
          const option = section.options.find((o) => itemId(section, o) === id);
          if (option) go(option.search);
        },
      },
    };
  });
  if (filterCount(sections) === 0) return entries;
  return [
    ...entries,
    SEPARATOR,
    { id: CLEAR_FILTERS_ID, label: textOf(common)("kit.clearFilters"), onAction: () => go(clear) },
  ];
}

/*
 * The filter sheet's model: sections of toggle chips, any of within a
 * section, all of across sections. A section is pick one (When) or pick any
 * (Kind, Tag); an option may carry a nested section (a kind's types) that
 * narrows only that option. The state is the chosen ids per section id
 * (nested sections keyed by their own ids, unique across the sheet) and a
 * custom range. Every function is pure and returns a new state; ids that
 * name no option are ignored by the counts, summaries and chips.
 */

/** A custom range's ends: whole days (`YYYY-MM-DD`), either may be open. */
export type FilterRange = { from?: string; to?: string };

/** One choice in a sheet section. */
export type FilterSheetOption = {
  id: string;
  label: string;
  /** Sub-choices that narrow only this option (Vitals' types). */
  sub?: FilterSheetSection;
  /** This option is the custom range: the state's `range` belongs to it. */
  range?: boolean;
  /** The person this option is, in a person section (for `AvatarStack`). */
  person?: StackPerson;
};

/** One section of the sheet. */
export type FilterSheetSection = {
  id: string;
  title: string;
  /** `one`: a second tap turns the choice off, a new one replaces it. `any`: each chip toggles. */
  pick: "one" | "any";
  options: readonly FilterSheetOption[];
  /** A section of people: folded and as an active chip it shows as one stack. */
  people?: boolean;
};

/** What is chosen: ids per section id, and the custom range while its option is on. */
export type FilterState = {
  chosen: Readonly<Record<string, readonly string[]>>;
  range?: FilterRange;
};

export const NO_FILTERS: FilterState = { chosen: {} };

/** A section found anywhere in the tree, with the option it is nested under. */
type Located = {
  section: FilterSheetSection;
  parent?: { section: FilterSheetSection; option: FilterSheetOption };
};

function locate(sections: readonly FilterSheetSection[], id: string): Located | undefined {
  for (const section of sections) {
    if (section.id === id) return { section };
    for (const option of section.options) {
      if (option.sub?.id === id) return { section: option.sub, parent: { section, option } };
    }
  }
  return undefined;
}

const idsIn = (state: FilterState, sectionId: string) => state.chosen[sectionId] ?? [];

/** The section's chosen options, in the section's order (unknown ids skipped). */
const chosenOptions = (section: FilterSheetSection, state: FilterState) => {
  const ids = idsIn(state, section.id);
  return section.options.filter((o) => ids.includes(o.id));
};

/** The state with `sectionId` set to `ids` (an empty list removes the key). */
function withIds(state: FilterState, sectionId: string, ids: readonly string[]): FilterState {
  const rest = Object.fromEntries(Object.entries(state.chosen).filter(([id]) => id !== sectionId));
  return { ...state, chosen: ids.length > 0 ? { ...rest, [sectionId]: ids } : rest };
}

/** The state with these options turned off: their sub-choices go, and the range with its option. */
function dropOptions(state: FilterState, options: readonly FilterSheetOption[]): FilterState {
  let next = state;
  for (const option of options) {
    if (option.sub) next = withIds(next, option.sub.id, []);
    if (option.range && next.range) next = { chosen: next.chosen };
  }
  return next;
}

/** The state with one choice set: its section's `ids` replaced, `off` options' dependants dropped. */
function setChoices(state: FilterState, section: FilterSheetSection, ids: readonly string[]): FilterState {
  const off = chosenOptions(section, state).filter((o) => !ids.includes(o.id));
  return withIds(dropOptions(state, off), section.id, ids);
}

/** Turns a nested section's parent option on (a sub-choice implies its parent). */
function withParentOn(state: FilterState, found: Located): FilterState {
  const parent = found.parent;
  if (!parent || idsIn(state, parent.section.id).includes(parent.option.id)) return state;
  const ids =
    parent.section.pick === "one"
      ? [parent.option.id]
      : [...idsIn(state, parent.section.id), parent.option.id];
  return setChoices(state, parent.section, ids);
}

/**
 * Taps a chip. Pick any: on or off. Pick one: a second tap turns it off, a
 * new choice replaces the old. Turning an option off drops its sub-choices
 * (and its range); choosing a sub-choice turns its parent on.
 */
export function toggle(
  sections: readonly FilterSheetSection[],
  state: FilterState,
  sectionId: string,
  optionId: string,
): FilterState {
  const found = locate(sections, sectionId);
  if (!found || !found.section.options.some((o) => o.id === optionId)) return state;
  const { section } = found;
  const ids = idsIn(state, section.id);
  if (ids.includes(optionId))
    return setChoices(
      state,
      section,
      ids.filter((id) => id !== optionId),
    );
  const next = setChoices(state, section, section.pick === "one" ? [optionId] : [...ids, optionId]);
  return withParentOn(next, found);
}

/**
 * Shows only one choice (a row's kind icon or avatar): its section becomes
 * just that choice, every other section kept. A sub-choice makes its parent
 * the parent section's only choice too.
 */
export function showOnly(
  sections: readonly FilterSheetSection[],
  state: FilterState,
  sectionId: string,
  optionId: string,
): FilterState {
  const found = locate(sections, sectionId);
  if (!found || !found.section.options.some((o) => o.id === optionId)) return state;
  let next = state;
  if (found.parent) next = setChoices(next, found.parent.section, [found.parent.option.id]);
  return setChoices(next, found.section, [optionId]);
}

/** Clears one section (a nested one, or a top one with all its sub-choices and range). */
export function clearSection(
  sections: readonly FilterSheetSection[],
  state: FilterState,
  sectionId: string,
): FilterState {
  const found = locate(sections, sectionId);
  if (!found) return withIds(state, sectionId, []);
  return setChoices(state, found.section, []);
}

/** Nothing chosen. */
export const clearAll = (): FilterState => NO_FILTERS;

/** How many top sections have a choice on (the Filter badge): sections, not choices. */
export const sectionsOn = (sections: readonly FilterSheetSection[], state: FilterState) =>
  sections.filter((section) => chosenOptions(section, state).length > 0).length;

/** One option's on choices, the sub-choices standing in for their parent when any are on. */
const namedChoices = (section: FilterSheetSection, state: FilterState) =>
  chosenOptions(section, state).flatMap((option) => {
    const sub = option.sub;
    const subs = sub ? chosenOptions(sub, state).map((o) => ({ section: sub, option: o })) : [];
    return subs.length > 0 ? subs : [{ section, option }];
  });

/**
 * A folded section's line: the labels of what is on (a parent's sub-choices
 * in its place), in the section's order; empty with nothing on (the sheet
 * then reads "Any time", "Anyone").
 */
export const foldedSummary = (section: FilterSheetSection, state: FilterState): string[] =>
  namedChoices(section, state).map(({ option }) => option.label);

/** One removable chip under the toolbar; `without` is the state its x leads to. */
export type ActiveFilterChip =
  | {
      type: "choice";
      /** `<section id>:<option id>`, unique across the sheet. */
      id: string;
      sectionId: string;
      optionId: string;
      label: string;
      /** The custom range, on its option's chip. */
      range?: FilterRange;
      without: FilterState;
    }
  | {
      type: "people";
      id: string;
      sectionId: string;
      /** The section's title. */
      label: string;
      people: StackPerson[];
      without: FilterState;
    };

/**
 * The active chips, in section order: one per choice (a parent's
 * sub-choices in its place), and one per person section holding its people.
 */
export function activeChips(sections: readonly FilterSheetSection[], state: FilterState): ActiveFilterChip[] {
  return sections.flatMap((section): ActiveFilterChip[] => {
    if (section.people) {
      const on = chosenOptions(section, state);
      if (on.length === 0) return [];
      const people = on.map((o) => o.person ?? { id: o.id, name: o.label });
      const without = clearSection(sections, state, section.id);
      return [
        { type: "people", id: section.id, sectionId: section.id, label: section.title, people, without },
      ];
    }
    return namedChoices(section, state).map(({ section: owner, option }) => ({
      type: "choice",
      id: `${owner.id}:${option.id}`,
      sectionId: owner.id,
      optionId: option.id,
      label: option.label,
      ...(option.range && state.range ? { range: state.range } : {}),
      without: toggle(sections, state, owner.id, option.id),
    }));
  });
}

/*
 * A list's choices in its URL: each sheet section is one search parameter,
 * repeated for pick any (`?type=a&type=b`); one value reads the same either
 * way, values that aren't a choice are dropped, and every other parameter
 * (the search box's `?q=`, the Planner's carried ones) stays in place.
 */

/** One section's place in the URL. */
export type ListChoiceSpec = {
  /** The sheet section's id. */
  section: string;
  /** Its search parameter ("kind", "tag"). */
  param: string;
  pick: "one" | "any";
  /** The values that are a choice; any other is dropped. */
  values: readonly string[];
};

/** The sheet's state from `search`: per spec, its parameter's valid values (pick one: the first). */
export function readListChoices(search: string, specs: readonly ListChoiceSpec[]): FilterState {
  const params = new URLSearchParams(search);
  const chosen: Record<string, readonly string[]> = {};
  for (const spec of specs) {
    const valid = [...new Set(params.getAll(spec.param).filter((v) => spec.values.includes(v)))];
    const ids = spec.pick === "one" ? valid.slice(0, 1) : valid;
    if (ids.length > 0) chosen[spec.section] = ids;
  }
  return { chosen };
}

/**
 * `search` with each spec's parameter holding `state`'s valid choices (in
 * the state's order; pick one: the first), where the parameter stood or else
 * at the end; nothing chosen drops it. Every other parameter is kept as it was.
 */
export function writeListChoices(
  search: string,
  specs: readonly ListChoiceSpec[],
  state: FilterState,
): string {
  const valuesOf = (spec: ListChoiceSpec) => {
    const valid = (state.chosen[spec.section] ?? []).filter((v) => spec.values.includes(v));
    return spec.pick === "one" ? valid.slice(0, 1) : [...new Set(valid)];
  };
  const bySpec = new Map(specs.map((spec) => [spec.param, valuesOf(spec)]));
  const written = new Set<string>();
  const out = new URLSearchParams();
  for (const [key, value] of new URLSearchParams(search)) {
    const values = bySpec.get(key);
    if (!values) out.append(key, value);
    else if (!written.has(key)) {
      written.add(key);
      for (const v of values) out.append(key, v);
    }
  }
  for (const [key, values] of bySpec) {
    if (!written.has(key)) for (const v of values) out.append(key, v);
  }
  const text = out.toString();
  return text ? `?${text}` : "";
}
