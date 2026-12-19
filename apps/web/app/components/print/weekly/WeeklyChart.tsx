import type { WeeklyDay, WeeklySheet } from "./weeklySheet";
import type { ReactNode } from "react";

import { labelWords, medicationPrint } from "@caretook/data/i18n";
import { doseStatus } from "@caretook/data/labels/medications";
import { scheduleText } from "@caretook/data/schema";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { DOSE_MARKS } from "./weeklySheet";

// The weekly sheet itself: a header that says whose chart it is and which
// week, the legend for the marks, then one table: a row per pass and
// medication with G, S and R boxes (given, skipped, refused) and room for
// initials under each day, a line per expected dose for medications every few
// hours (its time printed, or room to write it), and blank rows with room for
// the time for as-needed medications and those whose schedule is unknown. A day
// a dose wasn't on the schedule (a change mid-week) has an empty cell. Fixed
// column widths, so it fits the page at any width; rows never split across
// printed pages (app.css).

const TABLE = "w-full table-fixed border-collapse text-left text-xs";
const CELL = "border-base-content/40 border px-1 py-1 align-top wrap-break-word sm:px-1.5";
const GROUP = "bg-base-200 border-base-content/40 border px-1.5 py-1 text-left font-semibold print:bg-white";

/**
 * One mark's box, its letter inside: separate and square, so a photo reads it.
 * `data-week-mark` is the machine letter (G, S, R); the box shows the language's.
 */
const Mark = ({ mark }: { mark: (typeof DOSE_MARKS)[number] }) => {
  const t = useText(medicationPrint);
  return (
    <span
      className="border-base-content grid size-3.5 shrink-0 place-items-center border text-[0.6rem] leading-none font-semibold sm:size-4"
      data-week-mark={mark.mark}
    >
      {t(`week.marks.${mark.state}`)}
    </span>
  );
};

/** Room to write a time in, after its label. */
const TimeLine = ({ className = "" }: { className?: string }) => {
  const t = useText(medicationPrint);
  return (
    <span className={`text-base-content/70 flex items-end gap-1 text-[0.65rem] leading-none ${className}`}>
      <span aria-hidden="true">{t("week.time")}</span>
      <span className="border-base-content/50 h-4 min-w-0 flex-1 border-b border-dotted" aria-hidden="true" />
    </span>
  );
};

/**
 * A box each for given, skipped and refused, then a line for initials: beside
 * them when there's room, so a printed row stays one line high. With `time`,
 * the dose's time above them ("" for a line to write it on).
 */
const DoseCell = ({ time }: { time?: string }) => (
  <td className={CELL} data-week-cell>
    {time !== undefined &&
      (time ? (
        <span className="mb-1 block text-[0.65rem] leading-none font-semibold" data-week-time>
          {time}
        </span>
      ) : (
        <TimeLine className="mb-1.5" />
      ))}
    <span className="flex flex-wrap items-end gap-0.5 sm:gap-1" aria-hidden="true">
      {DOSE_MARKS.map((m) => (
        <Mark key={m.mark} mark={m} />
      ))}
      <span className="border-base-content/50 h-4 min-w-6 flex-1 border-b border-dotted" data-week-initials />
    </span>
  </td>
);

/** What each mark means, above the table. */
const Legend = () => {
  const t = useText(medicationPrint);
  const words = useWords();
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-week-legend>
      <span className="font-semibold">{t("week.legend")}</span>
      {DOSE_MARKS.map((m) => (
        <span key={m.mark} className="flex items-center gap-1" data-week-legend-mark={m.mark}>
          <Mark mark={m} />
          <span>{labelWords({ doseStatus }, m.state, words)}</span>
        </span>
      ))}
      <span>{t("week.legendEnd")}</span>
    </p>
  );
};

/** Room to write the time and initials of a dose with no set time. */
const AsNeededCell = () => (
  <td className={CELL} data-week-cell>
    <TimeLine />
    <span className="mt-1.5 flex items-end gap-1 text-[0.65rem] leading-none">
      <span className="border-base-content/50 h-4 min-w-0 flex-1 border-b border-dotted" aria-hidden="true" />
    </span>
  </td>
);

const Muted = ({ children }: { children: ReactNode }) => (
  <span className="text-base-content/70 block font-normal">{children}</span>
);

const DayHeads = ({ days }: { days: WeeklyDay[] }) =>
  days.map((d) => (
    <th key={d.day} scope="col" className={`${CELL} text-center font-semibold`} data-week-day={d.day}>
      <span className="block">{d.weekday}</span>
      <span className="block font-normal">{d.date}</span>
    </th>
  ));

