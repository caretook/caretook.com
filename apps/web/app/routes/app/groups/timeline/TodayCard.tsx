import type { UnitChoices, VitalReading } from "@caretook/data/schema";
import type { LatestVital } from "~/lib/core/rpc";
import type { TodaySummary } from "./todayStatus";
import type { TimelineData } from "./useTimelineData";

import { labelWords, timelineToday } from "@caretook/data/i18n";
import { vital as vitalLabels } from "@caretook/data/labels/vitals";
import { readingParts, VITAL_TYPES } from "@caretook/data/schema";
import { CalendarClock, ListTodo } from "lucide-react";
import { Link } from "react-router";
import { RepeatMark } from "~/components/entry";
import { TodoRepeatMark } from "~/components/todos";
import { Chevron, Collapse, GHOST_BG } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { nextEventTitle, nextStripText } from "~/lib/appointments/upcomingLabels";
import { todoStripText, todoStripWho } from "~/lib/todos/todoStrip";
import { KIND_META } from "~/lib/timeline/entryDisplay";
import { COLUMN_CAP } from "./layout";
import { TodayMedicationsRow } from "./TodayMedicationsRow";
import { TodayRoleRows } from "./TodayRoleRows";
import { TodayRow, TodayRowSkeleton } from "./TodayRow";
import { useTodayCard } from "./useTodayCard";

const VitalsIcon = KIND_META.vital.Icon;

/**
 * As many equal columns as the card's own width fits (not the window's: a side panel narrows the card), each wide
 * enough for a reading, its unit and its age on one line (10.5rem). A narrower card gets two, half its width each,
 * down to 8rem (a long reading's age then goes under it), then one. `auto-fill` keeps the empty columns, so a few
 * vitals stay at the left. In rem, so large text gets fewer columns.
 */
const VITALS_GRID =
  "grid gap-x-3 gap-y-1 grid-cols-[repeat(auto-fill,minmax(min(100%,clamp(8rem,50%_-_0.5rem,10.5rem)),1fr))]";

/**
 * The collapsed card's line: "3 overdue" in red and "2 due soon" in orange
 * first, never cut off, then the rest, cut off with an ellipsis when it
 * doesn't fit. Nothing when there's nothing to say.
 */
function SummaryLine({ summary: { overdue, soon, rest } }: { summary: TodaySummary }) {
  const parts = [
    overdue && { text: overdue, className: "text-error-ink shrink-0 font-semibold", data: "overdue" },
    soon && { text: soon, className: "text-warning-ink shrink-0 font-semibold", data: "soon" },
    rest && {
      text: rest,
      className: "text-muted min-w-0 overflow-hidden text-ellipsis",
      data: "rest",
    },
  ].filter((p) => !!p);
  if (!parts.length) return null;
  return (
    <span className="flex min-w-0 whitespace-pre" data-today-summary>
      {parts.map((p, i) => (
        <span key={p.data} className={p.className} data-summary-part={p.data}>
          {i > 0 && <span className="text-faint"> · </span>}
          {p.text}
        </span>
      ))}
    </span>
  );
}

/**
 * A reading with its unit much smaller, so it and its age fit one line of half a phone (B-2914). Only here: every
 * other place shows `formatReading`'s text, the same words in the same order. In rem, so it grows with large text.
 */
function Reading({ reading, units }: { reading: VitalReading; units: UnitChoices }) {
  const { before, unit, after } = readingParts(reading, units, useWords());
  return (
    <>
      {before}
      {unit && <span className="text-muted text-[0.625rem] font-normal">{unit}</span>}
      {after}
    </>
  );
}

/**
 * The Today card (B-169), above the full timeline: one row each for the
 * latest vitals, the next appointment, your next role and the roles still
 * needed this week (`TodayRoleRows`), the medications due and the todos
 * overdue (or due today), each hidden when it has nothing, each tinted by its
 * status (`todayStatus`) and ending in "See all ›" to its full view (the
 * vitals row instead shows every latest reading, in as many columns as fit, in
 * `VITAL_TYPES` order). Its header collapses it to one line ("3 overdue · 2 due soon · BP
 * 130/85 mmHg · 1 event"): collapsed on every load, a tap opening it for the
 * page view, its rows sliding open and shut (`Collapse`, the chevron turning,
 * like a day's summary). Viewers see it too (without Given all). The whole card hides
 * once every row is known to be empty.
 */
