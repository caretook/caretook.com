import type { ComponentProps } from "react";
import type { QuickEntrySize } from "./QuickEntryBox";

import { jot } from "@caretook/data/i18n";
import { Sparkles } from "lucide-react";
import { ICON_LG, Popover } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { QuickEntrySuggestions } from "./QuickEntrySuggestions";

const BUTTON_SIZE = { md: "sm", lg: "md" } as const;
const BUTTON_PLACE: Record<QuickEntrySize, string> = {
  md: "top-1.5 right-1.5",
  lg: "top-3 right-3",
};

/** The textarea's right padding while the button sits inside its border. */
export const SUGGEST_ROOM: Record<QuickEntrySize, string> = { md: "pr-11", lg: "pr-16" };

/**
 * The Sparkles button inside the empty box's border, at its right edge
 * (top-aligned, so it stays put as the box grows). It opens the suggestions
 * popover; a dot, and its name ("Suggestions, a med time is due"), say a due
 * pass is offered. The box shows it only while it's empty and some row has
 * something.
 */
export function QuickEntrySuggestButton({
  size,
  ...rows
}: { size: QuickEntrySize } & Omit<ComponentProps<typeof QuickEntrySuggestions>, "close">) {
  const t = useText(jot);
  const due = !!rows.onGivePass && !!rows.duePasses?.length;
  return (
    <Popover
      label={due ? t("suggest.labelDue") : t("suggest.label")}
      dialogLabel={t("suggest.label")}
      placement="bottom end"
      variant="ghost"
      size={BUTTON_SIZE[size]}
      shape="round"
      className={`absolute ${BUTTON_PLACE[size]}`}
      trigger={
        <>
          <Sparkles className={ICON_LG} aria-hidden="true" />
          {due && (
            <span
              className="bg-warning ring-base-100 absolute top-0.5 right-0.5 size-2.5 rounded-full ring-2"
              aria-hidden="true"
              data-quick-due-dot
            />
          )}
        </>
      }
    >
      {(close) => <QuickEntrySuggestions {...rows} close={close} />}
    </Popover>
  );
}
