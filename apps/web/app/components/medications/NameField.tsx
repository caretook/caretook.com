import type { ScannedMedication } from "@caretook/data/domain";
import type { MedicationType } from "@caretook/data/schema";
import type { MedicationNameRow } from "~/lib/medications/medications.sync";

import { useCallback, useEffect, useMemo, useState } from "react";
import { medications, scan } from "@caretook/data/i18n";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { NamePicks } from "~/components/scan";
import { Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useAllergyWarning } from "~/lib/medications/useAllergyWarning";
import { useDrugNames } from "~/lib/medications/drugNames";
import { medicationNameSuggestions } from "~/lib/medications/medicationNames";
import { SuggestingNameBox } from "./SuggestingNameBox";

/**
 * The medication's name (`SuggestingNameBox`), with
 * suggestions once you type (the group's names first, then the common medications,
 * then the long lists; nothing on focus or for an empty field), of the chosen `type` alone. Look-alike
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
  type,
  read,
  error,
  ingredientNames,
  onPick,
  onName,
}: {
  defaultValue: string;
  names: readonly MedicationNameRow[];
  /** The type chosen in the form, null for none: any name may still be typed. */
  type: MedicationType | null;
  /** A scan read this and no listed name is clearly it: the box holds it, the nearest names are picks under it. */
  read?: ScannedMedication["nameRead"];
  error?: string;
  /** What is in it, for the allergy warning. */
  ingredientNames?: readonly string[];
  /** Hears of a suggestion picked, not of typing. */
  onPick?: (label: string) => void;
  /** Hears the name as it stands: at first, typed, picked or filled by a scan. */
  onName?: (name: string) => void;
}) {
  const t = useText(medications);
  const said = useText(scan);
  const [name, setName] = useState(defaultValue);
  useEffect(() => onName?.(name), [onName, name]);
  const { suggestedFor } = useDrugNames();
  const suggest = useCallback(
    (typed: string) => medicationNameSuggestions(typed, names, { ...suggestedFor(type), type }),
    [names, suggestedFor, type],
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
            <SuggestingNameBox
              label={t("form.name")}
              placeholder={t("form.nameHint")}
              value={name}
              onChange={setName}
              onPick={pick}
              suggest={suggest}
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
