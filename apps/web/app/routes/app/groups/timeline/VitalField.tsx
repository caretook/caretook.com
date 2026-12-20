import type { UnitChoices, VitalFieldSpec, VitalType } from "@caretook/data/schema";

import { useRef, useState } from "react";
import { labelWords, timelineForms } from "@caretook/data/i18n";
import { vitalField } from "@caretook/data/labels/vitals";
import { fieldStep, fieldUnitLabel } from "@caretook/data/schema";
import { Button, ChoiceGroup, Field, HelpButton, HelpPanel, useHelp } from "~/components/ui";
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
    return <BristolField name={name} label={label} stored={shown} required={!field.optional} error={error} />;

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
            className={`${control.className ?? ""} no-stepper`}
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

/**
 * The Bristol type: seven number boxes in one row, each named in full, with the
 * picked one's words (and Clear) under them, or "Not noted". None chosen posts
 * nothing. Clearing puts focus on the first box, as its button goes away. The ?
 * beside the label opens the whole scale under that line, so the boxes stay put.
 */
function BristolField({
  name,
  label,
  stored,
  required,
  error,
}: {
  name: string;
  label: string;
  /** The stored type when editing; "" for none. */
  stored: string;
  required: boolean;
  error?: string;
}) {
  const t = useText(timelineForms);
  const help = useHelp();
  const [type, setType] = useState(stored || null);
  const boxes = useRef<HTMLDivElement>(null);
  const types = bristolChoices(useWords());
  const chosen = types.find((o) => o.value === type);
  const clear = () => {
    setType(null);
    boxes.current?.querySelector<HTMLInputElement>("input")?.focus();
  };
  return (
    <div ref={boxes} className="w-full">
      <ChoiceGroup
        name={name}
        label={label}
        labelAside={<HelpButton label={t("vital.aboutBristol")} help={help} />}
        layout="seven"
        options={types}
        value={type}
        onChange={setType}
        required={required}
        error={error}
        className="pb-0"
      />
      {/* Two lines high, so long words don't move what's below. */}
      <div className="flex min-h-10 items-center justify-between gap-2 text-sm">
        {chosen ? (
          <>
            <span>{`${chosen.short} · ${chosen.text}`}</span>
            <Button
              variant="ghost"
              size="sm"
              className="px-1"
              aria-label={t("vital.clearBristol")}
              onClick={clear}
            >
              {t("fields.clear")}
            </Button>
          </>
        ) : (
          <span className="text-muted">{t("vital.notNoted")}</span>
        )}
      </div>
      <HelpPanel help={help} title={t("vital.aboutBristol")}>
        <ul className="text-muted space-y-1 pb-2 text-sm">
          {types.map((o) => (
            <li key={o.value}>{`${o.short} · ${o.text}`}</li>
          ))}
        </ul>
      </HelpPanel>
    </div>
  );
}
