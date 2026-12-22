import type { ReactNode } from "react";
import type { FoldContext } from "./FilterFold";
import type { FilterNoun, FilterSheetOption, FilterSheetSection, FilterState } from "../filterModel";

import { useState } from "react";
import { Button, Sheet, ToggleField } from "@caretook/ui";
import { FilterFold } from "./FilterFold";
import { clearAll, foldedSummary, sectionsOn } from "../filterModel";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

export type FilterSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** The model's sections, in order (`filterModel.ts`). */
  sections: readonly FilterSheetSection[];
  state: FilterState;
  /** Every chip, Clear all and the range fields hand back the whole new state. */
  onChange: (next: FilterState) => void;
  /** How many rows the state shows, for "Show N entries"; null: nothing is listed yet, and it reads "Done". */
  count: number | null;
  /** What the rows are called in "Show N …" (default: entries). */
  noun?: FilterNoun;
  /** A folded section's line while nothing is on, per section id ("Any time", "Anyone"); else "Any". */
  anyLabels?: Readonly<Record<string, string>>;
  /** A chip's mark, on or off (a kind's icon, a tag's swatch, a member's avatar); else a person's avatar. */
  optionIcon?: (sectionId: string, option: FilterSheetOption) => ReactNode;
  /** Every section unfolded on opening ("Keep sections open", the caller's saved setting). */
  keepOpen?: boolean;
  /** Shows the "Keep sections open" switch; called with its new value. */
  onKeepOpenChange?: (keepOpen: boolean) => void;
  /** Few sections: a centred card with every section open, no folding and no switch. */
  short?: boolean;
};

/** The first section, and every section with a choice on: open as the sheet opens. */
const startOpen = (sections: readonly FilterSheetSection[], state: FilterState) =>
  sections.filter((s, i) => i === 0 || foldedSummary(s, state).length > 0).map((s) => s.id);

/**
 * The shared filter sheet over `Sheet`: the model's sections as toggle chips
 * (each led by its mark; on, pressed with a check after the label), a chosen option's sub-choices nested under it, the custom
 * range's two date fields, and a pinned footer with Clear all and "Show N
 * entries" (the list's `noun`; it closes the sheet). Sections fold: the first starts open, as does
 * any with a choice on; a folded one is one line naming what is on (a
 * person section's avatars first). `keepOpen` opens them all, and the
 * switch beside them sets it. `short` is a centred card with every section open.
 * Either way the content lines up with the title.
 * The folds start over each time it opens.
 */
export function FilterSheet({ isOpen, onOpenChange, title, short = false, ...body }: FilterSheetProps) {
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      placement={short ? "center" : "full"}
      inset="title"
    >
      <FilterSheetBody {...body} short={short} onDone={() => onOpenChange(false)} />
    </Sheet>
  );
}

type BodyProps = Omit<FilterSheetProps, "isOpen" | "onOpenChange" | "title"> & {
  short: boolean;
  onDone: () => void;
};

function FilterSheetBody({
  sections,
  state,
  onChange,
  count,
  noun = "entries",
  anyLabels = {},
  optionIcon,
  keepOpen = false,
  onKeepOpenChange,
  short,
  onDone,
}: BodyProps) {
  const t = useText(common);
  const every = sections.map((s) => s.id);
  const [open, setOpen] = useState<readonly string[]>(() => (keepOpen ? every : startOpen(sections, state)));
  // The saved setting arriving (or changing) on: every section opens.
  const [wasKeepOpen, setWasKeepOpen] = useState(keepOpen);
  if (wasKeepOpen !== keepOpen) {
    setWasKeepOpen(keepOpen);
    if (keepOpen) setOpen(every);
  }
  const fold = (id: string) =>
    setOpen((now) => (now.includes(id) ? now.filter((o) => o !== id) : [...now, id]));
  const ctx: FoldContext = { sections, state, onChange, optionIcon };

  return (
    <div data-filter-sheet="">
      <div className="divide-base-300 divide-y">
        {sections.map((section) => (
          <FilterFold
            key={section.id}
            section={section}
            ctx={ctx}
            open={short || open.includes(section.id)}
            foldable={!short}
            onFold={() => fold(section.id)}
            anyLabel={anyLabels[section.id] ?? t("kit.filterSheet.any")}
          />
        ))}
      </div>
      {!short && onKeepOpenChange && (
        <div className="border-base-300 border-t pt-3">
          <ToggleField
            label={t("kit.filterSheet.keepOpen")}
            help={t("kit.filterSheet.keepOpenHelp")}
            checked={keepOpen}
            onChange={(e) => {
              if (e.target.checked) setOpen(every);
              onKeepOpenChange(e.target.checked);
            }}
          />
        </div>
      )}
      <div
        data-filter-footer=""
        className="bg-base-100 border-base-300 sticky bottom-0 z-10 mt-4 flex items-center gap-2 border-t pt-3"
      >
        {sectionsOn(sections, state) > 0 && (
          <Button variant="ghost" onClick={() => onChange(clearAll())}>
            {t("kit.filterSheet.clearAll")}
          </Button>
        )}
        <Button variant="primary" className="ms-auto" onClick={onDone}>
          {count === null
            ? t("actions.done")
            : count === 0
              ? t(`kit.filterSheet.showNone.${noun}`)
              : t(`kit.filterSheet.show.${noun}`, { count })}
        </Button>
      </div>
    </div>
  );
}
