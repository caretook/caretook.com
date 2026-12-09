import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { EmergencySheetRows } from "~/components/print/emergency";

import { EmergencySheet, loadEmergencySheetRows, useEmergencySheet } from "~/components/print/emergency";
import { canReadRecipient } from "@caretook/data/domain";
import { booklet, profile } from "@caretook/data/i18n";
import { describedPage } from "~/lib/booklet/booklet";

// The emergency sheet as a booklet page: the profile's printable sheet as it
// is (its own header carries the name and printed date), from the device's
// copy, live. Only for members who read the recipient's details: their
// devices hold what it prints.

function EmergencyPage({ groupId, initial }: BookletSheetProps<EmergencySheetRows>) {
  const sheet = useEmergencySheet(groupId, initial);
  return <EmergencySheet sheet={sheet} />;
}

export const page: BookletPage<EmergencySheetRows> = {
  id: "emergency",
  order: 40,
  ...describedPage((words) => {
    return {
      title: words.of(profile)("print.title"),
      purpose: words.of(booklet)("pages.emergency.purpose"),
      marks: null,
    };
  }),
  orientation: "portrait",
  visible: (role) => canReadRecipient(role, "details"),
  load: (db, groupId) => loadEmergencySheetRows(db, groupId),
  Sheet: EmergencyPage,
};
