import type { SyncDb } from "~/lib/sync";
import type { SheetCatalogRow, SheetChoiceRow } from "~/lib/booklet/sheetChoice.sync";
import type { SymptomCountRow } from "~/lib/booklet/sheetSymptoms.sync";

import { bookletLogs } from "@caretook/data/i18n";
import { useMemo } from "react";
import { readChoice, standardSet } from "~/lib/booklet/sheetChoice";
import { sheetCatalogQuery, sheetChoiceQuery } from "~/lib/booklet/sheetChoice.sync";
import { painRow, sheetSymptoms } from "~/lib/booklet/sheetSymptoms";
import { symptomCountsQuery } from "~/lib/booklet/sheetSymptoms.sync";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

// What the group's Timeline sheet is made from, for the sheet and for the page that chooses what it shows: the saved
// choice, the symptom catalog and what was logged most of late, from the device's copy, live.

/** The symptoms the sheet was drawn with, in the words' ids and the starting catalog's names. */
const DRAWN = [
  ["dizziness", "Dizziness"],
  ["nausea", "Nausea"],
  ["breath", "Shortness of breath"],
  ["swelling", "Swelling"],
] as const;

export type TimelineSetRows = {
  choiceRows: SheetChoiceRow[];
  catalogRows: SheetCatalogRow[];
  countRows: SymptomCountRow[];
};

export const loadTimelineSet = async (db: SyncDb, groupId: string, now: Date): Promise<TimelineSetRows> => {
  const [choiceRows, catalogRows, countRows] = await Promise.all([
    readRows<SheetChoiceRow>(db, sheetChoiceQuery(groupId)),
    readRows<SheetCatalogRow>(db, sheetCatalogQuery(groupId)),
    readRows<SymptomCountRow>(db, symptomCountsQuery(groupId, now)),
  ]);
  return { choiceRows, catalogRows, countRows };
};

export function useTimelineSet(groupId: string, initial: TimelineSetRows, now: Date) {
  const t = useText(bookletLogs);
  const choiceQuery = sheetChoiceQuery(groupId);
  const choices = useLiveQuery<SheetChoiceRow>(choiceQuery.sql, choiceQuery.params, initial.choiceRows);
  const catalogQuery = sheetCatalogQuery(groupId);
  const catalog = useLiveQuery<SheetCatalogRow>(catalogQuery.sql, catalogQuery.params, initial.catalogRows);
  const countsQuery = symptomCountsQuery(groupId, now);
  const counts = useLiveQuery<SymptomCountRow>(countsQuery.sql, countsQuery.params, initial.countRows);

  const json = choices[0]?.choice;
  const choice = useMemo(() => readChoice(json), [json]);
  const own = useMemo(() => catalog.filter(({ replacedById }) => !replacedById), [catalog]);
  const standard = useMemo(
    () =>
      standardSet(
        sheetSymptoms(
          counts.map((row) => ({ typeId: row.symptom_type_id, count: row.count, latest: row.occurred_at })),
          own,
          DRAWN.map(([id, name]) => ({ name: t(`timeline.drawnSymptoms.${id}`), catalog: name })),
        ),
      ),
    [counts, own, t],
  );
  const pain = useMemo(() => ({ typeId: painRow(own), name: t("timeline.pain") }), [own, t]);
  return {
    /** What the device's copy has: null for the standard sheet. */
    choice,
    /** Every row, archived ones and tombstones too. */
    catalog,
    standard,
    pain,
  };
}
