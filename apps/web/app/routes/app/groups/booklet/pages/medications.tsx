import type { BookletPage, BookletSheetProps } from "~/lib/booklet/booklet";
import type { AllergyRows } from "~/lib/medications/allergies.sync";
import type { ConditionRows } from "~/lib/profiles/conditions.sync";

import { booklet, medicationPrint } from "@caretook/data/i18n";
import { PrintAllergies, PrintConditions } from "~/components/medications";
import { loadPrintData, MedicationSheet, usePrintSheet } from "~/components/print/medications";
import { describedPage } from "~/lib/booklet/booklet";
import { loadAllergies, useAllergies } from "~/lib/medications/allergies.sync";
import { loadConditions, useConditions } from "~/lib/profiles/conditions.sync";

// The medication list in the booklet: the list's own printed sheet, with the
// allergies and active conditions at its top as on its own page. It keeps
// its own header and its own printed day (the moment it mounted). Every
// member has the medications on their device.

type MedicationRows = Awaited<ReturnType<typeof loadPrintData>> & {
  allergies: AllergyRows;
  conditions: ConditionRows;
};

function MedicationsPage({ groupId, initial }: BookletSheetProps<MedicationRows>) {
  const sheet = usePrintSheet(groupId, initial);
  const { state: allergies } = useAllergies(groupId, initial.allergies);
  const { state: conditions } = useConditions(groupId, initial.conditions);
  return (
    <MedicationSheet
      sheet={sheet}
      groupId={groupId}
      allergies={
        <>
          <PrintAllergies state={allergies} />
          <PrintConditions state={conditions} />
        </>
      }
    />
  );
}

export const page: BookletPage<MedicationRows> = {
  id: "medications",
  order: 20,
  ...describedPage((words) => {
    return {
      title: words.of(medicationPrint)("list.title"),
      purpose: words.of(booklet)("pages.medications.purpose"),
      marks: null,
    };
  }),
  orientation: "portrait",
  visible: () => true,
  load: async (db, groupId) => {
    const [data, allergies, conditions] = await Promise.all([
      loadPrintData(db, groupId),
      loadAllergies(db, groupId),
      loadConditions(db, groupId),
    ]);
    return { ...data, allergies, conditions };
  },
  Sheet: MedicationsPage,
};
