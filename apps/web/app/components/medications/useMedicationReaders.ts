import type { ScannedField } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";

import { printedDay, scanLanguagesFor } from "@caretook/data/domain";
import { labelWords, medications } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { useEffect, useMemo } from "react";
import { formatDate } from "~/lib/core/format";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { loadDrugNames, useDrugNames } from "~/lib/medications/drugNames";
import { medicationReaders } from "~/lib/medications/medicationReaders";
import { canCapture } from "~/lib/native/textCapture";
import { loadBarcodes } from "~/lib/scan/barcode";

/** The readers of a medicine's label and of a medication list, as every scan of medicines has them. */
export type MedicationReaders = ReturnType<typeof medicationReaders>;

/**
 * The two readers of medicines with their words, for a scan's screen and the list's review: the long list of
 * medicine names and the barcodes load as it mounts, and the readers follow them. `passes`: the group's med
 * times, for a proposed schedule.
 */
export function useMedicationReaders(passes: readonly LocalPass[]): MedicationReaders {
  const t = useText(medications);
  // A label is read by the words of the person's language setting, never by a guess from what is scanned.
  const language = useLanguage();
  const words = useWords();
  const { names } = useDrugNames();
  useEffect(() => {
    void loadDrugNames();
    // Only the apps carry the barcodes' table, and only a camera reads one.
    void canCapture().then((yes) => {
      if (yes) void loadBarcodes();
    });
  }, []);
  return useMemo(() => {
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
    return medicationReaders({
      languages: scanLanguagesFor(language),
      names,
      passes,
      labelWords: {
        label: (key) => (key === "nameRead" ? labels.name : labels[key as keyof typeof labels]),
        value: (key, value) => {
          if (key === "form") return labelWords({ medicationForm }, value as MedicationForm, words);
          // "12/04/2026" is another day to a reader who puts the day first.
          const day = key === "lastFilledOn" && printedDay(value);
          return day ? formatDate(`${day}T00:00:00.000Z`, "monthDayYear", "UTC") : value;
        },
      },
    });
  }, [names, passes, t, words, language]);
}
