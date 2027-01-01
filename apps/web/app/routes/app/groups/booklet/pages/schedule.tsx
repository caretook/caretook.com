import type { ReactNode } from "react";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { Words } from "@caretook/data/i18n";
import type { LocalMedication, MedicationRow } from "~/lib/medications/medications.sync";
import type { LocalPass, PassRow } from "~/lib/medications/medicationPasses.sync";
import type { ContactRow } from "~/lib/appointments/upcomingQueries.sync";
import type { TimelineEntry } from "~/lib/core/rpc";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { SyncDb } from "~/lib/sync";

import { sheetColumns, sheetType } from "~/components/print/sheetType";
import { describedPage } from "~/lib/booklet/booklet";
import {
  medicationTitle,
  passLabel,
  scheduleText,
  scheduleWithPasses,
  slotTimes,
} from "@caretook/data/schema";
import { clockText, dateTimeFormatOf } from "@caretook/data/domain";
import { bookletLogs } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { COLUMN_GAP_MM, headingOf, itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useGroup } from "~/lib/app-shell/group";
import { isUpcoming, listedDay, upcomingOrderIn } from "~/lib/appointments/upcoming";
import { timeRange, upcomingTitle } from "~/lib/appointments/upcomingLabels";
import { upcomingQueries } from "~/lib/appointments/upcomingQueries.sync";
import { loadSchedulePasses, useSchedulePasses } from "~/lib/medications/medicationPasses.sync";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { readRows, toTimelineEntries } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader } from "../BookletPageHeader";

// The booklet's schedule sheet (read only): the day's medications by Med
// time (each with its current medications and amounts), then medications at
// times of their own by clock time, then every-few-hours and as-needed ones
// in the medications' own schedule words, then those whose schedule is
// unknown; then the Events of the next 14 days by day in the recipient's
// zone, cancelled ones left out, each with its time, place and providers.
// Every member reads it. Live.

/** How far ahead the Events reach, from the moment the booklet opened. */
export const SCHEDULE_DAYS = 14;
const DAY_MS = 86_400_000;

/** The medications' third of a printed sheet; the Events have the rest. */
const MEDICATIONS_MM = (SHEET_MM.width - COLUMN_GAP_MM) / 3;
const EVENTS_MM = SHEET_MM.width - MEDICATIONS_MM - COLUMN_GAP_MM;

export type ScheduleMedication = { id: string; title: string; amount: string | null };
/** A time of day with what's given then: a Med time (`passId`) or a time of its own. */
export type ScheduleSlotGroup = {
  key: string;
  name: string | null;
  time: string;
  medications: ScheduleMedication[];
};
/** A medication not at set times, with its schedule in words. */
export type ScheduleWorded = { id: string; title: string; amount: string | null; schedule: string };
export type ScheduleEvent = {
  id: string;
  title: string;
  time: string;
  place: string | null;
  providers: string[];
};
export type ScheduleDay = { key: string; label: string; events: ScheduleEvent[] };
export type ScheduleSheet = {
  passes: ScheduleSlotGroup[];
  times: ScheduleSlotGroup[];
  intervals: ScheduleWorded[];
  asNeeded: ScheduleWorded[];
  unknown: ScheduleWorded[];
  days: ScheduleDay[];
};

const dayFormat = dateTimeFormatOf({ weekday: "long", month: "short", day: "numeric" });
/** A calendar day ("2027-06-10") as a heading: "Thursday, Jun 10". */
const dayHeading = (day: string, locale?: string) =>
  dayFormat(locale, "UTC").format(new Date(`${day}T00:00:00Z`));

const knownZone = (zone: string | null | undefined) => {
  if (!zone) return "UTC";
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
};

/**
 * The sheet: current, live medications on the live Med times (in the day's
 * order; a Med time with none is left out), at their own times (a deleted
 * Med time's slots too, at its last time), every few hours (an interval Med
 * time's, deleted or not), as needed and of unknown schedule, each by name;
 * and the non-cancelled Events from `now` (in progress too) to
 * `SCHEDULE_DAYS` ahead, by day in `timeZone`, all-day first in a day.
 */
