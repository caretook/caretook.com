import type { UnitChoices, VitalFieldSpec, VitalType } from "@caretook/data/schema";

import { useState } from "react";
import { labelWords, timelineForms } from "@caretook/data/i18n";
import { vitalField } from "@caretook/data/labels/vitals";
import { fieldStep, fieldUnitLabel } from "@caretook/data/schema";
import { Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { bristolChoices, inputValue, isChoiceField, isUnusualInput } from "./vitalInputs";

/**
 * One number of a vital reading, from its spec: typed in the user's units
 * with the unit beside it, warning (but still saving) outside the typical
 * range. The Bristol type is a choice from its scale instead.
 */
export function VitalField({
  type,
  field,
  name,
  stored,
  units,
  error,
  label: ownLabel,
  labelHidden,
}: {
  /** The reading's type, which names the field. */
  type: VitalType;
  field: VitalFieldSpec;
  name: string;
  /** The stored (canonical) value when editing. */
  stored: unknown;
  units: UnitChoices;
  error?: string;
  /** Used in place of the field's own label. */
  label?: string;
  /** Keeps the label for screen readers, when the heading already shows it. */
  labelHidden?: boolean;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const label =
    ownLabel ?? labelWords({ vitalField }, `${type}_${field.key}` as keyof typeof vitalField, words);
  const [unusual, setUnusual] = useState(false);
  const shown = inputValue(field, stored, units);

  if (isChoiceField(field))
    return (
      <Field label={label} kind="select" required={!field.optional} error={error}>
        {(control) => (
          <select {...control} name={name} defaultValue={shown}>
            <option value="">{field.optional ? t("vital.notNoted") : t("vital.choose")}</option>
            {bristolChoices(words).map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        )}
      </Field>
    );

  const unit = fieldUnitLabel(field, units);
  return (
    <Field
      label={label}
      labelHidden={labelHidden}
      required={!field.optional}
      error={error}
      warning={unusual ? t("vital.unusual") : undefined}
    >
      {(control) => (
        <label className={`input w-full ${error ? "input-error" : unusual ? "input-warning" : ""}`}>
          <input
            {...control}
            name={name}
            type="number"
            inputMode={field.integer ? "numeric" : "decimal"}
            step={fieldStep(field, units)}
            defaultValue={shown}
            onChange={(e) => setUnusual(isUnusualInput(field, e.currentTarget.valueAsNumber, units))}
          />
          {unit && <span className="label">{unit}</span>}
        </label>
      )}
    </Field>
  );
}
