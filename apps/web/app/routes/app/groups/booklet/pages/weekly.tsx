import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";

import { booklet } from "@caretook/data/i18n";
import { describedPage } from "~/lib/booklet/booklet";
import { loadWeeklyData, useWeeklySheet, WeeklyChart } from "~/components/print/weekly";

// The weekly bedside chart in the booklet: this week (Monday on, in the
// recipient's zone), a box per pass, medication and day to mark G, S or R
// with initials. Printed on a landscape page. The chart keeps its own
// header and its own "this week" (the moment it mounted). Every member has
// the medications on their device.

type WeeklyRows = Awaited<ReturnType<typeof loadWeeklyData>>;

function WeeklyPage({ groupId, initial }: BookletSheetProps<WeeklyRows>) {
  // No start day: the chart's own default, this week.
  const sheet = useWeeklySheet(groupId, null, initial);
  return <WeeklyChart sheet={sheet} />;
}

export const page: BookletPage<WeeklyRows> = {
  id: "weekly",
  order: 30,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return {
      title: t("pages.weekly.title"),
      purpose: t("pages.weekly.purpose"),
      marks: t("pages.weekly.marks"),
    };
  }),
  orientation: "landscape",
  visible: () => true,
  load: (db, groupId) => loadWeeklyData(db, groupId),
  Sheet: WeeklyPage,
};
