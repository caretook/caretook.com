import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { UnitChoices } from "@caretook/data/schema";
import type { Filled } from "~/lib/sync/deviceRow";
import type { DeviceRow, symptomTypes } from "~/lib/sync/schema";

import { describedPage } from "~/lib/booklet/booklet";
import { booklet, bookletLogs } from "@caretook/data/i18n";
import { UNIT_LABEL } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { cachedSettings } from "~/lib/app-shell/me";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { symptomTypesQuery } from "~/lib/timeline/symptomTypes.sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, SheetTable, WriteInLines } from "../WriteIn";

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

/** The table's columns, in print order; each id is its heading's key in `bookletLogs` (`timeline.columns`). */
export const TIMELINE_COLUMNS = [
  { id: "time", className: "w-20" },
  { id: "pain", className: "w-20" },
  { id: "temperature", className: "w-24" },
  { id: "blood-pressure", className: "w-24" },
  { id: "meals", className: "w-32" },
  { id: "fluids", className: "w-24" },
  { id: "notes", className: "" },
  { id: "initials", className: "w-16" },
] as const;

/** The handoff box's fields before its lines; each id is its label's key (`timeline.handoff`). */
export const HANDOFF_FIELDS = [{ id: "from" }, { id: "to" }, { id: "time" }] as const;

/** A catalog row as SQLite returns it: `archived` is 0 or 1. */
type SymptomRow = Filled<DeviceRow<typeof symptomTypes, "id" | "name">, "name"> & { archived: number };

type TimelineRows = { symptomRows: SymptomRow[]; temperature: UnitChoices["temperature"] };

/** The key's symptom names: the active ones, A to Z. */
export const activeSymptomNames = (rows: readonly SymptomRow[], locale?: string) =>
  rows
    .filter((row) => !row.archived)
    .map((row) => row.name)
    .sort((a, b) => a.localeCompare(b, locale, { sensitivity: "base" }));

const CELL = "border-base-content/40 border px-2 py-1 align-middle";

function TimelineSheet({ groupId, initial, now }: BookletSheetProps<TimelineRows>) {
  const headingId = useId();
  const t = useText(bookletLogs);
  const shared = useText(booklet);
  const { locale } = useFormat();
  const query = symptomTypesQuery(groupId);
  const symptomRows = useLiveQuery<SymptomRow>(query.sql, query.params, initial.symptomRows);
  const symptoms = useMemo(() => activeSymptomNames(symptomRows, locale), [symptomRows, locale]);
  const unit = UNIT_LABEL[initial.temperature];

  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-timeline=""
    >
      <BookletPageHeader title={t("timeline.title")} headingId={headingId} now={now} />
      <MarksLine marks={t("timeline.marks")} />
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]" data-timeline-key="">
        <dt className="font-semibold">{t("timeline.key.symptoms")}</dt>
        <dd data-timeline-symptoms="">
          {symptoms.length ? (
            symptoms.map((name, i) => (
              <span key={name} data-timeline-symptom="">
                {i > 0 ? ", " : ""}
                {name}
              </span>
            ))
          ) : (
            <span className="text-base-content/70">{t("timeline.key.noSymptoms")}</span>
          )}
        </dd>
        <dt className="font-semibold">{t("timeline.key.pain")}</dt>
        <dd data-timeline-scale="">{t("timeline.key.painScale")}</dd>
        <dt className="font-semibold">{t("timeline.key.temperature")}</dt>
        <dd data-timeline-unit={initial.temperature}>{t("timeline.key.unit", { unit })}</dd>
      </dl>
      <SheetTable>
        <table className="w-full border-collapse text-left" data-timeline-table="">
          <thead className="text-base-content/70 text-xs">
            <tr>
              {TIMELINE_COLUMNS.map((column) => (
                <th key={column.id} className={`${CELL} ${column.className}`}>
                  {column.id === "temperature"
                    ? t("timeline.temperatureIn", { label: t("timeline.columns.temperature"), unit })
                    : column.id === "time" || column.id === "initials"
                      ? shared(`writeIn.${column.id}`)
                      : t(`timeline.columns.${column.id}`)}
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
      </SheetTable>
      <section
        className="border-base-content/60 space-y-2 border-2 p-3 print:break-inside-avoid"
        aria-labelledby={`${headingId}-handoff`}
        data-timeline-handoff=""
      >
        <h3 id={`${headingId}-handoff`} className="font-semibold">
          {t("timeline.handoff.title")}
        </h3>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {HANDOFF_FIELDS.map((field) => (
            <span key={field.id} className="flex items-end gap-2">
              {field.id === "time" ? shared("writeIn.time") : t(`timeline.handoff.${field.id}`)}
              <span
                className="border-base-content/60 inline-block h-7 w-40 border-b"
                aria-hidden="true"
                data-timeline-handoff-field={field.id}
              />
            </span>
          ))}
        </div>
        <p className="text-sm">{t("timeline.handoff.next")}</p>
        <WriteInLines count={HANDOFF_LINES} />
      </section>
    </article>
  );
}

export const page: BookletPage<TimelineRows> = {
  id: "timeline",
  order: 80,
  ...describedPage((words) => {
    const t = words.of(bookletLogs);
    return {
      title: t("timeline.title"),
      purpose: t("timeline.purpose"),
      marks: t("timeline.marks"),
    };
  }),
  orientation: "landscape",
  visible: () => true,
  load: async (db, groupId) => ({
    symptomRows: await readRows<SymptomRow>(db, symptomTypesQuery(groupId)),
    temperature: cachedSettings(db.userId).units.temperature,
  }),
  Sheet: TimelineSheet,
};
