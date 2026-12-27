import type { ReactNode } from "react";
import type { DaySummaryMode, UnitChoices } from "@caretook/data/schema";
import type { EasyModeState } from "~/lib/assistant/useEasyMode";
import type { TimelineData } from "./useTimelineData";
import type { TimelineEntryListFilters } from "./TimelineEntryList";

import { dateTimeFormat } from "@caretook/data/domain";
import { isManagerRole } from "@caretook/data/permissions";
import { QuickEntryBox } from "~/components/quick-entry";
import { Page, TITLE_PAGE } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { RemoveLastEntry } from "./RemoveLastEntry";
import { EasyNext } from "./EasyNext";
import { EasyNow } from "./EasyNow";
import { EasyTodos } from "./EasyTodos";
import { TimelineEntryList } from "./TimelineEntryList";
import { EasyModeToggle } from "./EasyModeToggle";
import { EasyTiles, EasyTilesSkeleton } from "./EasyTiles";
import { useFormat } from "~/lib/i18n/useFormat";
import { useEasyTiles } from "./useEasyTiles";
import { EASY_BLOCK } from "./layout";

/** "Thursday, November 19": today, the page's title, so it starts with a capital in every language. */
export const easyTodayText = (now: Date, locale?: string) => {
  const text = dateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric" }).format(now);
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
};

/**
 * Easy mode's timeline: one column at the full timeline's type scale titled
 * with today's date (the recipient's name is in the /app header; the demo
 * build's header has its logo there, so its name goes under the date); the Upcoming block (due passes with Given all,
 * the next appointment, which opens the next five; for viewers as text); "My todos" (mine, with big ticks;
 * viewers too); for loggers (writers and an Easy helper) the four tiles in one row and "Remove my last
 * entry", then the quick-entry box (normal size, with a hint to dictate on
 * phones and tablets beside its ?), the full timeline's search, Filter button and chips
 * (`chips`), then the timeline's rows (`TimelineEntryList`'s `easy`: the
 * full ⋯ menus and sheets for writers, and an Easy helper's on the rows they made). No strips, add menu or layout switch;
 * the /app header is reduced to match (`useEasyFrame`).
 */
export function EasyTimeline({
  data,
  units,
  mode,
  summaryMode,
  chips,
  filters,
  children,
}: {
  data: TimelineData;
  units: UnitChoices;
  mode: EasyModeState;
  /** The viewer's day summaries setting (set from the full view's header). */
  summaryMode?: DaySummaryMode;
  /** The full timeline's `FilterChips` (search, Filter, chips). */
  chips?: ReactNode;
  /** The filters and search on (the URL's), for the list. */
  filters?: TimelineEntryListFilters;
  /** The sheets over the timeline (its `Outlet`), so a card's Edit opens. */
  children?: ReactNode;
}) {
  const group = useGroup();
  const format = useFormat();
  return (
    <Page width="frame" data-easy-timeline="">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className={`${TITLE_PAGE} break-words`} data-easy-today="">
            {easyTodayText(new Date(), format.locale)}
          </h1>
          {import.meta.env.DEMO_BUILD && (
            <p className="text-muted text-base break-words">{group.displayName}</p>
          )}
        </div>
        <EasyModeToggle mode={mode} />
      </header>
      <EasyNow
        groupId={group.id}
        canWrite={mode.inputs}
        next={data.next.next ? <EasyNext next={data.next} now={data.now} nameOf={data.nameOf} /> : null}
      />
      <EasyTodos nameOf={data.nameOf} />
      {mode.inputs && (
        <div className={`space-y-3 ${EASY_BLOCK}`}>
          <LoggerTiles canChoose={isManagerRole(group.role)} />
          <RemoveLastEntry groupId={group.id} userId={group.userId} now={data.now} />
        </div>
      )}
      {mode.inputs && (
        <div className={`space-y-2 ${EASY_BLOCK}`}>
          <QuickEntryBox groupId={group.id} units={units} size="md" passChips={false} dictationLine />
        </div>
      )}
      {chips}
      <TimelineEntryList
        data={data}
        view="rows"
        units={units}
        groupId={group.id}
        canWrite={group.canWrite}
        kind={filters?.kind ?? null}
        author={filters?.author ?? null}
        vital={filters?.vital}
        symptoms={filters?.symptoms}
        tag={filters?.tag}
        choices={filters?.choices}
        search={filters?.search}
        easy
        summaryMode={summaryMode}
      />
      {children}
    </Page>
  );
}

/** The tiles: loggers only (viewers have none to tap), so only they read the tiles' data. */
function LoggerTiles({ canChoose }: { canChoose: boolean }) {
  const group = useGroup();
  const { tiles, setting, words, ready, fresh } = useEasyTiles(group.id);
  if (!ready) return <EasyTilesSkeleton />;
  return (
    <EasyTiles
      groupId={group.id}
      tiles={tiles}
      setting={setting}
      words={words}
      canChoose={canChoose}
      fresh={fresh}
    />
  );
}
