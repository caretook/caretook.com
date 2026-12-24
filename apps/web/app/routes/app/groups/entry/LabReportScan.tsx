import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { LabFlag } from "@caretook/data/schema";
import type { ReviewRules } from "~/lib/scan/reviewRows";
import type { LiveEntry } from "./useLiveEntry";

import { dayStart, labDaySaid } from "@caretook/data/domain";
import { common, entrySections, scan, vitalText } from "@caretook/data/i18n";
import { isLabResultsDetails, LAB_FLAGS, labTestKey } from "@caretook/data/schema";
import { useEffect, useId, useState } from "react";
import { ScanDialog, ScanReview, ScanScreen } from "~/components/scan";
import { recordAction } from "~/lib/app-shell/recentActions";
import { removeEntries } from "~/lib/assistant/quickEntry.sync";
import { formatDate } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { datedLabResults, loadLabHistoryRows } from "~/lib/timeline/labHistory.sync";
import { addLabReports } from "~/lib/timeline/labReports.sync";
import { updateEntry } from "~/lib/timeline/timeline.sync";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { numberMarks } from "./labResultsForm";
import {
  checkLabRows,
  isLabHere,
  labReader,
  labReviewFields,
  labsOnDays,
  numberPicks,
  numberReadings,
  isTwoWays,
  planLabSave,
  unreadNumbers,
} from "./labScan";

type Listed = { found: ScanRow<LabKey>[]; pages?: { read: number; pages: number } };

/**
 * The scan of a lab report into this entry's values: a PDF or pasted text on the website, a photo too in the
 * apps. What was found is checked row by row, each with its printed line; Save adds the ticked rows after the
 * values the entry has, and a new entry takes the report's day. A page with several dates is a report a date:
 * the entry in hand takes one, and each other date becomes a Lab results entry of its own. One Undo puts the
 * values back as they were and removes the entries made; the entry in hand stays. Nothing is saved before Save.
 * Loaded only when it opens.
 */