/** A body of blank rows, a group per medication, under its own heading. */
const BlankRows = ({
  kind,
  heading,
  medications,
  days,
}: {
  kind: "asNeeded" | "unknown";
  heading: string;
  medications: WeeklySheet["asNeeded"];
  days: WeeklyDay[];
}) =>
  medications.length > 0 && (
    <tbody data-week-group={kind}>
      <tr>
        <th scope="colgroup" colSpan={8} className={GROUP} data-week-group-name>
          {heading}
        </th>
      </tr>
      {medications.flatMap((m) =>
        Array.from({ length: m.lines }, (_, line) => (
          <tr
            key={`${m.medicationId}:${line}`}
            data-week-as-needed={kind === "asNeeded" ? m.medicationId : undefined}
            data-week-unknown={kind === "unknown" ? m.medicationId : undefined}
          >
            {line === 0 && (
              <th scope="row" rowSpan={m.lines} className={`${CELL} font-semibold`}>
                <span data-week-title>{m.title}</span>
                {m.amount && <Muted>{m.amount}</Muted>}
                {m.limit && <Muted>{m.limit}</Muted>}
              </th>
            )}
            {days.map((d) => (
              <AsNeededCell key={d.day} />
            ))}
          </tr>
        )),
      )}
    </tbody>
  );

export function WeeklyChart({ sheet }: { sheet: WeeklySheet }) {
  const t = useText(medicationPrint);
  const words = useWords();
  const empty = [sheet.groups, sheet.intervals, sheet.asNeeded, sheet.unknown].every(
    (rows) => rows.length === 0,
  );
  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-4 border p-4 sm:p-6 print:space-y-3 print:rounded-none print:border-0 print:p-0"
      aria-labelledby="week-title"
      data-print-sheet
      data-week-sheet
    >
      <header className="space-y-2">
        <h1 id="week-title" className="text-xl font-semibold">
          {t("week.title")} <span className="font-normal">{t("week.of", { week: sheet.label })}</span>
        </h1>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr_auto_1fr]">
          <dt className="font-semibold">{t("sheet.name")}</dt>
          <dd data-print-field="name">{sheet.recipient.name || t("sheet.notRecorded")}</dd>
          <dt className="font-semibold">{t("sheet.dateOfBirth")}</dt>
          <dd data-print-field="dateOfBirth">{sheet.recipient.dateOfBirth ?? t("sheet.notRecorded")}</dd>
          <dt className="font-semibold">{t("sheet.careGroup")}</dt>
          <dd data-print-field="group">{sheet.groupName}</dd>
        </dl>
      </header>

      {empty ? (
        <p className="text-base-content/70 text-sm">{t("week.none")}</p>
      ) : (
        <>
          <Legend />
          <table className={TABLE} data-week-table>
            <caption className="text-base-content/70 caption-bottom pt-1.5 text-left text-xs">
              {t("week.caption", { date: sheet.printedOn })}
            </caption>
            <colgroup>
              <col className="w-[23%]" />
              {sheet.days.map((d) => (
                <col key={d.day} className="w-[11%]" />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={`${CELL} font-semibold`}>
                  {t("week.medication")}
                </th>
                <DayHeads days={sheet.days} />
              </tr>
            </thead>
            {sheet.groups.map((group) => (
              <tbody key={group.key} data-week-group={group.key}>
                <tr>
                  <th scope="colgroup" colSpan={8} className={GROUP} data-week-group-name>
                    {group.name ? t("week.pass", { name: group.name, time: group.time }) : group.time}
                  </th>
                </tr>
                {group.rows.map((row) => (
                  <tr key={row.key} data-week-row={row.medicationId}>
                    <th scope="row" className={`${CELL} font-semibold`}>
                      <span data-week-title>{row.title}</span>
                      {row.amount && <Muted>{row.amount}</Muted>}
                    </th>
                    {sheet.days.map((d, i) =>
                      row.days[i] ? (
                        <DoseCell key={d.day} />
                      ) : (
                        <td key={d.day} className={CELL} data-week-no-dose />
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            ))}
            {sheet.intervals.length > 0 && (
              <tbody data-week-group="interval">
                <tr>
                  <th scope="colgroup" colSpan={8} className={GROUP} data-week-group-name>
                    {t("week.everyFewHours")}
                  </th>
                </tr>
                {sheet.intervals.flatMap((m) =>
                  m.lines.map((line, i) => (
                    <tr key={`${m.key}:${i}`} data-week-interval={m.medicationId}>
                      {i === 0 && (
                        <th scope="row" rowSpan={m.lines.length} className={`${CELL} font-semibold`}>
                          <span data-week-title>{m.title}</span>
                          {m.amount && <Muted>{m.amount}</Muted>}
                          <Muted>{m.rule}</Muted>
                        </th>
                      )}
                      {line.map((time, d) =>
                        time === null ? (
                          <td key={sheet.days[d]?.day ?? d} className={CELL} data-week-no-dose />
                        ) : (
                          <DoseCell key={sheet.days[d]?.day ?? d} time={time} />
                        ),
                      )}
                    </tr>
                  )),
                )}
              </tbody>
            )}
            <BlankRows
              kind="asNeeded"
              heading={t("week.asNeeded")}
              medications={sheet.asNeeded}
              days={sheet.days}
            />
            <BlankRows
              kind="unknown"
              heading={scheduleText({ type: "unknown" }, [], null, words)}
              medications={sheet.unknown}
              days={sheet.days}
            />
          </table>
        </>
      )}
    </article>
  );
}
