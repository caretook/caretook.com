import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { PickableProvider } from "~/lib/medications/medicationProviders";
import type { ScreenReader } from "~/lib/scan/scanFound";

import { scan } from "@caretook/data/i18n";
import { useFlag } from "~/lib/app-shell/flags";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { useMedicationReaders } from "./useMedicationReaders";

export type MedicinesKind = "medicationLabel" | "medicationList";

/**
 * What the scanner of medicines is given to read with, and its words: the Add medication form's scan, and the
 * label check's recorder (routes/dev/scan-check), which so records the very same one. `everyKind`: the label
 * check's alone: its build counts as production, where a kind not yet let out is off (`flags.ts`).
 */
export function useMedicationScanner(
  passes: readonly LocalPass[],
  providers: readonly PickableProvider[],
  everyKind = false,
) {
  const said = useText(scan);
  const readers = useMedicationReaders(passes, providers);
  // Each kind is read only where its feature is on.
  const labelScan = useFlag("labelScan") || everyKind;
  const listScan = useFlag("listScan") || everyKind;
  // A list is never sorted by the short list of names alone while the long one is on its way.
  const loading = useDrugNamesLoading();
  const all: ScreenReader<MedicinesKind>[] = [
    ...(labelScan ? [readers.label] : []),
    ...(listScan ? [readers.list] : []),
  ];
  const words = {
    title: said("medication.title"),
    sheet: said("medication.sheet"),
    how: said("medication.how"),
    howStill: said("medication.howStill"),
    nothing: said("medication.nothing"),
    loading: said("medication.loading"),
  };
  return { readers, all, words, loading };
}