export default function LabReportScan({
  live,
  groupId,
  onDone,
}: {
  live: Pick<LiveEntry, "entry" | "isNew" | "commitResults" | "changeSchedule">;
  groupId: string;
  /** Saved or called off: the scan is over. */
  onDone: () => void;
}) {
  const said = useText(scan);
  const t = useText(entrySections);
  const kit = useText(common);
  const flags = useText(vitalText);
  const { locale } = useWords();
  const [marks] = useState(() => numberMarks(locale));
  const [listed, setListed] = useState<Listed | null>(null);
  const { entry } = live;
  // As the review opened: what it calls "already here" doesn't change under the person.
  const [results] = useState(() => (isLabResultsDetails(entry.details) ? entry.details.results : []));
  const flagWord = (flag: LabFlag) => flags(`lab.${flag}`);
  // The group's values by test and day, as the scan opened: a report scanned twice must not double the history.
  // Null until they are read: the review waits for them, since its rows are ticked once, as it opens.
  const [onDays, setOnDays] = useState<ReadonlySet<string> | null>(null);
  /** The read failed: the review opens all the same, and says nothing was checked against what is here. */
  const [unchecked, setUnchecked] = useState(false);
  const waitId = useId();
  useEffect(() => {
    let live = true;
    void loadLabHistoryRows(getSync(), groupId).then(
      (rows) => {
        if (!live) return;
        setOnDays(
          labsOnDays(
            datedLabResults(rows)
              .filter(({ entryId }) => entryId !== entry.id)
              .map(({ result, occurredAt, timeZone }) => ({
                name: result.name,
                day: dayKeyIn(occurredAt, timeZone),
              })),
          ),
        );
      },
      (error: unknown) => {
        if (!live) return;
        console.error("lab scan: the group's lab history wasn't read", error);
        setUnchecked(true);
        setOnDays(new Set());
      },
    );
    return () => {
      live = false;
    };
  }, [groupId, entry.id]);

  if (!listed)
    return (
      <ScanScreen
        readers={[labReader]}
        words={{
          title: said("labs.title"),
          sheet: said("labs.sheet"),
          how: said("labs.how"),
          nothing: said("labs.nothing"),
        }}
        onDone={({ readings, pages }) => {
          const first = readings[0];
          if (first?.rows !== "many") return onDone();
          setListed({ found: checkLabRows(first.found, marks), pages });
        }}
        onCancel={onDone}
      />
    );

  if (!onDays)
    return (
      <ScanDialog titleId={waitId} modal data-lab-history-wait="" onCancel={onDone}>
        <p id={waitId} className="p-6" role="status">
          {said("labs.checking")}
        </p>
      </ScanDialog>
    );

  const rules: ReviewRules<LabKey> = {
    name: "name",
    isHere: (values) => (isLabHere(values, results, onDays) ? "here" : false),
    // A number that reads two ways is settled by a pick, a day nobody proved by saying it: never by a look.
    // On a stored entry no day is asked: a look and a tick put the row on the entry's own.
    holds: (key, values) =>
      isTwoWays(key, values, marks) || (key === "day" && !values.day && live.isNew && !results.length),
    same: ({ name, day }) => (name?.trim() ? `${labTestKey(name)}\n${day ?? ""}` : ""),
  };
  const count = listed.found.length;
  const days = [...new Set(listed.found.flatMap(({ reading }) => reading.values.day ?? []))];
  const doubtedDays = new Set(
    listed.found.flatMap(({ reading }) =>
      // With no day read, the doubt is on the date the page names and nobody could tell.
      reading.unsure.includes("day") ? [reading.values.day ?? ""] : [],
    ),
  );
  // No day was proved for the page (`readLabReport`): it is said once for the page. A new entry's is picked in
  // the review, and its rows tick then; a stored entry keeps its date, so there the rows go on it as they are.
  // The same for the rows of an undated page beside a dated one, which nothing ties to it: their day is said.
  const undated = listed.found.filter(
    ({ reading }) => !reading.values.day && reading.unsure.includes("day"),
  ).length;
  const pickDay = (!days.length || undated > 0) && live.isNew && !results.length;
  // Rows with no day beside dated ones: on a new entry their day is asked and they are counted apart; on a
  // stored one they are a date of their own, the entry's by a tick.
  const apart = pickDay && days.length > 0;
  const dates = days.length + (undated && days.length && !pickDay ? 1 : 0);
  const several = dates > 1;
  const dated = apart ? count - undated : count;
  const dayWord = (day: string) => formatDate(`${day}T00:00:00Z`, "monthDayYear", "UTC");
  const entryDay = dayKeyIn(entry.occurredAt, entry.timeZone);
  // Where the results go is said before anything is ticked: the day they are saved under, or an entry a date.
  const where = listed.found.every(({ reading }) => isLabHere(reading.values, results, onDays))
    ? said("labs.leadHere", { count })
    : several
      ? said("labs.leadDates", { count: dated, dates })
      : days[0] && live.isNew && !results.length
        ? said("labs.leadDay", { count: dated, day: dayWord(days[0]) })
        : days[0]
          ? said("labs.leadEntryDay", { count, day: dayWord(entryDay) })
          : pickDay
            ? said("labs.leadPickDay", { count })
            : said("labs.leadNoDay", { count, day: dayWord(entryDay) });
  const whose = apart ? `${where} ${said("labs.leadUndated", { count: undated })}` : where;
  const lead = unchecked ? `${said("labs.unchecked")} ${whose}` : whose;
  const range = ({ low, high, rangeText }: Partial<Record<LabKey, string>>) =>
    rangeText
      ? flags("lab.rangeWords", { range: rangeText })
      : low && high
        ? flags("lab.range", { low, high })
        : low
          ? flags("lab.rangeFrom", { low })
          : high
            ? flags("lab.rangeUpTo", { high })
            : null;
  return (
    <ScanReview
      // On a stored entry a page no day was proved for goes on the entry's day. A row of an undated page beside
      // a dated one stays as read there: unticked, its day in doubt, and the person's tick puts it on the entry.
      found={pickDay || days.length ? listed.found : labDaySaid(listed.found, entryDay)}
      pages={listed.pages}
      rules={rules}
      fields={labReviewFields((field) => t(`labResults.${field}`), flagWord)}
      // A result a line, as the entry shows one: the value and its unit at the right, the range under the name.
      compact={{
        value: "result",
        beside: ({ unit }) => unit ?? "",
        mark: ({ flag }) =>
          (LAB_FLAGS as readonly string[]).includes(flag ?? "") ? flagWord(flag as LabFlag) : "",
        under: range,
      }}
      // A page with several dates is shown as it will be saved: an entry a date, the newest first.
      groups={{
        of: ({ day }) => day ?? "",
        // A date that may be another report's carries the "?" its rows are unticked for.
        title: (day) => `${day ? dayWord(day) : said("labs.noDay")}${doubtedDays.has(day) ? " ?" : ""}`,
        count: (count) => said("labs.count", { count }),
      }}
      words={{
        title: said("labs.found"),
        lead,
        // Earlier results a page lists are for a look, whatever their values: said once over them.
        reason: said("labs.leadPast"),
        add: (count) => said("labs.save", { count }),
        summary: ({ name }) => name ?? "",
        // A value in doubt may be right as read. A number that may be two (a mark that is a decimal's or parts
        // thousands) is never taken on a plain yes: both are offered. A number the entry's own form would refuse
        // can't be kept as it is: the one it can only be is offered, and with none it can only be retyped.
        ask: (key, values) => {
          const value = values[key];
          if (!value) return null;
          const picks = numberPicks(key, values, marks);
          if (picks.length) return { said: said("labs.askWhich", { value }), picks };
          if (!unreadNumbers(values, marks).includes(key))
            return { said: said("labs.ask", { value }), yes: said("labs.yes", { value }) };
          const likely = numberReadings(value, marks)[0];
          return likely
            ? {
                said: said("labs.askLikely", { value, likely: likely.label }),
                yes: said("labs.yes", { value: likely.label }),
                value: likely.value,
              }
            : { said: said("labs.askRead", { value }) };
        },
        hereMore: (count) => said("labs.here", { count }),
      }}
      day={pickDay ? { label: said("labs.dayLabel"), value: null, settles: "day" } : undefined}
      save={async (rows, left, all) => {
        const plan = planLabSave({
          ticked: rows,
          days: all.flatMap(({ values }) => (values.day ? [values.day] : [])),
          // As the page was read: a look (Done) clears a row's doubt, never what the page is.
          undated: undated > 0,
          entry: {
            isNew: live.isNew,
            results,
            ...(entry.occurredAt && { day: dayKeyIn(entry.occurredAt, entry.timeZone) }),
          },
          marks,
          words: {
            thousands: t("labResults.thousands"),
            notNumber: t("labResults.notNumber"),
            generic: kit("errors.generic"),
            tooMany: said("labs.tooMany"),
            twoWays: said("labs.twoWays"),
            noDay: said("labs.noDayYet"),
          },
        });
        if ("failed" in plan) return plan;
        // When the entry was, before the report's day moved it: an Undo and a refused save put it back.
        const before = { occurredAt: entry.occurredAt, endsAt: entry.endsAt ?? null, allDay: !!entry.allDay };
        if (plan.day)
          live.changeSchedule({
            occurredAt: new Date(dayStart(plan.day, entry.timeZone)).toISOString(),
            endsAt: null,
            allDay: true,
          });
        // The save's one Undo is recorded here: the field save's own would be a second line.
        if (plan.mineAdded && !(await live.commitResults(plan.mine, { undo: false, quiet: true }))) {
          if (plan.day) live.changeSchedule(before);
          return { failed: said("review.refused") };
        }
        // Each other date on the page is a report of its own.
        const reports = plan.others.map((report) => ({ ...report, id: crypto.randomUUID() }));
        const putBack = () =>
          updateEntry(
            getSync(),
            entry.id,
            {
              details: results.length ? { results } : null,
              ...(plan.day && { occurredAt: before.occurredAt, allDay: before.allDay }),
            },
            { detach: true },
          );
        if (reports.length) {
          const added = await addLabReports(getSync(), { groupId, timeZone: entry.timeZone, reports });
          if (!added.ok) {
            // Nobody is told that nothing was added while something stays.
            const back = plan.mineAdded ? await putBack() : { ok: true };
            return { failed: said("kept" in added || !back.ok ? "labs.keptSome" : "review.refused") };
          }
        }
        const entries = reports.length + (plan.mineAdded ? 1 : 0);
        recordAction({
          groupId,
          // A row in doubt that was left unticked is said: it isn't dropped without a word.
          label: [
            reports.length
              ? said("labs.addedAcross", { count: entries, values: plan.added })
              : said("labs.added", { count: plan.added }),
            ...(left ? [said("labs.notAdded", { count: left })] : []),
          ].join(" · "),
          toastData: { "data-labs-scanned": String(plan.added), "data-lab-reports": String(entries) },
          undo: async () => {
            const removed = reports.length
              ? await removeEntries(
                  getSync(),
                  reports.map(({ id }) => id),
                )
              : null;
            if (removed && !removed.ok) return removed;
            return plan.mineAdded ? putBack() : { ok: true };
          },
        });
        return { ok: true };
      }}
      onSaved={onDone}
      onCancel={onDone}
    />
  );
}
