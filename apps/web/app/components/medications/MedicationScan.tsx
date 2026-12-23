import type { ScannedField, ScannedMedication } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";

import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { matchDrug, medicationTarget, nearestDrugs, printedDay, weighLabel } from "@caretook/data/domain";
import { useEffect, useMemo } from "react";
import { ScanScreen } from "~/components/scan";
import { formatDate } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadDrugNames, useDrugNames } from "~/lib/medications/drugNames";
import { loadBarcodes, lookUpBarcode } from "~/lib/scan/barcode";

/** The scan of a medicine's label or box, for the Add medication form. Loaded only when it opens. */
export default function MedicationScan({
  passes,
  onDone,
  onCancel,
}: {
  passes: readonly LocalPass[];
  onDone: (scanned: ScannedMedication) => void;
  onCancel: () => void;
}) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const { names } = useDrugNames();
  useEffect(() => {
    void loadDrugNames();
    void loadBarcodes();
  }, []);
  const target = useMemo(
    () =>
      medicationTarget({
        matchName: (text) => matchDrug(text, names),
        nearestNames: (text) => nearestDrugs(text, names),
        lookUpBarcode,
        passes,
        now: () => new Date(),
      }),
    [names, passes],
  );
  const labels: Record<Exclude<ScannedField, "nameRead">, string> = {
    name: t("form.name"),
    strength: t("form.strength"),
    form: t("form.form"),
    directions: t("form.directions"),
    quantity: t("form.quantity"),
    refillsLeft: t("form.refillsLeft"),
    rxNumber: t("form.rxNumber"),
    lastFilledOn: t("form.lastFilled"),
    prescriberName: t("providers.prescriber.title"),
    pharmacyName: t("providers.pharmacy.title"),
    type: t("form.type"),
  };
  return (
    <ScanScreen
      readers={[
        {
          kind: "medicationLabel",
          target,
          weigh: (text) => weighLabel(target.read(text), 0),
          words: {
            label: (key) => (key === "nameRead" ? labels.name : labels[key as keyof typeof labels]),
            value: (key, value) => {
              if (key === "form") return labelWords({ medicationForm }, value as MedicationForm, words);
              // "12/04/2026" is another day to a reader who puts the day first.
              const day = key === "lastFilledOn" && printedDay(value);
              return day ? formatDate(`${day}T00:00:00.000Z`, "monthDayYear", "UTC") : value;
            },
          },
        },
      ]}
      words={{ title: said("label.title"), how: said("label.how"), nothing: said("label.nothing") }}
      onDone={({ readings }) => {
        const label = readings.find((one) => one.rows === "one");
        if (label) onDone(label.draft as ScannedMedication);
      }}
      onCancel={onCancel}
    />
  );
}
