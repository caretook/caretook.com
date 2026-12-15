import type { ReactNode } from "react";
import type { ActionChip } from "../chips";
import type { FilterSheetOption, FilterSheetSection, FilterState } from "../filterModel";

import { Check } from "lucide-react";
import { useId } from "react";
import { AvatarStack } from "../AvatarStack";
import { Chevron } from "../Chevron";
import { ChipGroup } from "../ChipGroup";
import { Collapse } from "../Collapse";
import { Field } from "../Field";
import { foldedSummary, toggle } from "../filterModel";
import { ICON_SM, TITLE_SUB } from "../styles";
import { UserAvatar } from "../UserAvatar";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/** What every section of one sheet shares: the whole tree, the state, and how a chip looks and changes it. */
export type FoldContext = {
  sections: readonly FilterSheetSection[];
  state: FilterState;
  onChange: (next: FilterState) => void;
  /** A chip's mark (a kind's icon, a tag's swatch, a member's avatar); null: the person's avatar, if any. */
  optionIcon?: (sectionId: string, option: FilterSheetOption) => ReactNode;
};

/**
 * One section's chips: each a toggle (`aria-pressed`) that always leads with
 * its mark (the caller's `optionIcon`, else the person's avatar in their
 * look), on or off; on is the pressed chip with a small check after the label.
 */
function Chips({ section, ctx }: { section: FilterSheetSection; ctx: FoldContext }) {
  const on = ctx.state.chosen[section.id] ?? [];
  const actions = section.options.map((option): ActionChip => {
    const pressed = on.includes(option.id);
    return {
      id: option.id,
      label: option.label,
      pressed,
      leading:
        ctx.optionIcon?.(section.id, option) ??
        (option.person && <UserAvatar {...option.person} size="xs" />),
      trailing: pressed && <Check aria-hidden="true" data-filter-on="" className={ICON_SM} />,
      data: { "data-filter-option": option.id },
      onPress: () => ctx.onChange(toggle(ctx.sections, ctx.state, section.id, option.id)),
    };
  });
  return <ChipGroup label={section.title} actions={actions} />;
}

/** The range's ends, as `FilterRange` names them. */
const RANGE_ENDS = ["from", "to"] as const;

/** The custom range's two whole-day fields; an emptied field opens that end. */
function RangeFields({ ctx }: { ctx: FoldContext }) {
  const t = useText(common);
  const range = ctx.state.range ?? {};
  const set = (end: "from" | "to", value: string) => {
    const next = { ...range, [end]: value || undefined };
    const kept = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
    ctx.onChange({ ...ctx.state, range: kept });
  };
  return (
    <div className="mt-3 grid grid-cols-2 gap-3" data-filter-range="">
      {RANGE_ENDS.map((end) => (
        <Field
          key={end}
          kind="input"
          label={end === "from" ? t("kit.filterSheet.from") : t("kit.filterSheet.to")}
        >
          {(control) => (
            <input
              {...control}
              type="date"
              value={range[end] ?? ""}
              onChange={(e) => set(end, e.target.value)}
            />
          )}
        </Field>
      ))}
    </div>
  );
}

/** A section's chips, then each chosen option's sub-choices in place, then the range when its option is on. */
function Panel({ section, ctx }: { section: FilterSheetSection; ctx: FoldContext }) {
  const on = ctx.state.chosen[section.id] ?? [];
  const chosen = section.options.filter((o) => on.includes(o.id));
  return (
    <div className="pb-4">
      <Chips section={section} ctx={ctx} />
      {chosen.map(
        ({ id, sub }) =>
          sub && (
            <div key={id} className="border-base-300 mt-3 ms-2 border-s ps-3" data-filter-sub={sub.id}>
              <h4 className="text-muted mb-1.5 text-sm font-medium">{sub.title}</h4>
              <Chips section={sub} ctx={ctx} />
            </div>
          ),
      )}
      {chosen.some((o) => o.range) && <RangeFields ctx={ctx} />}
    </div>
  );
}

/** A folded section's line: what is on (a person section's stack first), or `anyLabel`. */
function Summary({
  section,
  state,
  anyLabel,
}: {
  section: FilterSheetSection;
  state: FilterState;
  anyLabel: string;
}) {
  const labels = foldedSummary(section, state);
  if (labels.length === 0)
    return (
      <span className="text-faint truncate text-sm" data-filter-summary="">
        {anyLabel}
      </span>
    );
  const on = state.chosen[section.id] ?? [];
  const people = section.people
    ? section.options.filter((o) => on.includes(o.id)).map((o) => o.person ?? { id: o.id, name: o.label })
    : [];
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm">
      {people.length > 0 && (
        <span aria-hidden="true" className="shrink-0">
          <AvatarStack label={labels.join(", ")} people={people} size="xs" />
        </span>
      )}
      <span className="truncate" data-filter-summary="">
        {labels.join(", ")}
      </span>
    </span>
  );
}

/**
 * One section of the filter sheet: its title as a disclosure (`foldable`)
 * that, folded, names what is on; or, unfoldable, a plain heading over its
 * chips (a short sheet).
 */
export function FilterFold({
  section,
  ctx,
  open,
  foldable,
  onFold,
  anyLabel,
}: {
  section: FilterSheetSection;
  ctx: FoldContext;
  open: boolean;
  foldable: boolean;
  onFold: () => void;
  anyLabel: string;
}) {
  const id = useId();
  if (!foldable)
    return (
      <section data-filter-section={section.id} className="pt-3">
        <h3 className={`${TITLE_SUB} mb-2`}>{section.title}</h3>
        <Panel section={section} ctx={ctx} />
      </section>
    );
  return (
    <section data-filter-section={section.id}>
      <h3 className={TITLE_SUB}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onFold}
          className="flex min-h-11 w-full items-center gap-3 text-start"
        >
          <span className="shrink-0">{section.title}</span>
          <span className="ms-auto flex min-w-0 justify-end font-normal">
            {!open && <Summary section={section} state={ctx.state} anyLabel={anyLabel} />}
          </span>
          <Chevron open={open} closed="down" />
        </button>
      </h3>
      <Collapse open={open} id={id}>
        <Panel section={section} ctx={ctx} />
      </Collapse>
    </section>
  );
}