export const scheduleSheet = ({
  medications,
  passes,
  events,
  contacts,
  now,
  timeZone,
  locale,
  words = activeWords(),
}: {
  medications: readonly LocalMedication[];
  passes: readonly LocalPass[];
  events: readonly TimelineEntry[];
  contacts: readonly ContactRow[];
  now: Date;
  timeZone: string | null | undefined;
  locale?: string;
  /** The language the sheet's words are in; the one in use unless given. */
  words?: Words;
}): ScheduleSheet => {
  const current = medications
    .filter((m) => !m.deletedAt && m.status === "current")
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: "base" }) || (a.id < b.id ? -1 : 1));
  const livePasses = new Map(passes.filter((p) => !p.deletedAt).map((p) => [p.id, p]));
  const byPass = new Map<string, ScheduleMedication[]>();
  const byTime = new Map<string, ScheduleMedication[]>();
  const intervals: ScheduleWorded[] = [];
  const asNeeded: ScheduleWorded[] = [];
  const unknown: ScheduleWorded[] = [];
  for (const m of current) {
    const title = medicationTitle(m);
    const dose = m.dose?.trim() || null;
    const schedule = scheduleWithPasses(m.schedule, passes);
    if (schedule.type === "scheduled") {
      for (const slot of slotTimes(schedule, passes)) {
        const row = { id: m.id, title, amount: slot.amount?.trim() || dose };
        const into = slot.passId && livePasses.has(slot.passId) ? byPass : byTime;
        const key = slot.passId && livePasses.has(slot.passId) ? slot.passId : slot.time;
        into.set(key, [...(into.get(key) ?? []), row]);
      }
    } else {
      const worded = {
        id: m.id,
        title,
        amount: dose,
        schedule: scheduleText(m.schedule, passes, m.dose, words),
      };
      (schedule.type === "interval" ? intervals : schedule.type === "unknown" ? unknown : asNeeded).push(
        worded,
      );
    }
  }

  const zone = knownZone(timeZone);
  const end = now.getTime() + SCHEDULE_DAYS * DAY_MS;
  const names = new Map<string, string[]>();
  for (const c of contacts) {
    if (c.deleted_at || !c.entry_id || !c.name) continue;
    names.set(c.entry_id, [...(names.get(c.entry_id) ?? []), c.name]);
  }
  const days: ScheduleDay[] = [];
  for (const e of events
    .filter((e) => e.kind === "event" && !e.cancelledAt && isUpcoming(e, now))
    .filter((e) => new Date(e.occurredAt).getTime() < end)
    .sort(upcomingOrderIn(zone))) {
    const { key } = listedDay(e, zone);
    let day = days.at(-1);
    if (day?.key !== key) {
      day = { key, label: dayHeading(key, locale), events: [] };
      days.push(day);
    }
    day.events.push({
      id: e.id,
      title: upcomingTitle(e, words.language),
      time: timeRange(e, { locale, timeZone: zone }, words.language),
      place: e.place?.trim() || null,
      providers: names.get(e.id) ?? [],
    });
  }

  return {
    passes: [...livePasses.values()]
      .filter((p) => byPass.has(p.id))
      .map((p) => ({
        key: p.id,
        name: passLabel(p, words),
        time: p.time,
        medications: byPass.get(p.id) ?? [],
      })),
    times: [...byTime.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([time, medications]) => ({ key: time, name: null, time, medications })),
    intervals,
    asNeeded,
    unknown,
    days,
  };
};

/** The Planner's window of Events and their providers; `scheduleSheet` keeps the next 14 days. */
const eventQueries = (groupId: string, now: Date) =>
  upcomingQueries(groupId, { kind: "event", author: null }, now);

type ScheduleRows = {
  medicationRows: MedicationRow[];
  passRows: PassRow[];
  eventRows: EntryRow[];
  contactRows: ContactRow[];
};

const loadSchedule = async (db: SyncDb, groupId: string, now: Date): Promise<ScheduleRows> => {
  const events = eventQueries(groupId, now);
  const [medicationRows, passRows, eventRows, contactRows] = await Promise.all([
    readRows<MedicationRow>(db, medicationsQuery(groupId)),
    loadSchedulePasses(db, groupId),
    readRows<EntryRow>(db, events.entries),
    readRows<ContactRow>(db, events.contacts),
  ]);
  return { medicationRows, passRows, eventRows, contactRows };
};

