import type { ComponentProps } from "react";
import type { LabKey, ScanRow } from "@caretook/data/domain";
import type { LabFlag, LabResult } from "@caretook/data/schema";
import type { OnGrown, Read, ReviewQuestion, ReviewSaved } from "~/components/scan";
import type { ReviewRules } from "~/lib/scan/reviewRows";
import type { ScanFrom } from "~/lib/scan/scanFound";
import type { LabQuestionWords } from "~/lib/timeline/labQuestions";
import type { NumberMarks } from "~/lib/timeline/labResultsForm";
import type { LabSavePlan } from "~/lib/timeline/labScan";

import { nearLabName, askedSpecimen, labDaySaid } from "@caretook/data/domain";
import { common, entrySections, scan, vitalText } from "@caretook/data/i18n";
import { LAB_FLAGS } from "@caretook/data/schema";
import { useState } from "react";
import { ReadOn, ScanReview } from "~/components/scan";
import { formatDate } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { labQuestions, specimenOver } from "~/lib/timeline/labQuestions";
import { numberMarks } from "~/lib/timeline/labResultsForm";
import {
  asksDay,
  asksSpecimen,
  checkLabRows,
  dayPicks,
  dayReadings,
  isLabApart,
  isLabHere,
  isTwoWays,
  labDaysAsked,
  labEdited,
  labReviewFields,
  labScanKey,
  offeredDay,
  planLabSave,
  specimenNamed,
} from "~/lib/timeline/labScan";

/** A scanned report's rows, with what the group has already: each test on each day (`labsHere`). */
export type ListedLabs = ScanFrom & {
  found: readonly ScanRow[];
  onDays: ReadonlySet<string>;
  /** What the group has couldn't be read: the review says nothing was checked against it. */
  unchecked?: boolean;
};
/** The entry the results go into: a new one, or a stored one with its own day and values. */
export type LabsInto = { isNew: boolean; results: readonly LabResult[]; day: string };

type Props = {
  listed: ListedLabs;
  into?: LabsInto;
  /** The day results with none printed are saved under, where a new entry is made. */
  today: string;
  /** The day an earlier look at this page picked for it (`keep`'s second): it opens with that one. */
  keptDay?: string;
  /** The entry's values as stored now, read at Save: they may have changed since the review opened. */
  resultsNow?: () => Promise<readonly LabResult[]>;
  save: (plan: Extract<LabSavePlan, { mine: unknown }>, left: number) => Promise<ReviewSaved>;
  onSaved: (count: number) => void;
  onCancel: () => void;
  onGrown?: OnGrown;
} & Pick<ComponentProps<typeof ScanReview<LabKey>>, "step" | "kept" | "keep" | "onSkip" | "readAs" | "extra">;

/**
 * What a scanned lab report held, checked row by row before anything is saved: on a Lab results entry (Scan
 * report), and from a line of Jot's, whose results make a new entry (`into` left out). A page with several dates
 * is a report a date. A page that gave no day is never saved on one nobody chose: its day is asked once (the
 * shared review's `day`), opening on a new entry's own day, and on none from Jot, where Add waits for it. A
 * date that reads two ways ("03/04/2026", nothing saying its order) is asked once over its own rows: which day
 * it is, of the two, unless one of them is still to come. `save` writes what the ticked rows come to; this only
 * reads and plans.
 */
export function LabReportReview({ listed, kept, keptDay, keep, onGrown, ...check }: Props) {
  const { locale } = useWords();
  const [marks] = useState(() => numberMarks(locale));
  const fit = (rows: readonly ScanRow[]) => checkLabRows(rows, marks);
  return (
    <ReadOn<LabKey>
      kind="labResults"
      name="name"
      fit={fit}
      found={fit(listed.found)}
      pages={listed.pages}
      files={listed.files}
      kept={kept}
      keptDay={keptDay}
      keep={keep}
      onGrown={onGrown}
    >
      {(read) => <LabCheck {...check} listed={listed} marks={marks} read={read} />}
    </ReadOn>
  );
}

