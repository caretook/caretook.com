import type { ListedField, ScannedField, ScannedMedication, ScanRow } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";

import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { printedDay } from "@caretook/data/domain";
import { MEDICATION_FORMS, MEDICATION_LIMITS, medicationTitle, scheduleText } from "@caretook/data/schema";
import { useEffect, useMemo, useState } from "react";
import { ScanReview, ScanScreen } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { formatDate } from "~/lib/core/format";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addScannedMedications } from "~/lib/medications/addScannedMedications";
import { loadDrugNames, useDrugNames } from "~/lib/medications/drugNames";
import { medicationReaders } from "~/lib/medications/medicationReaders";
import { medicationsQuery } from "~/lib/medications/medications.sync";
import {
  acceptListed,
  fitListed,
  isMedicationHere,
  listedMedicationInput,
  sameMedication,
} from "~/lib/medications/scannedMedications";
import { loadBarcodes } from "~/lib/scan/barcode";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

type Current = { name: string; strength: string | null };
type Listed = { found: ScanRow<ListedField>[]; current: Current[]; pages?: { read: number; pages: number } };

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
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId } = useGroup();
  const { names } = useDrugNames();
  useEffect(() => {
    void loadDrugNames();
    void loadBarcodes();
  }, []);
  const [listed, setListed] = useState<Listed | null>(null);

  const readers = useMemo(() => {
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
  }, [names, passes, t, words]);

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
          const found = fitListed(first.found as ScanRow<ListedField>[]);
          // What the group has now, read before the rows are weighed against it.
          void readRows<MedicationRow>(getSync(), medicationsQuery(groupId, { status: "current" })).then(
            (rows) =>
              setListed({
                found,
                current: rows.flatMap(({ name, strength }) => (name ? [{ name, strength }] : [])),
                pages,
              }),
          );
        }}
        onCancel={onCancel}
      />
    );

  const draftOf = (values: ReviewRow<ListedField>["values"]) =>
    readers.listTarget.toDraft({ values, unsure: [] });
  const formWords = (form: string) => labelWords({ medicationForm }, form as MedicationForm, words);
  const rules: ReviewRules<ListedField> = {
    name: "name",
    isHere: (values) => isMedicationHere(values, listed.current),
    same: sameMedication,
  };
  return (
    <ScanReview
      found={listed.found}
      pages={listed.pages}
      rules={rules}
      fields={[
        { key: "name", label: t("form.name"), maxLength: MEDICATION_LIMITS.name },
        { key: "strength", label: t("form.strength"), maxLength: MEDICATION_LIMITS.strength },
        {
          key: "form",
          label: t("form.form"),
          options: MEDICATION_FORMS.map((value) => ({ value, label: formWords(value) })),
        },
        {
          key: "directions",
          label: t("form.directions"),
          long: true,
          maxLength: MEDICATION_LIMITS.directions,
        },
      ]}
      accept={acceptListed}
      words={{
        title: said("list.title"),
        hereOther: said("list.otherStrength"),
        summary: ({ name, strength }) => (name ? medicationTitle({ name, strength }) : (strength ?? "")),
        detail: (values) => {
          const { schedule } = draftOf(values);
          return (
            [
              values.form && formWords(values.form),
              values.directions,
              // Proposed from the directions: said, so it is checked with them.
              schedule && said("list.schedule", { schedule: scheduleText(schedule, passes, null, words) }),
            ]
              .filter(Boolean)
              .join(" · ") || null
          );
        },
        picks: ({ values: { nameRead } }) =>
          nameRead
            ? {
                said: said(readers.nearestNames(nameRead).length ? "label.nameRead" : "label.nameReadOnly", {
                  text: nameRead,
                }),
                label: said("label.picks"),
                names: readers.nearestNames(nameRead),
              }
            : null,
        note: (row) => (row.doubt === "stopped" ? said("list.asStopped") : null),
      }}
      save={async (rows) => {
        const saved = await addScannedMedications(
          getSync(),
          groupId,
          rows.map((row) => listedMedicationInput(draftOf(row.values), row.doubt === "stopped")),
        );
        return saved.ok ? { ok: true } : { failed: saved.error, row: saved.row };
      }}
      onSaved={onScanned}
      onCancel={onCancel}
    />
  );
}
