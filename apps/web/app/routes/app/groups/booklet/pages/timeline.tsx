import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { SymptomCountRow } from "~/lib/booklet/sheetSymptoms.sync";
import type { Filled } from "~/lib/sync/deviceRow";
import type { DeviceRow, symptomTypes } from "~/lib/sync/schema";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { UnitChoices } from "@caretook/data/schema";

import { bookletLogs } from "@caretook/data/i18n";
import { UNIT_LABEL } from "@caretook/data/schema";
import { useId, useMemo } from "react";
import { cachedSettings } from "~/lib/app-shell/me";
import { describedPage } from "~/lib/booklet/booklet";
import { sheetPeople } from "~/lib/booklet/sheetPeople";
import { timelineShown } from "~/lib/booklet/sheetShown";
import { painRow, sheetSymptoms } from "~/lib/booklet/sheetSymptoms";
import { symptomCountsQuery } from "~/lib/booklet/sheetSymptoms.sync";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { symptomTypesQuery } from "~/lib/timeline/symptomTypes.sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { TimelineSide } from "../TimelineSide";
import { useSheetCode } from "../useSheetCodes";
import { SheetTable } from "../WriteIn";

// The booklet's Timeline sheet, one paper with a front and a back: check-ins to fill in by hand (when, symptoms,
// pain, vitals, food, notes), and on the front a shift handoff and boxes for new to-dos. The symptom squares are the
// person's own most-logged of late, from the device's copy, live; the temperature's unit is the account's.

/** A catalog row as SQLite returns it: `archived` is 0 or 1. */
type SymptomRow = Filled<DeviceRow<typeof symptomTypes, "id" | "name">, "name"> & { archived: number };

/** The symptoms the sheet was drawn with, in the words' ids and the starting catalog's names. */
const DRAWN = [
  ["dizziness", "Dizziness"],
  ["nausea", "Nausea"],
  ["breath", "Shortness of breath"],
  ["swelling", "Swelling"],
] as const;

type TimelineRows = {
  symptomRows: SymptomRow[];
  countRows: SymptomCountRow[];
  memberRows: MemberRow[];
  temperature: UnitChoices["temperature"];
};

function TimelineSheet({ groupId, initial, now }: BookletSheetProps<TimelineRows>) {
  const headingId = useId();
  const t = useText(bookletLogs);
  const { locale } = useFormat();
  const catalogQuery = symptomTypesQuery(groupId);
  const catalog = useLiveQuery<SymptomRow>(catalogQuery.sql, catalogQuery.params, initial.symptomRows);
  const countsQuery = symptomCountsQuery(groupId, now);
  const counts = useLiveQuery<SymptomCountRow>(countsQuery.sql, countsQuery.params, initial.countRows);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, initial.memberRows);
  const people = useMemo(() => sheetPeople(members, locale), [members, locale]);
  const symptoms = useMemo(
    () =>
      sheetSymptoms(
        counts.map((row) => ({ typeId: row.symptom_type_id, count: row.count, latest: row.occurred_at })),
        catalog,
        DRAWN.map(([id, name]) => ({ name: t(`timeline.drawnSymptoms.${id}`), catalog: name })),
      ),
    [counts, catalog, t],
  );

  const { temperature } = initial;
  const shown = useMemo(
    () =>
      timelineShown({
        locale,
        people,
        symptoms,
        pain: { typeId: painRow(catalog), name: t("timeline.pain") },
        temperature,
      }),
    [locale, people, symptoms, catalog, temperature, t],
  );
  const code = useSheetCode(shown);

  const side = {
    title: t("timeline.title"),
    headingId,
    symptoms,
    people,
    unit: UNIT_LABEL[temperature],
    code,
    now,
  };
  return (
    <BookletArticle headingId={headingId} data-booklet-timeline="">
      <SheetTable>
        <TimelineSide side="front" {...side} />
        <div className="mt-8 print:mt-0 print:break-before-page">
          <TimelineSide side="back" {...side} />
        </div>
      </SheetTable>
    </BookletArticle>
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
  visible: () => true,
  load: async (db, groupId, now) => {
    const [symptomRows, countRows, memberRows] = await Promise.all([
      readRows<SymptomRow>(db, symptomTypesQuery(groupId)),
      readRows<SymptomCountRow>(db, symptomCountsQuery(groupId, now)),
      readRows<MemberRow>(db, membersQuery(groupId)),
    ]);
    return { symptomRows, countRows, memberRows, temperature: cachedSettings(db.userId).units.temperature };
  },
  Sheet: TimelineSheet,
};
