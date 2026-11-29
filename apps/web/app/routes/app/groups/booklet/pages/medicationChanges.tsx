import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";

import { useId } from "react";
import { BookletPageHeader } from "../BookletPageHeader";
import { MarksLine, MedicationChangeRows } from "../WriteIn";

// The booklet's medication changes sheet: blank rows to write down a change
// to a medication as it happens (new, changed or stopped, what, how much and
// when, who ordered it, initials). Write-in only: nothing printed comes from
// the device, and a written change counts only once a member confirms it in
// Caretook.

/** How many blank change rows the sheet prints. */
export const MED_CHANGE_ROWS = 10;

const TITLE = "Medication changes";
const MARKS =
  "Write each change on its own row and tick New, Changed or Stopped. A Caretook member confirms each change in the app before it counts.";

function MedicationChangesSheet({ now }: BookletSheetProps<null>) {
  const headingId = useId();
  return (
    <article
      className="rounded-box border-base-300 bg-base-100 space-y-3 border p-4 wrap-break-word sm:p-6 print:rounded-none print:border-0 print:p-0"
      aria-labelledby={headingId}
      data-booklet-medication-changes=""
    >
      <BookletPageHeader title={TITLE} headingId={headingId} now={now} />
      <MarksLine marks={MARKS} />
      <MedicationChangeRows count={MED_CHANGE_ROWS} />
    </article>
  );
}

export const page: BookletPage<null> = {
  id: "medication-changes",
  order: 110,
  title: TITLE,
  purpose: "Rows to write down medication changes, for a member to confirm in Caretook.",
  marks: MARKS,
  orientation: "portrait",
  visible: () => true,
  load: () => Promise.resolve(null),
  Sheet: MedicationChangesSheet,
};
