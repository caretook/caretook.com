import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { EmergencySheetRows } from "~/components/print/emergency";

import { EmergencySheet, loadEmergencySheetRows, useEmergencySheet } from "~/components/print/emergency";
import { canReadRecipient } from "@caretook/data/domain";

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
  title: "Emergency sheet",
  purpose: "For an emergency: code status, who to call, insurance, medications, allergies and the care team.",
  marks: null,
  orientation: "portrait",
  visible: (role) => canReadRecipient(role, "details"),
  load: (db, groupId) => loadEmergencySheetRows(db, groupId),
  Sheet: EmergencyPage,
};
