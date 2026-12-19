import type { UnitChoices, VitalReading, VitalType } from "@caretook/data/schema";
import type { FieldIssue } from "~/lib/core/api";

import { labelWords, timelineForms } from "@caretook/data/i18n";
import { vital } from "@caretook/data/labels/vitals";
import { VITALS } from "@caretook/data/schema";
import { Button, RequiredLabel } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { vitalInputName } from "./entryFormData";
import { vitalFieldIssue } from "./formIssues";
import { VitalField } from "./VitalField";
import { isChoiceField } from "./vitalInputs";

/**
 * One reading of a vitals entry (the `index`th): its type's fields, straight
 * from the vitals spec, under the type's name as a heading (a rule above all but
 * the first), with Remove when `onRemove` is given. A one-number type's heading
 * is also its field's label.
 */
export function VitalReadingRow({
  type,
  index,
  stored,
  units,
  issues,
  onRemove,
}: {
  type: VitalType;
  index: number;
  /** The stored reading when editing (canonical units). */
  stored?: VitalReading;
  units: UnitChoices;
  issues: FieldIssue[];
  onRemove?: () => void;
}) {
  const t = useText(timelineForms);
  const words = useWords();
  const spec = VITALS[type];
  const name = labelWords({ vital }, type, words);
  const single = spec.fields.length === 1 && !isChoiceField(spec.fields[0]!);
  const values = stored as Record<string, unknown> | undefined;
  return (
    <fieldset className="fieldset border-base-300 min-w-0 border-t pt-3 first:border-t-0 first:pt-0">
      {/* Floated, so the rule sits above the heading rather than through it. */}
      <legend className="float-left flex w-full items-center justify-between gap-2 pb-1 text-base font-semibold">
        <span>
          <RequiredLabel required={single && !spec.fields[0]!.optional}>{name}</RequiredLabel>
        </span>
        {onRemove && (
          <Button
            variant="outlined"
            size="sm"
            onClick={onRemove}
            aria-label={t("vital.removeVital", { vital: name.toLowerCase() })}
          >
            {t("vital.remove")}
          </Button>
        )}
      </legend>
      <input type="hidden" name={vitalInputName(index, "type")} value={type} />
      <div className={spec.fields.length > 1 ? "grid w-full grid-cols-2 gap-2" : "w-full"}>
        {spec.fields.map((field) => (
          <VitalField
            type={type}
            key={field.key}
            label={single ? name : undefined}
            labelHidden={single}
            field={field}
            name={vitalInputName(index, field.key)}
            stored={values?.[field.key]}
            units={units}
            error={vitalFieldIssue(issues, index, field, units, words)}
          />
        ))}
      </div>
    </fieldset>
  );
}
