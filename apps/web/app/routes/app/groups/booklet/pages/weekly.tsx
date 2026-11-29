import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";

import { loadWeeklyData, useWeeklySheet, WeeklyChart } from "../../medications/print/week";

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
  title: "Weekly medication chart",
  purpose: "This week's chart for the bedside: a box for each dose to mark as it's given.",
  marks: "Mark each dose G (given), S (skipped) or R (refused) and add your initials.",
  orientation: "landscape",
  visible: () => true,
  load: (db, groupId) => loadWeeklyData(db, groupId),
  Sheet: WeeklyPage,
};
