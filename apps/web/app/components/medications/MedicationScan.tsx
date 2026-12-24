import type { ScannedMedication } from "@caretook/data/domain";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { PickableProvider } from "~/lib/medications/medicationProviders";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { ListedMedications } from "./MedicationListReview";

import { common, scan } from "@caretook/data/i18n";
import { useState } from "react";
import { ScanScreen } from "~/components/scan";
import { toast } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { medicationsQuery } from "~/lib/medications/medications.sync";
import { readAnything } from "~/lib/medications/scanFill";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";
import { MedicationLabelCheck } from "./MedicationLabelCheck";
import { listedMedications, MedicationListReview } from "./MedicationListReview";
import { useMedicationReaders } from "./useMedicationReaders";

/**
 * The scan of a medicine's label or box, or of a whole medication list, for the Add medication form. A label
 * is checked here in its quick check (`MedicationLabelCheck`) and saved, then `onScanned`; "More details"
 * there, or a form that already holds something of the person's (`toForm`), hands its reading to the form
 * (`onDone`). A list is checked row by row here, saved, and then `onScanned`. Loaded only when it opens.
 */
export default function MedicationScan({
  passes,
  providers,
  toForm,
  onDone,
  onScanned,
  onCancel,
}: {
  passes: readonly LocalPass[];
  providers: readonly PickableProvider[];
  /** The form holds what the person typed: a label fills what is empty there, with no check of its own. */
  toForm?: boolean;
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
  const [label, setLabel] = useState<{
    scanned: ScannedMedication;
    source: string;
    current: { name: string; strength: string | null }[];
  } | null>(null);
  /** The device couldn't say what the group has: the scan ends, nothing is added, and that is said. */
  const failed = (error: unknown) => {
    console.error("Couldn't read the group's medications for a scan", error);
    toast({ message: shared("errors.generic") });
    onCancel();
  };

  if (label)
    return (
      <MedicationLabelCheck
        {...label}
        providers={providers}
        readers={readers}
        passes={passes}
        onSaved={() => onScanned(1)}
        onMore={onDone}
        onCancel={onCancel}
      />
    );

  if (!listed)
    return (
      <ScanScreen
        readers={[...(labelScan ? [readers.label] : []), ...(listScan ? [readers.list] : [])]}
        words={{
          title: said("medication.title"),
          sheet: said("medication.sheet"),
          how: said("medication.how"),
          nothing: said("medication.nothing"),
          loading: said("medication.loading"),
        }}
        loading={loading}
        onDone={({ readings, pages, text }) => {
          const first = readings[0];
          if (first?.rows === "one") {
            const scanned = first.draft as ScannedMedication;
            // Nothing read, or a form with the person's own words in it: the form takes it, as it always did.
            if (toForm || !readAnything(scanned)) return onDone(scanned);
            // What the group has now, for "Already here".
            return void readRows<MedicationRow>(
              getSync(),
              medicationsQuery(groupId, { status: "current" }),
            ).then(
              (rows) =>
                setLabel({
                  scanned,
                  source: text,
                  current: rows.flatMap(({ name, strength }) => (name ? [{ name, strength }] : [])),
                }),
              failed,
            );
          }
          if (!first) return onCancel();
          // What the group has now, read before the rows are weighed against it.
          void listedMedications(groupId, first.found, pages).then(setListed, failed);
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
