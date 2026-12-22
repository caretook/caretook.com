import type { EasyModeState } from "~/lib/assistant/useEasyMode";

import { LayoutGrid, Type } from "lucide-react";
import { timelineToday } from "@caretook/data/i18n";
import { Button } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The one control that flips this device between the full timeline and easy
 * mode (`lib/assistant/easyModeToggle.ts`), on the right of the page header
 * in both views: "Easy mode" on the full timeline, "Full app" on the easy
 * one, the same size either way, outlined on the easy one, where every
 * button looks like one. Renders nothing when the member can't toggle
 * (`canToggle` is false for an easy role: `resolveEasyMode`).
 */
export function EasyModeToggle({ mode }: { mode: EasyModeState }) {
  const t = useText(timelineToday);
  if (!mode.canToggle) return null;
  return (
    <Button
      variant={mode.easy ? "outlined" : "ghost"}
      icon={mode.easy ? LayoutGrid : Type}
      className="min-h-11 shrink-0 text-base"
      onClick={mode.toggle}
      data-easy-toggle={mode.easy ? "full" : "easy"}
    >
      {mode.easy ? t("toggle.full") : t("toggle.easy")}
    </Button>
  );
}
