import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";

import { booklet } from "@caretook/data/i18n";
import { useId } from "react";
import { describedPage } from "~/lib/booklet/booklet";
import { useText } from "~/lib/i18n/useText";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, MedicationChangeRows } from "../WriteIn";

// The booklet's medication changes sheet: blank rows to write down a change
// to a medication as it happens (new, changed or stopped, what, how much and
// when, who ordered it, initials). Write-in only: nothing printed comes from
// the device, and a written change counts only once a member confirms it in
// Caretook.

/** How many blank change rows the sheet prints. */
export const MED_CHANGE_ROWS = 10;

function MedicationChangesSheet({ now }: BookletSheetProps<null>) {
  const headingId = useId();
  const t = useText(booklet);
  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-medication-changes=""
    >
      <BookletPageHeader title={t("pages.medicationChanges.title")} headingId={headingId} now={now} />
      <MarksLine marks={t("pages.medicationChanges.marks")} />
      <MedicationChangeRows count={MED_CHANGE_ROWS} />
    </article>
  );
}

export const page: BookletPage<null> = {
  id: "medication-changes",
  order: 110,
  ...describedPage((words) => {
    const t = words.of(booklet);
    return {
      title: t("pages.medicationChanges.title"),
      purpose: t("pages.medicationChanges.purpose"),
      marks: t("pages.medicationChanges.marks"),
    };
  }),
  orientation: "portrait",
  visible: () => true,
  load: () => Promise.resolve(null),
  Sheet: MedicationChangesSheet,
};
