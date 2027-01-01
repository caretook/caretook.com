import type { MedicationType } from "@caretook/data/schema";
import type { FieldIssue } from "~/lib/core/api";
import type { MedicationNameRow } from "~/lib/medications/medications.sync";

import { useState } from "react";
import { labelWords, timelineForms } from "@caretook/data/i18n";
import { medicationType } from "@caretook/data/labels/medicationTypes";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { NameField } from "~/components/medications";
import { ChoiceGroup, Field } from "~/components/ui";
import { QUICK_ADD_FIELD } from "./doseFormData";
import { issueForIn } from "./formIssues";
import { MEDICATION_TYPES } from "@caretook/data/domain";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

/**
 * The Dose sheet's "+ New medication": the name (suggested as you type,
 * by the type once one is chosen, and a warning on an allergy match), the dose each time and the type
 * (none to start with, required), under the Medication choice. The
 * rest (strength, directions, a schedule) is the medication's edit sheet's,
 * through the notice after logging.
 */
export function QuickAddFields({
  names,
  issues,
  onDoseChange,
}: {
  names: readonly MedicationNameRow[];
  issues: FieldIssue[];
  /** The typed dose, which the dose's amount follows until it's typed in. */
  onDoseChange: (dose: string) => void;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const typeOptions = MEDICATION_TYPES.map((type) => ({
    value: type,
    label: labelWords({ medicationType }, type, words),
  }));
  const [type, setType] = useState<MedicationType | null>(null);
  const [name, setName] = useState("");
  return (
    <div className="space-y-1" data-quick-add>
      <NameField
        name={name}
        onName={setName}
        names={names}
        type={type}
        error={issueForIn(words, issues, "name")}
      />
      <Field label={t("fields.doseEach")} kind="input" error={issueForIn(words, issues, "dose")}>
        {(control) => (
          <input
            {...control}
            name={QUICK_ADD_FIELD.dose}
            maxLength={MEDICATION_LIMITS.dose}
            placeholder={t("fields.doseEachHint")}
            onChange={(e) => onDoseChange(e.target.value)}
          />
        )}
      </Field>
      <ChoiceGroup
        name={QUICK_ADD_FIELD.type}
        label={t("fields.type")}
        options={typeOptions}
        value={type}
        onChange={setType}
        error={issueForIn(words, issues, "type")}
      />
    </div>
  );
}
