import type { EasyModeState } from "~/lib/assistant/useEasyMode";

import { timeline } from "@caretook/data/i18n";
import { PagePrint } from "~/components/print/controls";
import { PageHeader } from "~/components/ui";
import { sectionAccent } from "~/lib/app-shell/sectionAccents";
import { useText } from "~/lib/i18n/useText";
import { EasyModeToggle } from "./EasyModeToggle";

/**
 * The full timeline's "Timeline" heading, like the other sections (no
 * recipient card: the profile is in the group menu), with the "Easy mode"
 * button on its right at every width (`EasyModeToggle`; nothing when the
 * member can't toggle), then Print (the booklet's Timeline sheet). View options sits in the filter row (`FilterChips`'
 * trailing control), and the + menu is on each day's heading (`DayHeader`).
 * Centered, not `PageHeader`'s top alignment: the button's 44 px target is
 * taller than the title and would hang below it.
 */
const TIMELINE_SHEETS = ["timeline"];

export function TimelineHeader({ easyMode }: { easyMode: EasyModeState }) {
  const t = useText(timeline);
  return (
    <PageHeader
      className="items-center!"
      title={t("title")}
      actions={
        <>
          <EasyModeToggle mode={easyMode} />
          <PagePrint sheets={TIMELINE_SHEETS} />
        </>
      }
      {...sectionAccent("timeline", { easy: easyMode.easy })}
    />
  );
}
