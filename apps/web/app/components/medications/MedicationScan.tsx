import type { ScannedMedication } from "@caretook/data/domain";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { ListedMedications } from "./MedicationListReview";

import { scan } from "@caretook/data/i18n";
import { useState } from "react";
import { ScanScreen } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { listedMedications, MedicationListReview } from "./MedicationListReview";
import { useMedicationReaders } from "./useMedicationReaders";

/**
 * The scan of a medicine's label or box, or of a whole medication list, for the Add medication form. A label
 * hands its reading to the form (`onDone`); a list is checked row by row here, saved, and then `onScanned`.
 * Loaded only when it opens.
 */
export default function MedicationScan({
  passes,
  onDone,
  onScanned,
  onCancel,
}: {
  passes: readonly LocalPass[];
  onDone: (scanned: ScannedMedication) => void;
  /** A list's medications were added: how many. */
  onScanned: (count: number) => void;
  onCancel: () => void;
}) {
  const said = useText(scan);
  const { id: groupId } = useGroup();
  const readers = useMedicationReaders(passes);
  const [listed, setListed] = useState<ListedMedications | null>(null);

  if (!listed)
    return (
      <ScanScreen
        readers={[readers.label, readers.list]}
        words={{
          title: said("medication.title"),
          how: said("medication.how"),
          nothing: said("medication.nothing"),
        }}
        onDone={({ readings, pages }) => {
          const first = readings[0];
          if (first?.rows === "one") return onDone(first.draft as ScannedMedication);
          if (!first) return onCancel();
          // What the group has now, read before the rows are weighed against it.
          void listedMedications(groupId, first.found, pages).then(setListed);
        }}
        onCancel={onCancel}
      />
    );

  return (
    <MedicationListReview
      listed={listed}
      readers={readers}
      passes={passes}
      onSaved={onScanned}
      onCancel={onCancel}
    />
  );
}
