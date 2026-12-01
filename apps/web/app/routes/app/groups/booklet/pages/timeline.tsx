import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { UnitChoices } from "@caretook/data/schema";
import type { Filled } from "~/lib/sync/deviceRow";
import type { DeviceRow, symptomTypes } from "~/lib/sync/schema";

import { UNIT_LABEL } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { cachedSettings } from "~/lib/app-shell/me";
import { useLiveQuery } from "~/lib/sync";
import { symptomTypesQuery } from "~/lib/timeline/symptomTypes.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, WriteInLines } from "../WriteIn";

// The booklet's Timeline sheet: one landscape table to write the day on, a
// row per time (pain, temperature, blood pressure, meals, fluids, symptoms
// and notes, initials). A key above names the group's active symptoms (from
// the device's symptom catalog, live), the 0–10 pain scale and the
// temperature unit the account reads; a Shift handoff box below says who
// hands over to whom, when, and what the next person needs to know.

/** How many blank rows the table prints. */
export const TIMELINE_ROWS = 10;

/** How many lines the handoff box gives for what the next person needs to know. */
export const HANDOFF_LINES = 4;

/** The table's columns, in print order. */
export const TIMELINE_COLUMNS = [
  { id: "time", label: "Time", className: "w-20" },
  { id: "pain", label: "Pain (0–10)", className: "w-20" },
  { id: "temperature", label: "Temperature", className: "w-24" },
  { id: "blood-pressure", label: "Blood pressure", className: "w-24" },
  { id: "meals", label: "Meals", className: "w-32" },
  { id: "fluids", label: "Fluids", className: "w-24" },
  { id: "notes", label: "Symptoms and notes", className: "" },
  { id: "initials", label: "Initials", className: "w-16" },
] as const;

/** The handoff box's fields before its lines. */
export const HANDOFF_FIELDS = [
  { id: "from", label: "From" },
  { id: "to", label: "To" },
  { id: "time", label: "Time" },
] as const;

/** A catalog row as SQLite returns it: `archived` is 0 or 1. */
type SymptomRow = Filled<DeviceRow<typeof symptomTypes, "id" | "name">, "name"> & { archived: number };

type TimelineRows = { symptomRows: SymptomRow[]; temperature: UnitChoices["temperature"] };

/** The key's symptom names: the active ones, A to Z. */
export const activeSymptomNames = (rows: readonly SymptomRow[]) =>
  rows
    .filter((row) => !row.archived)
    .map((row) => row.name)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

const TITLE = "Timeline";
const MARKS =
  "Write one row each time you check in: the time, pain from 0 to 10, any readings, what was eaten and drunk, symptoms and notes, and your initials. Fill in the handoff box at the end of a shift.";
const CELL = "border-base-content/40 border px-2 py-1 align-middle";

function TimelineSheet({ groupId, initial, now }: BookletSheetProps<TimelineRows>) {
  const headingId = useId();
  const query = symptomTypesQuery(groupId);
  const symptomRows = useLiveQuery<SymptomRow>(query.sql, query.params, initial.symptomRows);
  const symptoms = useMemo(() => activeSymptomNames(symptomRows), [symptomRows]);
  const unit = UNIT_LABEL[initial.temperature];

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-timeline=""
    >
      <BookletPageHeader title={TITLE} headingId={headingId} now={now} />
      <MarksLine marks={MARKS} />
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]" data-timeline-key="">
        <dt className="font-semibold">Symptoms</dt>
        <dd data-timeline-symptoms="">
          {symptoms.length ? (
            symptoms.map((name, i) => (
              <span key={name} data-timeline-symptom="">
                {i > 0 ? ", " : ""}
                {name}
              </span>
            ))
          ) : (
            <span className="text-base-content/70">None yet: write any symptom in the notes.</span>
          )}
        </dd>
        <dt className="font-semibold">Pain</dt>
        <dd data-timeline-scale="">0 is no pain, 10 is the worst pain imaginable.</dd>
        <dt className="font-semibold">Temperature</dt>
        <dd data-timeline-unit={initial.temperature}>In {unit}.</dd>
      </dl>
      <table className="w-full border-collapse text-left" data-timeline-table="">
        <thead className="text-base-content/70 text-xs">
          <tr>
            {TIMELINE_COLUMNS.map((column) => (
              <th key={column.id} className={`${CELL} ${column.className}`}>
                {column.id === "temperature" ? `${column.label} (${unit})` : column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: TIMELINE_ROWS }, (_, n) => (
            <tr key={n} className="h-10" data-timeline-row="">
              {TIMELINE_COLUMNS.map((column) => (
                <td key={column.id} className={CELL} data-timeline-cell={column.id} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <section
        className="border-base-content/60 space-y-2 border-2 p-3 print:break-inside-avoid"
        aria-labelledby={`${headingId}-handoff`}
        data-timeline-handoff=""
      >
        <h3 id={`${headingId}-handoff`} className="font-semibold">
          Shift handoff
        </h3>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {HANDOFF_FIELDS.map((field) => (
            <span key={field.id} className="flex items-end gap-2">
              {field.label}
              <span
                className="border-base-content/60 inline-block h-7 w-40 border-b"
                aria-hidden="true"
                data-timeline-handoff-field={field.id}
              />
            </span>
          ))}
        </div>
        <p className="text-sm">What the next person needs to know</p>
        <WriteInLines count={HANDOFF_LINES} />
      </section>
    </article>
  );
}

export const page: BookletPage<TimelineRows> = {
  id: "timeline",
  order: 80,
  title: TITLE,
  purpose:
    "A sheet to write down pain, readings, meals, fluids and symptoms through the day, and shift handoffs.",
  marks: MARKS,
  orientation: "landscape",
  visible: () => true,
  load: async (db, groupId) => ({
    symptomRows: await readRows<SymptomRow>(db, symptomTypesQuery(groupId)),
    temperature: cachedSettings(db.userId).units.temperature,
  }),
  Sheet: TimelineSheet,
};
