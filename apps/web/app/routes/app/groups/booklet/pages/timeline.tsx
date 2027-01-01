import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { TimelineSetRows } from "../useTimelineSet";
import type { UnitChoices } from "@caretook/data/schema";

import { bookletLogs } from "@caretook/data/i18n";
import { useId, useMemo } from "react";
import { cachedSettings } from "~/lib/app-shell/me";
import { describedPage } from "~/lib/booklet/booklet";
import { chosenSet } from "~/lib/booklet/sheetChoice";
import { sheetPeople } from "~/lib/booklet/sheetPeople";
import { timelineShown, timelineSides } from "~/lib/booklet/sheetShown";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useLiveQuery } from "~/lib/sync";
import { membersQuery, readRows } from "~/lib/timeline/timeline.sync";
import { BookletArticle } from "../BookletArticle";
import { TimelineSide } from "../TimelineSide";
import { useSheetCode } from "../useSheetCodes";
import { useSheetNames } from "../useSheetNames";
import { loadTimelineSet, useTimelineSet } from "../useTimelineSet";
import { SheetTable } from "../WriteIn";

// The booklet's Timeline sheet, one paper with a front and a back: check-ins to fill in by hand (when, symptoms,
// pain, vitals, food, notes), and on the front a shift handoff and boxes for new to-dos. It shows what the group
// chose, or the standard sheet, whose symptom squares are the person's own most-logged of late; all from the
// device's copy, live. The vitals' units are the account's.

type TimelineRows = TimelineSetRows & { memberRows: MemberRow[]; units: UnitChoices };

function TimelineSheet({ groupId, initial, now }: BookletSheetProps<TimelineRows>) {
  const headingId = useId();
  const t = useText(bookletLogs);
  const { locale } = useFormat();
  const { choice, catalog, standard, pain } = useTimelineSet(groupId, initial, now);
  const mq = membersQuery(groupId);
  const members = useLiveQuery<MemberRow>(mq.sql, mq.params, initial.memberRows);
  const people = useMemo(() => sheetPeople(members, locale), [members, locale]);
  const set = useMemo(() => chosenSet({ choice, catalog, standard }), [choice, catalog, standard]);

  const { units } = initial;
  const printed = useMemo(
    () => timelineShown({ locale, people, set, pain, units }),
    [locale, people, set, pain, units],
  );
  const code = useSheetCode(printed);
  // Drawn from what its record says alone: a filled sheet is read by that.
  const [front, back] = useMemo(() => timelineSides(printed), [printed]);
  const names = useSheetNames(useMemo(() => set.symptoms.map(({ name }) => name), [set]));

  const side = {
    title: t("timeline.title"),
    headingId,
    names,
    pain: set.pain,
    vitals: printed.shown.vitals,
    people,
    code,
    now,
  };
  return (
    <BookletArticle headingId={headingId} data-booklet-timeline="">
      <SheetTable>
        <TimelineSide sheet={front} {...side} />
        <div className="mt-8 print:mt-0 print:break-before-page">
          <TimelineSide sheet={back} {...side} />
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
    const [set, memberRows] = await Promise.all([
      loadTimelineSet(db, groupId, now),
      readRows<MemberRow>(db, membersQuery(groupId)),
    ]);
    return { ...set, memberRows, units: cachedSettings(db.userId).units };
  },
  Sheet: TimelineSheet,
};
