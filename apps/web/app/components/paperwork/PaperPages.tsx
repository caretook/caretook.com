import type { StillText } from "~/lib/native/textCapture";

import { scan } from "@caretook/data/i18n";
import { FileText, Square } from "lucide-react";
import { Button, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { pagesOf } from "~/lib/scan/readStill";
import { pagesSaid } from "~/lib/scan/scanFound";

/** Other pages on their way: from how many read ones up to how many, and the one in hand; null once they are sorted. */
export type ReadingOn = { from: number; to: number; page: number | null };

/**
 * How much of a paper was read, under its files, with the one button that reads on ("Read the other 14 pages") and,
 * while it does, the page in hand, a bar that starts at what was read before, and Stop in the button's place. Only
 * the start and the end are said aloud, never each page.
 */
export function PaperPages({
  text,
  left,
  beyond,
  found,
  reading,
  failed,
  onRead,
  onStop,
}: {
  /** All that was read of the files. */
  text: Pick<StillText, "pages" | "pagesRead" | "unread">;
  /** How many more pages can be read, and whether a file goes on past the last that is (`pagesLeft`). */
  left: number;
  beyond: boolean;
  /** How many rows the other pages gave; undefined before any were read. */
  found?: number;
  reading: ReadingOn | null;
  failed: boolean;
  onRead: () => void;
  onStop: () => void;
}) {
  const t = useText(scan);
  const short = pagesOf(text);
  if (!short && found === undefined) return null;
  const line = [
    short && pagesSaid(short, t),
    text.pagesRead >= text.pages && found !== undefined && t("paper.pages.all", { count: text.pages }),
    beyond && !left && t("paper.pages.most"),
    found && t("paper.pages.found", { count: found }),
  ]
    .filter(Boolean)
    .join(" ");
  const sorting = reading?.page === null;
  const now = !reading
    ? ""
    : reading.page === null
      ? t("paper.pages.sorting")
      : t("paper.pages.reading", { page: reading.page, pages: reading.to });
  return (
    <div className="space-y-1.5" data-paper-pages={reading ? (sorting ? "sorting" : "reading") : "read"}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p role="status" className={reading ? "sr-only" : "text-muted text-sm"} data-paper-pages-line="">
          {reading ? t("paper.pages.started") : line}
        </p>
        {reading && (
          <p className="text-muted text-sm" data-paper-page={reading.page ?? ""}>
            {now}
          </p>
        )}
        {reading
          ? !sorting && (
              <Button size="sm" icon={Square} onClick={onStop} data-paper-stop="">
                {t("paper.pages.stop")}
              </Button>
            )
          : left > 0 && (
              <Button size="sm" icon={FileText} onClick={onRead} data-paper-read-on="">
                {t(beyond ? "paper.pages.more" : "paper.pages.others", { count: left })}
              </Button>
            )}
      </div>
      {reading && (
        <progress
          className="progress progress-primary block h-1 w-full"
          aria-label={t("paper.pages.bar")}
          value={sorting ? undefined : (reading.page ?? reading.to) - 1}
          max={reading.to}
        />
      )}
      {failed && !reading && <Message tone="error">{t("paper.pages.failed")}</Message>}
    </div>
  );
}