function LabCheck({
  listed,
  read: now,
  marks,
  into,
  today,
  resultsNow,
  save,
  onSaved,
  onCancel,
  ...walk
}: Omit<Props, "kept" | "keptDay" | "keep" | "onGrown"> & { read: Read<LabKey>; marks: NumberMarks }) {
  const said = useText(scan);
  const t = useText(entrySections);
  const kit = useText(common);
  const flags = useText(vitalText);
  // The latest day it can be anywhere: a reading after it is surely still to come. Never the entry's own day
  // (`today` on an entry), which may be set back.
  const [latest] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [found] = useState(() => labDaysAsked(now.found, latest));
  // As the review opened: what it calls "already here" doesn't change under the person.
  const [results] = useState(() => into?.results ?? []);
  const isNew = into?.isNew ?? true;
  const flagWord = (flag: LabFlag) => flags(`lab.${flag}`);
  const { onDays } = listed;
  const askWords: LabQuestionWords = {
    ask: (key) => said(`labs.asks.${key}`),
    label: (key) => t(`labResults.${key === "name" || key === "specimen" ? "test" : key}`),
    flag: flagWord,
    noFlag: t("labResults.noFlag"),
    specimen: { urine: said("labs.urine"), blood: said("labs.blood") },
    leaveOut: said("labs.leaveOut"),
  };

  type Row = { values: Partial<Record<LabKey, string>>; unsure: readonly LabKey[]; ticked?: boolean };
  // The page's days as its rows stand, for the save and for what is here already. Whether it has rows with none
  // is as the page was read: a look (Done) clears a row's doubt, never what the page is. Or one still waits for
  // its date's answer; an answered date is a date like any other. A line only offered says nothing of the page:
  // its day counts once it is ticked.
  // A row's place is the one it has in `found`.
  const counted = <R extends Row>(rows: readonly R[]) =>
    rows.filter((row, at) => found[at]?.doubt !== "missed" || (row.ticked && row.values.day));
  const daysOf = (rows: readonly Row[]) => ({
    days: counted(rows).flatMap(({ values }) => (values.day ? [values.day] : [])),
    undated: undated > 0 || counted(rows).some(({ values, unsure }) => !values.day && unsure.includes("day")),
  });
  // The open entry's own values say nothing of a row that will be another entry's.
  // Nor of one whose own day isn't known: it is asked first, and once said is a date of the page's, ticked or not.
  const isHere = (values: Row["values"], rows: readonly Row[]) => {
    if (values.dayApart && !values.day) return false;
    // Nor one that may be the urine test or the blood test of its name: which it is, is asked first.
    if (asksSpecimen(values)) return false;
    const page = daysOf(rows);
    if (values.dayApart && values.day) page.days.push(values.day);
    return isLabHere(values, results, onDays, isLabApart(values, page, into?.day));
  };

  const rules: ReviewRules<LabKey> = {
    name: "name",
    isHere: (values, rows) => (isHere(values, rows) ? "here" : false),
    // A number that reads two ways is settled by a pick, a day nobody proved by saying it: never by a look.
    // On a stored entry no day is asked: a look and a tick put the row on the entry's own.
    // Nor is a date that reads two ways: its question is answered over its rows.
    holds: (key, values) =>
      isTwoWays(key, values, marks) ||
      (key === "specimen" && asksSpecimen(values)) ||
      // The listed name it can only be is offered once it is known whose: a look before leaves the name in doubt.
      (key === "name" && asksSpecimen(values) && !!nearLabName(values.name ?? "")) ||
      (key === "day" && (!!dayReadings(values.dayAsked) || (!values.day && isNew && !results.length))),
    edited: (values, key) => labEdited(values, key, marks),
    follows: (values, key) => (key === "specimen" ? specimenNamed(values) : values),
    // Rows under two dates still asked about are no twins: each has its own date, whatever day it is.
    // Nor are a name in two groups that may be urine's or blood's.
    same: ({ name, day, dayAsked, dayApart, specimen, specimenAsked }) =>
      name?.trim()
        ? `${labScanKey(name)}\n${day ?? dayAsked ?? dayApart ?? ""}\n${asksSpecimen({ specimen, specimenAsked }) ? askedSpecimen(specimenAsked)?.group : ""}`
        : "",
  };
  // A line that is only offered (`missed`) is no result of the page's: nothing said of the page counts it.
  const read = found.filter(({ doubt }) => doubt !== "missed");
  const count = read.length;
  const days = [...new Set(read.flatMap(({ reading }) => reading.values.day ?? []))];
  // No day was proved for the page (`readLabReport`): it is said once for the page. A new entry's, Jot's too, is
  // picked in the review, and its rows tick then; a stored entry keeps its date, so there the rows go on it as
  // they are.
  // The same for the rows of an undated page beside a dated one, which nothing ties to it: their day is said.
  const fresh = isNew && !results.length;
  const dayless = read.filter(({ reading }) => !reading.values.day && reading.unsure.includes("day"));
  // A date printed that reads two ways is asked over its own rows, as a date of its own: the two days it may
  // be are offered there, and the page's day is asked only for rows with no such date.
  const asked = new Set(dayless.flatMap((row) => (asksDay(row) ? [row.reading.values.dayAsked] : [])));
  const unasked = dayless.filter((row) => !asksDay(row));
  const undated = unasked.length;
  // Rows whose own dates can't be read are several days': one pick for the page is none of theirs (`dayApart`).
  const waiting = unasked.filter(({ reading }) => !reading.values.dayApart).length;
  const pickDay = (waiting > 0 || (!days.length && !asked.size && !undated)) && fresh;
  const offered = offeredDay(read, asked.size > 0);
  // Rows with no day beside dated ones: on a new entry their day is asked and they are counted apart; on a
  // stored one they are a date of their own, the entry's by a tick.
  const apart = pickDay && days.length > 0;
  // On a stored entry one date alone goes on the entry's day whatever it is: nothing is asked.
  // (One date as printed: each page that prints it has its own question, where there is one.)
  const onEntry =
    !fresh && !days.length && new Set([...asked].map((one) => dayReadings(one)?.printed)).size <= 1;
  const dates = days.length + (onEntry ? 0 : asked.size) + (undated && days.length && !pickDay ? 1 : 0);
  const several = dates > 1;
  const dated = apart ? count - undated : count;
  const dayWord = (day: string) => formatDate(`${day}T00:00:00Z`, "monthDayYear", "UTC");
  const entryDay = into?.day ?? today;
  // Where the results go is said before anything is ticked: the day they are saved under, or an entry a date.
  const where = read.every(({ reading }) =>
    isHere(
      reading.values,
      found.map((row) => row.reading),
    ),
  )
    ? said("labs.leadHere", { count })
    : several
      ? said("labs.leadDates", { count: dated, dates })
      : !days[0] && (pickDay || (!onEntry && asked.size > 0))
        ? said("labs.leadNoDay", { count })
        : !into || (days[0] && isNew && !results.length)
          ? said("labs.leadDay", { count: dated, day: dayWord(days[0] ?? today) })
          : days[0]
            ? said("labs.leadDay", { count, day: dayWord(entryDay) })
            : onEntry
              ? said("labs.leadDay", { count, day: dayWord(entryDay) })
              : said("labs.leadNoDay", { count });
  const whose = apart ? `${where} · ${said("labs.leadUndated", { count: undated })}` : where;
  const lead = listed.unchecked ? `${said("labs.unchecked")} ${whose}` : whose;
  // Once every date asked about is answered, the line says where the results go, as a page that asked nothing. An
  // unread result the person filled in and ticked is one of them.
  const answered = (all: readonly Row[]) => {
    const rows = counted(all);
    const now = [...new Set(rows.flatMap(({ values }) => values.day ?? []))];
    const [day] = now;
    const more = rows.length > count;
    // So once the page's one day is picked for the rows that had none.
    if (!day || rows.some(({ values }) => !values.day)) return lead;
    // As it was read: nobody has said a day, or a stored entry's page asked none.
    if (!more && (onEntry || (!dayless.length && now.join() === days.join()))) return lead;
    const line =
      now.length > 1
        ? said("labs.leadDates", { count: rows.length, dates: now.length })
        : said("labs.leadDay", { count: rows.length, day: dayWord(!into || fresh ? day : entryDay) });
    return listed.unchecked ? `${said("labs.unchecked")} ${line}` : line;
  };
  // On a stored entry a page no day was proved for goes on the entry's day. A row of an undated page beside a
  // dated one stays as read there: unticked, its day in doubt, and the person's tick puts it on the entry.
  // Where the page's one date was read whole, only its doubt goes: the save puts its rows on the entry whatever
  // the answer, so asking would be a step for nothing. The day stays as read, one date for sure rows and others.
  const oneDate = !fresh && days.length === 1 && !asked.size && !undated;
  const shown = onEntry ? labDaySaid(found, entryDay) : oneDate ? labDaySaid(found) : found;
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
      {...walk}
      {...now.walk}
      found={shown}
      rules={rules}
      fields={labReviewFields((field) => t(`labResults.${field}`), flagWord, said("labs.dayLabel"))}
      // A result a line, as the entry shows one: the value and its unit at the right, the range under the name.
      compact={{
        value: "result",
        beside: ({ unit }) => unit ?? "",
        mark: ({ flag }) =>
          (LAB_FLAGS as readonly string[]).includes(flag ?? "") ? flagWord(flag as LabFlag) : "",
        under: range,
        short: ({ low, high, rangeText }) =>
          rangeText ?? (low && high ? `${low}–${high}` : low ? `≥ ${low}` : high ? `≤ ${high}` : null),
      }}
      // A page with several dates is shown as it will be saved: an entry a date, the newest first.
      groups={{
        of: ({ day }) => day ?? "",
        title: (day) => (day ? dayWord(day) : said("labs.noDay")),
        by: "day",
        count: (count) => said("labs.count", { count }),
        // A day read whole that nobody proved: right for all of them, or another for all. Where the page has more
        // than one, it says which tests are meant while those are few.
        confirm: (day, rows, alone) => ({
          ask: said("labs.askDayAll", { count: rows.length, day: dayWord(day) }),
          label: said("labs.dayLabel"),
          yes: said("labs.dayYes"),
          other: said("labs.dayOther"),
          ...(!alone &&
            rows.length <= 3 && {
              title: rows
                .map(({ name }) => name ?? "")
                .filter(Boolean)
                .join(", "),
            }),
        }),
        // Which day a date that reads two ways is: the two it may be, the earlier first, each said in full.
        ask: ({ dayAsked }): ReviewQuestion | null => {
          const ways = dayReadings(dayAsked);
          if (!dayAsked || !ways) return null;
          const { printed } = ways;
          return {
            key: dayAsked,
            title: printed,
            said: said("labs.askDay", { value: printed }),
            // One answer goes for its own page's dates: another page may be another report's, in another order.
            together: ways.page,
            picks: dayPicks(ways.ways, latest).map(({ way, day }) => ({
              value: day,
              way,
              label: formatDate(`${day}T00:00:00Z`, "weekdayYear", "UTC"),
            })),
          };
        },
      }}
      // A value in doubt may be right as read. A number that may be two (a mark that is a decimal's or parts
      // thousands) is never taken on a plain yes, nor one the entry's own form would refuse (`labQuestions`).
      rowQuestions={{
        of: (row) => labQuestions(row, marks, askWords),
        over: { key: "specimen", of: (row) => specimenOver(row, askWords) },
        pictures: listed.pictures,
      }}
      words={{
        title: said(isNew ? "labs.foundNew" : "labs.found"),
        lead: answered,
        // Earlier results a page lists are for a look, whatever their values: said once over them.
        reason: said("labs.leadPast"),
        add: (count) => said("labs.save", { count }),
        summary: ({ name }) => name ?? "",
        // A tick with no day could never be saved: the row asks for it first.
        needs: ({ values }) => (values.dayApart && !values.day ? "day" : null),
        hereMore: (count) => said("labs.here", { count }),
      }}
      day={
        pickDay
          ? {
              ask: said("labs.askWhen"),
              label: said("labs.dayLabel"),
              value: now.keptDay ?? null,
              settles: "day",
              isFor: ({ dayApart }) => !dayApart,
              // The report's one printed day, where its other rows have one and no date is still asked about:
              // the pages with none are most often more of the same report, so that day is one tap away.
              ...(offered && {
                offer: {
                  // The dated results' day, or a date of its own that the scan quotes as printed.
                  said: offered.printed
                    ? said("labs.askSaidDay", { value: offered.printed })
                    : said("labs.askSameDay"),
                  label: formatDate(`${offered.day}T00:00:00Z`, "weekdayYear", "UTC"),
                  value: offered.day,
                },
              }),
            }
          : undefined
      }
      save={async (rows, left, all) => {
        if (now.waits) return { failed: now.waits };
        const plan = planLabSave({
          ticked: rows,
          ...daysOf(all),
          entry: {
            isNew,
            results: (await resultsNow?.()) ?? results,
            opened: results,
            ...(into && { day: into.day }),
          },
          marks,
          words: {
            thousands: t("labResults.thousands"),
            notNumber: t("labResults.notNumber"),
            generic: kit("errors.generic"),
            tooMany: said("labs.tooMany"),
            twoWays: said("labs.twoWays"),
            noDay: said("labs.noDayYet"),
            here: said("labs.leadHere", { count: 1 }),
          },
        });
        return "failed" in plan ? plan : save(plan, left);
      }}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}
