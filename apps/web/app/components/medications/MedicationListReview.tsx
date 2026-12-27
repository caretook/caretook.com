import type { ComponentProps } from "react";
import type { RecentAction } from "~/lib/app-shell/recentActions";
import type { ListedField, ScanRow } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { LocalPass } from "~/lib/medications/medicationPasses.sync";
import type { MedicationRow } from "~/lib/medications/medications.sync";
import type { ListedCurrent } from "~/lib/medications/listedUpdate";
import type { RefillCurrent } from "~/lib/medications/refillUpdate";
import type { ReviewRow, ReviewRules } from "~/lib/scan/reviewRows";
import type { PagesRead } from "~/lib/scan/scanFound";
import type { MedicationReaders } from "./useMedicationReaders";

import { labelWords, medications, scan } from "@caretook/data/i18n";
import { medicationForm } from "@caretook/data/labels/medications";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_FORMS, MEDICATION_LIMITS, medicationTitle, scheduleText } from "@caretook/data/schema";
import { ScanReview } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addScannedMedications } from "~/lib/medications/addScannedMedications";
import { medicationsQuery, toMedications } from "~/lib/medications/medications.sync";
import {
  acceptListed,
  fitListed,
  isMedicationHere,
  listedMedicationInput,
  sameMedication,
} from "~/lib/medications/scannedMedications";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/**
 * A current medication of the group: what tells it from a scanned one, its fill, which a refill's label
 * updates, and what a list's row may update.
 */
type Current = RefillCurrent & ListedCurrent;
/** A scanned list's rows as the review takes them, with what the group has now. */
export type ListedMedications = {
  found: ScanRow<ListedField>[];
  current: Current[];
  pages?: PagesRead;
};

/** A scanned list's rows, fitted to their fields, with the group's current medications read as they are now. */
export const listedMedications = async (
  groupId: string,
  found: readonly ScanRow[],
  pages?: ListedMedications["pages"],
): Promise<ListedMedications> => {
  const rows = await readRows<MedicationRow>(getSync(), medicationsQuery(groupId, { status: "current" }));
  return {
    found: fitListed(found as ScanRow<ListedField>[]),
    current: toMedications(rows).map(
      ({
        id,
        name,
        strength,
        directions,
        schedule,
        dose,
        refillsLeft,
        lastFilledOn,
        rxNumber,
        quantity,
        pharmacyId,
      }) => ({
        id,
        name,
        strength,
        directions,
        schedule,
        dose,
        refillsLeft,
        lastFilledOn,
        rxNumber,
        quantity,
        pharmacyId,
      }),
    ),
    pages,
  };
};

/**
 * A scanned medication list, checked row by row and saved together, with one Undo (`addScannedMedications`).
 * Wherever a list is scanned from: the Add medication form, a setup step, Jot.
 */
export function MedicationListReview({
  listed,
  readers,
  passes,
  shown,
  onSaved,
  onCancel,
  ...walk
}: {
  listed: ListedMedications;
  readers: MedicationReaders;
  passes: readonly LocalPass[];
  /** The screen shows the save's Undo itself (a line in Jot), so there is no toast. */
  shown?: (action: RecentAction) => void;
  /** The ticked rows were added: how many. */
  onSaved: (count: number) => void;
  onCancel: () => void;
} & Pick<
  ComponentProps<typeof ScanReview<ListedField>>,
  "step" | "kept" | "held" | "keep" | "onSkip" | "readAs"
>) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const { id: groupId } = useGroup();
  const allergyTo = useAllergyWarning();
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
      {...walk}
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
        { key: "reason", label: t("form.reason"), maxLength: MEDICATION_LIMITS.reason },
      ]}
      accept={acceptListed}
      words={{
        title: said("list.title"),
        add: (count) => said("list.add", { count }),
        hereOther: said("list.otherStrength"),
        summary: ({ name, strength }) => (name ? medicationTitle({ name, strength }) : (strength ?? "")),
        // Proposed from the directions: said under them, so it is checked with them.
        under: (key, values) => {
          // The listed name stands for the word the page spells another way: that word, beside it.
          // And the type it would be saved with, a guess from its name: seen before it is saved.
          if (key === "name") {
            const { type } = draftOf(values);
            const lines = [
              values.name && values.nameRead ? said("list.printed", { text: values.nameRead }) : null,
              type ? t("form.typeRead", { type: labelWords({ medicationType }, type, words) }) : null,
            ].filter(Boolean);
            return lines.length ? lines.join(" · ") : null;
          }
          const schedule = key === "directions" ? draftOf(values).schedule : null;
          return schedule
            ? said("list.schedule", { schedule: scheduleText(schedule, passes, null, words) })
            : null;
        },
        warn: ({ name }) => allergyTo(name),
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
          shown,
        );
        return saved.ok ? { ok: true } : { failed: saved.error, row: saved.row };
      }}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}
