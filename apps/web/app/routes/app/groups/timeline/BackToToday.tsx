import { timeline } from "@caretook/data/i18n";
import { useLocation } from "react-router";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { clearDay } from "~/lib/timeline/timelineFilters";
import { TimelineDayPicker } from "./TimelineDayPicker";

/**
 * The way back from a jump (`?day=`): floats above the tab bar so it stays in
 * reach far down the list, and returns to the newest entries, filters kept.
 */
export function BackToToday({ groupId }: { groupId: string }) {
  const { search } = useLocation();
  const t = useText(timeline);
  return (
    <div
      data-jump-controls=""
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 mb-(--tab-bar-height) flex justify-center gap-2 p-2 sm:mb-0 print:hidden"
    >
      <div className="pointer-events-auto flex gap-2">
        <Button
          to={appUrls.timeline(groupId, clearDay(search))}
          variant="outlined"
          size="sm"
          data-back-to-today=""
        >
          {t("back.today")}
        </Button>
        <TimelineDayPicker label={t("back.anotherDay")} floating />
      </div>
    </div>
  );
}
