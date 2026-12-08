import type { ReactNode } from "react";
import type { ActiveFilterChip, FilterRange, FilterSheetSection, FilterState } from "./filterModel";

import { X } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { AvatarStack } from "./AvatarStack";
import { Button } from "./Button";
import { activeChips, clearAll, sectionsOn, toggle } from "./filterModel";
import { toast } from "./toastQueue";
import { common } from "@caretook/data/i18n";
import { formatDate, formatList } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";

/** A removable chip that isn't one of the sheet's choices (the search): put after them. */
export type ActiveExtraChip = {
  id: string;
  label: string;
  /** Its accessible name. Default: "<label>: clear this filter". */
  name?: string;
  leading?: ReactNode;
  /** Its x: takes it off. */
  remove: () => void;
  /** Undo: puts it back. */
  restore: () => void;
};

/** A filter on: a soft tint of the primary colour, its x at the end (one button, the whole chip). */
const ON_CHIP =
  "motion-press inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-2.5 py-1 text-start text-sm font-semibold text-primary-ink hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const X_ICON = <X className="size-3.5 shrink-0 opacity-75" aria-hidden="true" />;

/** A custom range's days, as a chip reads them ("Jun 1 – Jun 9", "From Jun 1"). */
const dayText = (day: string) => formatDate(`${day}T00:00:00.000Z`, "monthDay", "UTC");

/** `state` with its sections and their choices in the order `before` had them, new ones after. */
function inOrderOf(state: FilterState, before: FilterState): FilterState {
  const ordered = (first: readonly string[], all: readonly string[]) => [
    ...first.filter((id) => all.includes(id)),
    ...all.filter((id) => !first.includes(id)),
  ];
  const keys = ordered(Object.keys(before.chosen), Object.keys(state.chosen));
  const chosen = Object.fromEntries(
    keys.map((key) => [key, ordered(before.chosen[key] ?? [], state.chosen[key] ?? [])]),
  );
  return { ...state, chosen };
}

/**
 * The filters on, under a list's tools (the shared sheet's `activeChips`):
 * a wrapping row of tinted chips, one per choice and one per person section
 * (its people as an `AvatarStack`, then their names), then `extra`; each
 * chip's x takes it off. Below, while a section is on, a result line: the
 * caller's `count` and Clear all. Every x and Clear all shows an Undo toast:
 * a chip's puts back only that chip's choices onto the state then in effect
 * (later changes stay); Clear all's puts back everything that was on.
 * Nothing on, nothing shows. `onChange` gets the whole new state; `icon`
 * gives a choice chip its icon (a kind's, a tag's).
 * After an x, focus stays in the row while the new state still shows a chip
 * (a section's last sub-choice leaves its parent's), else `onEmptied` (the
 * caller moves focus to its Filter button).
 */
export function ActiveFilters({
  sections,
  state,
  onChange,
  count,
  icon,
  extra = [],
  onEmptied,
}: {
  sections: readonly FilterSheetSection[];
  state: FilterState;
  onChange: (next: FilterState) => void;
  /** How many entries `state` shows; null while it is counted. */
  count: number | null;
  icon?: (chip: Extract<ActiveFilterChip, { type: "choice" }>) => ReactNode;
  extra?: readonly ActiveExtraChip[];
  onEmptied?: () => void;
}) {
  const t = useText(common);
  const row = useRef<HTMLDivElement>(null);
  const chips = activeChips(sections, state);
  const on = sectionsOn(sections, state) > 0;
  // The x pressed goes with its chip: focus stays in the row while the new state shows any, else the caller's.
  const after = (remaining: number) => {
    if (remaining > 0) row.current?.focus({ preventScroll: true });
    else onEmptied?.();
  };
  // The state and writer in effect now, for an Undo pressed after later changes.
  const latest = useRef({ state, onChange });
  useLayoutEffect(() => {
    latest.current = { state, onChange };
  }, [state, onChange]);
  const take = (chip: ActiveFilterChip, label: string) => {
    // What the x left, and the sections that still name the chip's options (a person section's options
    // are the people on, so a later render's no longer has them).
    const before = state;
    const named = sections;
    // The options this chip stands for (a person section's chip: each person on), and its range.
    const ids = chip.type === "people" ? (before.chosen[chip.sectionId] ?? []) : [chip.optionId];
    const range = chip.type === "choice" ? chip.range : undefined;
    const putBack = () => {
      const now = latest.current;
      let next = now.state;
      for (const id of ids) {
        if (!(next.chosen[chip.sectionId] ?? []).includes(id)) next = toggle(named, next, chip.sectionId, id);
      }
      now.onChange(inOrderOf(range ? { ...next, range } : next, before));
    };
    onChange(chip.without);
    // The caller may unmount this row with its last chip: an Undo then starts from what the x left.
    latest.current = { state: chip.without, onChange };
    after(activeChips(sections, chip.without).length + extra.length);
    toast({ message: t("kit.activeFilters.removed", { label }), undo: putBack });
  };
  const rangeText = (range: FilterRange) =>
    range.from && range.to
      ? `${dayText(range.from)} – ${dayText(range.to)}`
      : range.from
        ? `${t("kit.filterSheet.from")} ${dayText(range.from)}`
        : `${t("kit.filterSheet.to")} ${dayText(range.to ?? "")}`;
  const buttons = [
    ...chips.map((chip) => {
      const label =
        chip.type === "people"
          ? t("kit.activeFilters.people", {
              section: chip.label,
              names: formatList(chip.people.map((p) => p.name ?? "")),
            })
          : chip.range
            ? rangeText(chip.range)
            : chip.label;
      const leading =
        chip.type === "people" ? <AvatarStack label={label} people={chip.people} size="xs" /> : icon?.(chip);
      return { id: chip.id, label, name: undefined, leading, press: () => take(chip, label) };
    }),
    ...extra.map((chip) => ({
      ...chip,
      press: () => {
        chip.remove();
        after(chips.length + extra.length - 1);
        toast({ message: t("kit.activeFilters.removed", { label: chip.label }), undo: chip.restore });
      },
    })),
  ];
  const clear = () => {
    const before = state;
    onChange(clearAll());
    after(extra.length);
    toast({ message: t("kit.activeFilters.cleared"), undo: () => onChange(before) });
  };

  return (
    <div ref={row} tabIndex={-1} className="space-y-1 outline-none" data-active-filters="">
      {buttons.length > 0 && (
        <ul aria-label={t("kit.filtersOn")} className="flex flex-wrap gap-1.5">
          {buttons.map((chip) => (
            <li key={chip.id} className="max-w-full">
              <button
                type="button"
                className={ON_CHIP}
                aria-label={chip.name ?? t("kit.clearFilter", { label: chip.label })}
                data-active-filter={chip.id}
                onClick={chip.press}
              >
                {chip.leading}
                <span className="min-w-0 break-words">{chip.label}</span>
                {X_ICON}
              </button>
            </li>
          ))}
        </ul>
      )}
      {on && (
        <div className="text-muted flex min-h-8 items-center justify-between gap-2 text-sm">
          <span data-filter-result="">
            {count === null
              ? ""
              : count === 0
                ? t("kit.filterSheet.showNone")
                : t("kit.activeFilters.result", { count })}
          </span>
          <Button variant="ghost" size="sm" onClick={clear} data-filter-clear-all="">
            {t("kit.filterSheet.clearAll")}
          </Button>
        </div>
      )}
    </div>
  );
}