function MedicationLines({
  rows,
  worded = true,
}: {
  rows: readonly (ScheduleMedication | ScheduleWorded)[];
  /** False under a heading that already says the schedule. */
  worded?: boolean;
}) {
  return (
    <ul className="space-y-0.5 print:space-y-0">
      {rows.map((row) => (
        <li key={row.id} data-schedule-medication={row.id}>
          <span className="font-semibold" data-schedule-field="medication">
            {row.title}
          </span>
          {row.amount && (
            <span data-schedule-field="amount">
              {" · "}
              {row.amount}
            </span>
          )}
          {worded && "schedule" in row && (
            <span className="text-base-content/70" data-schedule-field="schedule">
              {" · "}
              {row.schedule}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function Section({
  id,
  title,
  kind,
  children,
}: {
  id: string;
  title: string;
  kind: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-2 print:space-y-0" data-schedule-section={kind}>
      <h3 id={id} className={`border-base-300 border-b text-base font-semibold ${sheetType.heading}`}>
        {title}
      </h3>
      {children}
    </section>
  );
}

function ScheduleSheetView({ groupId, initial, now }: BookletSheetProps<ScheduleRows>) {
  const headingId = useId();
  const group = useGroup();
  const t = useText(bookletLogs);
  const words = useWords();
  const format = useFormat();
  const meds = medicationsQuery(groupId);
  const medicationRows = useLiveQuery<MedicationRow>(meds.sql, meds.params, initial.medicationRows);
  const passes = useSchedulePasses(groupId, initial.passRows);
  const { entries: events, contacts } = eventQueries(groupId, now);
  const eventRows = useLiveQuery<EntryRow>(events.sql, events.params, initial.eventRows);
  const contactRows = useLiveQuery<ContactRow>(contacts.sql, contacts.params, initial.contactRows);
  const timeZone = group.recipient?.timeZone;
  const sheet = useMemo(
    () =>
      scheduleSheet({
        medications: toMedications(medicationRows),
        passes,
        events: toTimelineEntries(eventRows),
        contacts: contactRows,
        now,
        timeZone,
        locale: format.locale,
        words,
      }),
    [medicationRows, passes, eventRows, contactRows, now, timeZone, format.locale, words],
  );
  const slotGroups = [...sheet.passes, ...sheet.times];
  const noMedications =
    slotGroups.length + sheet.intervals.length + sheet.asNeeded.length + sheet.unknown.length === 0;

  const worded = (title: string, rows: readonly ScheduleWorded[], withSchedule = true) =>
    rows.length
      ? [
          itemOf([
            lineOf(title, 9.5),
            ...rows.map((row) =>
              lineOf([row.title, row.amount, withSchedule && row.schedule].filter(Boolean).join(" · ")),
            ),
          ]),
        ]
      : [];
  const step = typeStep([
    [
      {
        width: MEDICATIONS_MM,
        items: [
          headingOf(t("schedule.medications")),
          ...slotGroups.map((slot) =>
            itemOf([
              lineOf(`${slot.name ?? ""} ${slot.time}`, 9.5),
              ...slot.medications.map((m) => lineOf([m.title, m.amount].filter(Boolean).join(" · "))),
            ]),
          ),
          ...worded(t("schedule.everyFewHours"), sheet.intervals),
          ...worded(t("schedule.asNeeded"), sheet.asNeeded),
          ...worded("-", sheet.unknown, false),
        ],
      },
      {
        stack: [
          { width: EVENTS_MM, items: [headingOf(t("schedule.events", { days: SCHEDULE_DAYS }))] },
          {
            width: EVENTS_MM,
            columns: 2,
            items: sheet.days.map((day) =>
              itemOf(
                [
                  lineOf(day.label, 9.5),
                  ...day.events.flatMap((event) => [
                    lineOf(`${event.time} · ${event.title}`),
                    lineOf([event.place, ...event.providers].filter(Boolean).join(", "), 9),
                  ]),
                ],
                3 + 1.6 * day.events.length,
              ),
            ),
          },
        ],
      },
    ],
  ]);

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-4 print:space-y-[4mm]"
      data-booklet-schedule=""
    >
      <BookletPageHeader title={t("schedule.title")} headingId={headingId} now={now} />
      <div className="space-y-4 print:grid print:grid-cols-[1fr_2fr] print:gap-x-[8mm] print:space-y-0">
        <Section id={`${headingId}-medications`} title={t("schedule.medications")} kind="medications">
          {noMedications && (
            <p className="text-base-content/70" data-schedule-empty="medications">
              {t("schedule.noMedications")}
            </p>
          )}
          {slotGroups.map((slot) => (
            <div
              key={slot.key}
              className="break-inside-avoid print:pb-[2.4mm]"
              data-schedule-slot={slot.name ? "pass" : "time"}
              data-schedule-key={slot.key}
            >
              <p className={`font-semibold ${sheetType.group}`}>
                {slot.name && <span data-schedule-field="name">{slot.name} </span>}
                <span data-schedule-field="time">{clockText(slot.time, words)}</span>
              </p>
              <MedicationLines rows={slot.medications} />
            </div>
          ))}
          {sheet.intervals.length > 0 && (
            <div className="break-inside-avoid print:pb-[2.4mm]" data-schedule-slot="interval">
              <p className={`font-semibold ${sheetType.group}`}>{t("schedule.everyFewHours")}</p>
              <MedicationLines rows={sheet.intervals} />
            </div>
          )}
          {sheet.asNeeded.length > 0 && (
            <div className="break-inside-avoid print:pb-[2.4mm]" data-schedule-slot="asNeeded">
              <p className={`font-semibold ${sheetType.group}`}>{t("schedule.asNeeded")}</p>
              <MedicationLines rows={sheet.asNeeded} />
            </div>
          )}
          {sheet.unknown.length > 0 && (
            <div className="break-inside-avoid print:pb-[2.4mm]" data-schedule-slot="unknown">
              <p className={`font-semibold ${sheetType.group}`}>
                {scheduleText({ type: "unknown" }, [], null, words)}
              </p>
              <MedicationLines rows={sheet.unknown} worded={false} />
            </div>
          )}
        </Section>
        <Section
          id={`${headingId}-events`}
          title={t("schedule.events", { days: SCHEDULE_DAYS })}
          kind="events"
        >
          {sheet.days.length === 0 ? (
            <p className="text-base-content/70" data-schedule-empty="events">
              {t("schedule.noEvents", { days: SCHEDULE_DAYS })}
            </p>
          ) : (
            <div className={`space-y-2 print:space-y-0 ${sheetColumns.two}`}>
              {sheet.days.map((day) => (
                <div
                  key={day.key}
                  className="break-inside-avoid print:pb-[2.4mm]"
                  data-schedule-day={day.key}
                >
                  <p
                    className={`print:border-base-content/25 font-semibold print:border-b ${sheetType.group}`}
                    data-schedule-field="day"
                  >
                    {day.label}
                  </p>
                  <ul className="divide-base-300 divide-y print:divide-y-0">
                    {day.events.map((event) => (
                      <li key={event.id} className="py-1 print:py-[0.8mm]" data-schedule-event={event.id}>
                        <p>
                          <span className="tabular-nums" data-schedule-field="time">
                            {event.time}
                          </span>
                          {" · "}
                          <span className="font-semibold" data-schedule-field="title">
                            {event.title}
                          </span>
                        </p>
                        {(event.place || event.providers.length > 0) && (
                          <p className={`text-base-content/70 text-sm ${sheetType.small}`}>
                            {event.place && <span data-schedule-field="place">{event.place}</span>}
                            {event.place && event.providers.length > 0 && " · "}
                            {event.providers.length > 0 && (
                              <span data-schedule-field="providers">
                                {t("schedule.with", { providers: format.list(event.providers) })}
                              </span>
                            )}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>
    </BookletArticle>
  );
}

export const page: BookletPage<ScheduleRows> = {
  id: "schedule",
  order: 75,
  ...describedPage((words) => {
    const t = words.of(bookletLogs);
    return {
      title: t("schedule.title"),
      purpose: t("schedule.purpose"),
      marks: null,
    };
  }),
  visible: () => true,
  load: loadSchedule,
  Sheet: ScheduleSheetView,
};
