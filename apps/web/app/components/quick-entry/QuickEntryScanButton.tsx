import type { QuickEntrySize } from "./QuickEntryBox";

import { jot } from "@caretook/data/i18n";
import { ScanButton } from "~/components/scan";
import { useText } from "~/lib/i18n/useText";

const BUTTON_SIZE = { md: "sm", lg: "md" } as const;
/** Where it sits inside the box's border: at the right edge, or left of the suggestions button when that shows. */
const BUTTON_PLACE: Record<QuickEntrySize, { alone: string; beside: string }> = {
  md: { alone: "top-1.5 right-1.5", beside: "top-1.5 right-12" },
  lg: { alone: "top-3 right-3", beside: "top-3 right-16" },
};

/** The textarea's right padding while both buttons sit inside its border. */
export const SCAN_AND_SUGGEST_ROOM: Record<QuickEntrySize, string> = { md: "pr-22", lg: "pr-30" };

/**
 * The shared Scan button inside the box's border, as the suggestions button is: the icon alone. It opens
 * Jot's scan (`QuickEntryScan`). The box shows it always, with words in it and a scan's card waiting too, to
 * people who may add medications and contacts; where nothing can scan (the website) it is the paste button.
 */
export function QuickEntryScanButton({
  size,
  beside,
  onClick,
}: {
  size: QuickEntrySize;
  /** The suggestions button shows too. */
  beside: boolean;
  onClick: () => void;
}) {
  const t = useText(jot);
  return (
    <ScanButton
      compact
      paste={t("box.paste")}
      pdf={t("box.pastePdf")}
      size={BUTTON_SIZE[size]}
      className={`absolute ${BUTTON_PLACE[size][beside ? "beside" : "alone"]}`}
      onClick={onClick}
    >
      {t("box.scan")}
    </ScanButton>
  );
}