export function TodayCard({
  groupId,
  canWrite,
  latestVitals,
  next,
  now,
  units,
}: {
  groupId: string;
  canWrite: boolean;
  latestVitals: LatestVital[];
  next: TimelineData["next"];
  /** The history's end: where "next" is worked out from. */
  now: Date;
  units: UnitChoices;
}) {
  const t = useText(timelineToday);
  const words = useWords();
  const format = useFormat();
  const today = useTodayCard({ groupId, latestVitals, next, units });
  if (today.empty) return null;
  const { collapsed, status, todos } = today;
  const vitals = [...today.vitals].sort(
    (a, b) => VITAL_TYPES.indexOf(a.reading.type) - VITAL_TYPES.indexOf(b.reading.type),
  );
  const nextTitle = (entry: Parameters<typeof nextEventTitle>[0]) => nextEventTitle(entry, now);
  const nextText = nextStripText(next, now, {}, nextTitle);
  const todo = todos.strip && { ...todoStripText(todos.strip, words), strip: todos.strip };

  return (
    <section
      aria-labelledby="today-card-heading"
      data-today-card
      data-collapsed={collapsed ? "" : undefined}
      className={`rounded-box border-base-300 bg-base-100 overflow-hidden border ${COLUMN_CAP}`}
    >
      <h2 id="today-card-heading" className="text-sm">
        <button
          type="button"
          className={`flex min-h-9 w-full items-center gap-2 px-3 text-left ${GHOST_BG}`}
          aria-expanded={!collapsed}
          aria-controls="today-card-rows"
          onClick={() => today.setCollapsed(!collapsed)}
          data-today-toggle
        >
          <Chevron open={!collapsed} />
          <span className="font-semibold">{t("card.heading")}</span>
          {collapsed && <SummaryLine summary={today.summary} />}
        </button>
      </h2>
      <Collapse open={!collapsed} id="today-card-rows">
        <ul className="divide-base-300 border-base-300 divide-y border-t">
          {vitals.length > 0 && (
            <TodayRow row="vitals" status={status.vitals} Icon={VitalsIcon} iconClass="text-secondary">
              <span className="sr-only">{t("card.latestVitals")} </span>
              <div className={VITALS_GRID}>
                {vitals.map(({ reading, occurredAt }) => (
                  <div
                    key={reading.type}
                    title={labelWords({ vital: vitalLabels }, reading.type, words)}
                    data-vital={reading.type}
                  >
                    <span className="font-semibold tabular-nums">
                      <Reading reading={reading} units={units} />
                    </span>{" "}
                    <time dateTime={occurredAt} className="text-faint inline-block text-xs">
                      <span className="sr-only">{format.ago(occurredAt)}</span>
                      <span aria-hidden="true">{format.age(occurredAt)}</span>
                    </time>
                  </div>
                ))}
              </div>
            </TodayRow>
          )}
          {next.next && nextText && (
            <TodayRow
              row="appointment"
              status={status.appointment}
              Icon={CalendarClock}
              seeAll={appUrls.planner(groupId)}
              seeAllLabel={t("card.seeAllPlanner")}
            >
              <Link
                to={appUrls.entry(groupId, next.next.id)}
                className="link-hover"
                aria-label={t("card.openNext", { text: nextText, title: nextTitle(next.next) })}
                data-next={next.next.id}
              >
                {nextText}
              </Link>
              <RepeatMark seriesId={next.next.seriesId} className="text-muted ms-1" />
            </TodayRow>
          )}
          <TodayRoleRows groupId={groupId} roles={today.roles} now={now} />
          <TodayMedicationsRow
            groupId={groupId}
            canWrite={canWrite}
            medications={today.medications}
            status={status.medications}
          />
          {!todos.ready ? (
            <TodayRowSkeleton row="todos" />
          ) : (
            todo && (
              <TodayRow
                row="todos"
                status={status.todos}
                Icon={ListTodo}
                stale={!todos.fresh}
                seeAll={appUrls.todos(groupId, { who: todoStripWho(todo.strip) })}
                seeAllLabel={t("card.seeAllTodos")}
              >
                <span title={todo.text} data-todo={todo.strip.todo.id} data-todo-state={todo.strip.state}>
                  <span className="font-semibold">{todo.lead}:</span> {todo.title}
                  <TodoRepeatMark todo={todo.strip.todo} className="text-muted ms-1" />
                  {todo.rest && <span> · {todo.rest}</span>}
                </span>
              </TodayRow>
            )
          )}
        </ul>
      </Collapse>
    </section>
  );
}
