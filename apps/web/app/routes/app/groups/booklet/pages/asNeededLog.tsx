import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { LocalMedication, MedicationRow } from "~/lib/medications/medications.sync";

import { medicationTitle, scheduleText } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, TickBox } from "../WriteIn";

// The booklet's as-needed dose log (landscape, write-in): a key of the
// current as-needed medications (name and strength, amount, and their
// schedule in words: the gap between doses and the daily limit), live from
// the device's copy; then blank rows to write each dose given, with a box
// each for whether it helped.

/** How many blank rows the log prints. */
export const AS_NEEDED_LOG_ROWS = 12;

/** The log's columns, in print order. */
export const AS_NEEDED_LOG_COLUMNS = [
  { id: "date", label: "Date", className: "w-20" },
  { id: "time", label: "Time given", className: "w-24" },
  { id: "medicine", label: "Medicine", className: "" },
  { id: "dose", label: "Dose", className: "w-24" },
  { id: "reason", label: "Reason", className: "" },
  { id: "helped", label: "Helped?", className: "w-32" },
  { id: "initials", label: "Initials", className: "w-16" },
] as const;

/** The Helped? cell's boxes. */
export const HELPED_CHOICES = [
  { id: "yes", label: "Yes" },
  { id: "a-little", label: "A little" },
  { id: "no", label: "No" },
] as const;

/** A key line: the medication with its strength, its usual amount and its schedule in words. */
export type AsNeededKeyLine = { id: string; title: string; amount: string | null; schedule: string };

/** The key: current, not deleted medications given as needed, by name. */
export const asNeededKey = (medications: readonly LocalMedication[], locale?: string): AsNeededKeyLine[] =>
  medications
    .filter((m) => !m.deletedAt && m.status === "current" && m.schedule.type === "asNeeded")
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: "base" }) || (a.id < b.id ? -1 : 1))
    .map((m) => ({
      id: m.id,
      title: medicationTitle(m),
      amount: m.dose?.trim() || null,
      schedule: scheduleText(m.schedule, [], m.dose),
    }));

const TITLE = "As-needed doses";
const MARKS =
  "Write one row for each as-needed dose given: the date and time, the medicine, the dose, why it was given and your initials. Later, tick whether it helped.";
const CELL = "border-base-content/40 border px-2 py-1 align-middle";

type AsNeededRows = MedicationRow[];

function AsNeededLogSheet({ groupId, initial, now }: BookletSheetProps<AsNeededRows>) {
  const headingId = useId();
  const query = medicationsQuery(groupId, { status: "current" });
  const rows = useLiveQuery<MedicationRow>(query.sql, query.params, initial);
  const key = useMemo(() => asNeededKey(toMedications(rows)), [rows]);

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-as-needed-log=""
    >
      <BookletPageHeader title={TITLE} headingId={headingId} now={now} />
      <MarksLine marks={MARKS} />
      <div className="text-sm" data-as-needed-key="">
        {key.length ? (
          <ul className="space-y-0.5">
            {key.map((line) => (
              <li key={line.id} data-as-needed-med={line.id}>
                <span className="font-semibold" data-as-needed-field="medication">
                  {line.title}
                </span>
                {line.amount && (
                  <span data-as-needed-field="amount">
                    {" · "}
                    {line.amount}
                  </span>
                )}
                <span className="text-base-content/70" data-as-needed-field="schedule">
                  {" · "}
                  {line.schedule}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base-content/70">No as-needed medications</p>
        )}
      </div>
      <table className="w-full border-collapse text-left" data-as-needed-table="">
        <thead className="text-base-content/70 text-xs">
          <tr>
            {AS_NEEDED_LOG_COLUMNS.map((column) => (
              <th key={column.id} className={`${CELL} ${column.className}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: AS_NEEDED_LOG_ROWS }, (_, n) => (
            <tr key={n} className="h-10" data-as-needed-row="">
              {AS_NEEDED_LOG_COLUMNS.map((column) =>
                column.id === "helped" ? (
                  <td key={column.id} className={`${CELL} text-xs`} data-as-needed-cell={column.id}>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {HELPED_CHOICES.map((choice) => (
                        <span key={choice.id} className="flex items-center gap-1">
                          <TickBox data-as-needed-box={choice.id} />
                          <span data-as-needed-box-label={choice.id}>{choice.label}</span>
                        </span>
                      ))}
                    </span>
                  </td>
                ) : (
                  <td key={column.id} className={CELL} data-as-needed-cell={column.id} />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </article>
  );
}

export const page: BookletPage<AsNeededRows> = {
  id: "as-needed-log",
  order: 90,
  title: TITLE,
  purpose:
    "A log of each as-needed dose given and whether it helped, under each medicine's gap and daily limit.",
  marks: MARKS,
  orientation: "landscape",
  visible: () => true,
  load: (db, groupId) => readRows<MedicationRow>(db, medicationsQuery(groupId, { status: "current" })),
  Sheet: AsNeededLogSheet,
};
