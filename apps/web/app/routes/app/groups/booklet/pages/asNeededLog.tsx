import type { Words } from "@caretook/data/i18n";
import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { LocalMedication, MedicationRow } from "~/lib/medications/medications.sync";

import { describedPage } from "~/lib/booklet/booklet";
import { booklet, bookletLogs } from "@caretook/data/i18n";
import { medicationTitle, scheduleText } from "@caretook/data/schema";
import { PaperText } from "~/components/print/PaperText";
import { sheetType } from "~/components/print/sheetType";
import { useId, useMemo } from "react";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import { itemOf, lineOf, SHEET_MM, typeStep } from "~/lib/booklet/typeStep";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { BookletPageHeader } from "../BookletPageHeader";
import { FillSquare, MarksLine, SheetTable } from "../WriteIn";

// The booklet's as-needed dose log (landscape, write-in): a key of the
// current as-needed medications (name and strength, amount, and their
// schedule in words: the gap between doses and the limit in 24 hours), live from
// the device's copy; then blank rows to write each dose given, with a box
// each for whether it helped.

/** How many blank rows the log prints. */
export const AS_NEEDED_LOG_ROWS = 12;

/**
 * The log's columns, in print order; each id is its heading's key in `bookletLogs` (`asNeeded.columns`).
 * Helped? holds its three boxes on one line: stacked, they made the rows so tall that the log ran to a second
 * page, where Safari repeats no column heads (B-3855). The space between two pairs is at least three times the
 * space between a box and its word, so nobody ticks the wrong one. Printed, Medicine and Reason share the rest.
 */
export const AS_NEEDED_LOG_COLUMNS = [
  { id: "date", className: "w-16" },
  { id: "time", className: "w-28" },
  { id: "medicine", className: "" },
  { id: "dose", className: "w-18" },
  { id: "reason", className: "" },
  { id: "helped", className: "w-56" },
  { id: "initials", className: "w-20" },
] as const;

/** The Helped? cell's boxes; each id is its label's key (`asNeeded.helped`). */
export const HELPED_CHOICES = [{ id: "yes" }, { id: "a-little" }, { id: "no" }] as const;

/** A key line: the medication with its strength, its usual amount and its schedule in words. */
export type AsNeededKeyLine = { id: string; title: string; amount: string | null; schedule: string };

/** The key: current, not deleted medications given as needed, by name. */
export const asNeededKey = (
  medications: readonly LocalMedication[],
  locale?: string,
  words: Words = activeWords(),
): AsNeededKeyLine[] =>
  medications
    .filter((m) => !m.deletedAt && m.status === "current" && m.schedule.type === "asNeeded")
    .sort((a, b) => a.name.localeCompare(b.name, locale, { sensitivity: "base" }) || (a.id < b.id ? -1 : 1))
    .map((m) => ({
      id: m.id,
      title: medicationTitle(m),
      amount: m.dose?.trim() || null,
      schedule: scheduleText(m.schedule, [], m.dose, words),
    }));

/** A box to tick for whether a dose helped. */
const BOX = { width: "1.125rem", height: "1.125rem" };

const CELL = "border-base-content/40 border px-2 py-1 align-middle";

type AsNeededRows = MedicationRow[];

function AsNeededLogSheet({ groupId, initial, now }: BookletSheetProps<AsNeededRows>) {
  const headingId = useId();
  const t = useText(bookletLogs);
  const shared = useText(booklet);
  const words = useWords();
  const { locale } = useFormat();
  const query = medicationsQuery(groupId, { status: "current" });
  const rows = useLiveQuery<MedicationRow>(query.sql, query.params, initial);
  const key = useMemo(() => asNeededKey(toMedications(rows), locale, words), [rows, locale, words]);
  const step = typeStep(
    [
      [
        {
          width: SHEET_MM.width,
          items: [
            itemOf([lineOf(t("asNeeded.marks"), 9)], 2.4),
            ...(key.length ? key : [null]).map((line) =>
              itemOf(
                [
                  lineOf(
                    line ? [line.title, line.amount, line.schedule].filter(Boolean).join(" · ") : "-",
                    9,
                  ),
                ],
                0,
              ),
            ),
            // The table's head, and its rows, which don't grow.
            itemOf([lineOf("-", 8.5)], 5 + AS_NEEDED_LOG_ROWS * 11),
          ],
        },
      ],
    ],
    { largest: 3 },
  );

  return (
    <BookletArticle
      headingId={headingId}
      step={step}
      className="space-y-3 print:space-y-[2.4mm]"
      data-booklet-as-needed-log=""
    >
      <BookletPageHeader title={t("asNeeded.title")} headingId={headingId} now={now} />
      <MarksLine marks={t("asNeeded.marks")} />
      <div className={`text-sm ${sheetType.small}`} data-as-needed-key="">
        {key.length ? (
          <ul className="space-y-0.5 print:space-y-0">
            {key.map((line) => (
              <li key={line.id} data-as-needed-med={line.id}>
                <span className="font-semibold" data-as-needed-field="medication">
                  <PaperText>{line.title}</PaperText>
                </span>
                {line.amount && (
                  <span data-as-needed-field="amount">
                    {" · "}
                    <PaperText>{line.amount}</PaperText>
                  </span>
                )}
                <span className="text-base-content/70" data-as-needed-field="schedule">
                  {" · "}
                  <PaperText>{line.schedule}</PaperText>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-base-content/70">{t("asNeeded.none")}</p>
        )}
      </div>
      {/* Never split: under a key that leaves it no room, the table starts whole on the next sheet. */}
      <div className="print:break-inside-avoid">
        <SheetTable>
          <table className="w-full border-collapse text-left print:table-fixed" data-as-needed-table="">
            <thead className={`text-base-content/70 text-xs ${sheetType.tableHead}`}>
              <tr>
                {AS_NEEDED_LOG_COLUMNS.map((column) => (
                  <th key={column.id} className={`${CELL} ${column.className}`}>
                    {column.id === "date" || column.id === "initials"
                      ? shared(`writeIn.${column.id}`)
                      : t(`asNeeded.columns.${column.id}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: AS_NEEDED_LOG_ROWS }, (_, n) => (
                <tr key={n} className="h-10 print:h-[11mm]" data-as-needed-row="">
                  {AS_NEEDED_LOG_COLUMNS.map((column) =>
                    column.id === "helped" ? (
                      <td
                        key={column.id}
                        className={`${CELL} text-xs ${sheetType.tableHead}`}
                        data-as-needed-cell={column.id}
                      >
                        <span className="flex items-center justify-between gap-x-3 whitespace-nowrap">
                          {HELPED_CHOICES.map((choice) => (
                            <span key={choice.id} className="flex items-center gap-1">
                              <FillSquare style={BOX} data-as-needed-box={choice.id} />
                              <span data-as-needed-box-label={choice.id}>
                                {t(`asNeeded.helped.${choice.id}`)}
                              </span>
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
        </SheetTable>
      </div>
    </BookletArticle>
  );
}

export const page: BookletPage<AsNeededRows> = {
  id: "as-needed-log",
  order: 90,
  ...describedPage((words) => {
    const t = words.of(bookletLogs);
    return {
      title: t("asNeeded.title"),
      purpose: t("asNeeded.purpose"),
      marks: t("asNeeded.marks"),
    };
  }),
  visible: () => true,
  load: (db, groupId) => readRows<MedicationRow>(db, medicationsQuery(groupId, { status: "current" })),
  Sheet: AsNeededLogSheet,
};
