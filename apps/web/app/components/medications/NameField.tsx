import type { ScannedMedication } from "@caretook/data/domain";
import type { MedicationNameRow } from "~/lib/medications/medications.sync";

import { useMemo, useState } from "react";
import { medications, scan } from "@caretook/data/i18n";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { NamePicks } from "~/components/scan";
import { Field } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useText } from "~/lib/i18n/useText";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { useDrugNames } from "~/lib/medications/drugNames";
import { medicationNameSuggestions } from "~/lib/medications/medicationNames";

/**
 * The medication's name: a combo box whose text is the name, with
 * suggestions once you type (the group's names first, then the common medications,
 * then the long list; nothing on focus or for an empty field). Look-alike
 * names (hydroxyzine, hydralazine) are a real risk, so each is listed in
 * full and only a pick fills the field: typing never completes a name, and
 * a pick fills the name, and a combination's ingredient names (`onPick`), never
 * a strength or dose nobody typed. A name, or an ingredient's, that matches
 * one of the recipient's allergies gets a warning ("Matches an allergy on
 * file: Penicillin (severe)"), which never blocks the save. It posts `name`:
 * the medication form's, and the Dose sheet's quick add.
 */
export function NameField({
  defaultValue,
  names,
  read,
  error,
  ingredientNames,
  onPick,
}: {
  defaultValue: string;
  names: readonly MedicationNameRow[];
  /** A scan read this and no listed name is clearly it: the box holds it, the nearest names are picks under it. */
  read?: ScannedMedication["nameRead"];
  error?: string;
  /** What is in it, for the allergy warning. */
  ingredientNames?: readonly string[];
  /** Hears of a suggestion picked, not of typing. */
  onPick?: (label: string) => void;
}) {
  const t = useText(medications);
  const said = useText(scan);
  const [name, setName] = useState(defaultValue);
  const { suggested } = useDrugNames();
  const options = useMemo(
    () => medicationNameSuggestions(name, names, { names: suggested }).map((label) => ({ id: label, label })),
    [name, names, suggested],
  );
  const warn = useAllergyWarning();
  const warning = useMemo(() => warn(name, ingredientNames) ?? undefined, [warn, name, ingredientNames]);
  const pick = (label: string) => {
    setName(label);
    onPick?.(label);
  };

  return (
    <>
      <Field label={t("form.name")} error={error} warning={warning} kind="input" required>
        {(control) => (
          <div data-medication-name-field="">
            <ComboBox
              label={t("form.name")}
              placeholder={t("form.nameHint")}
              options={options}
              inputValue={name}
              onInputChange={setName}
              onSelect={pick}
              emptyText={t("form.noSuggestions")}
              opensOn="typing"
              control={{ ...control, name: "name", maxLength: MEDICATION_LIMITS.name }}
            />
          </div>
        )}
      </Field>
      {/* The box holds what was read: the nearest names stand under it until one is picked or another is typed.
          An empty box always says what was read, picks or none. */}
      {read && (read.nearest.length > 0 ? !name.trim() || name.trim() === read.text : !name.trim()) && (
        <NamePicks
          className="space-y-2 pb-1"
          said={said(read.nearest.length ? "label.nameRead" : "label.nameReadOnly", { text: read.text })}
          label={said("label.picks")}
          names={read.nearest}
          onPick={pick}
        />
      )}
    </>
  );
}
