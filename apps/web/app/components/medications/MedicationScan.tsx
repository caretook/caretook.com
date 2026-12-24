import type { ScannedMedication } from "@caretook/data/domain";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { ListedMedications } from "./MedicationListReview";

import { common, scan } from "@caretook/data/i18n";
import { useState } from "react";
import { ScanScreen } from "~/components/scan";
import { toast } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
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
  const shared = useText(common);
  const { id: groupId } = useGroup();
  const readers = useMedicationReaders(passes);
  // Each kind is read only where its feature is on.
  const labelScan = useFlag("labelScan");
  const listScan = useFlag("listScan");
  // A list is never sorted by the short list of names alone while the long one is on its way.
  const loading = useDrugNamesLoading();
  const [listed, setListed] = useState<ListedMedications | null>(null);

  if (!listed)
    return (
      <ScanScreen
        readers={[...(labelScan ? [readers.label] : []), ...(listScan ? [readers.list] : [])]}
        words={{
          title: said("medication.title"),
          how: said("medication.how"),
          nothing: said("medication.nothing"),
          loading: said("medication.loading"),
        }}
        loading={loading}
        onDone={({ readings, pages }) => {
          const first = readings[0];
          if (first?.rows === "one") return onDone(first.draft as ScannedMedication);
          if (!first) return onCancel();
          // What the group has now, read before the rows are weighed against it.
          // The device couldn't say what the group has: the scan ends, nothing is added, and that is said.
          void listedMedications(groupId, first.found, pages, first.unread).then(
            setListed,
            (error: unknown) => {
              console.error("Couldn't read the group's medications for a scanned list", error);
              toast({ message: shared("errors.generic") });
              onCancel();
            },
          );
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
