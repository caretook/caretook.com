import type { ScannedMedication } from "@caretook/data/domain";
import type { AllergyRows } from "~/lib/medications/allergies.sync";
import type { MedicationNameRow } from "~/lib/medications/medications.sync";

import { useMemo, useState } from "react";
import { medications, scan } from "@caretook/data/i18n";
import { MEDICATION_LIMITS } from "@caretook/data/schema";
import { Button, Field } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { allergyMatches, allergyWarning } from "~/lib/medications/allergies";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { useAllergies } from "~/lib/medications/allergies.sync";
import { useDrugNames } from "~/lib/medications/drugNames";
import { medicationNameSuggestions } from "~/lib/medications/medicationNames";

// The allergies before the live query's first answer (a module constant: see `useLiveQuery`).
const NO_ALLERGIES: AllergyRows = { allergyRows: [], statusRows: [] };

/**
 * The medication's name: a combo box whose text is the name, with
 * suggestions once you type (the group's names first, then the common medications,
 * then the long list; nothing on focus or for an empty field). Look-alike
 * names (hydroxyzine, hydralazine) are a real risk, so each is listed in
 * full and only a pick fills the field: typing never completes a name, and
 * a pick fills the name alone, never a strength or dose. A name that matches
 * one of the recipient's allergies gets a warning ("Matches an allergy on
 * file: Penicillin (severe)"), which never blocks the save. It posts `name`:
 * the medication form's, and the Dose sheet's quick add.
 */
export function NameField({
  defaultValue,
  names,
  read,
  error,
}: {
  defaultValue: string;
  names: readonly MedicationNameRow[];
  /** A scan read this and no listed name is clearly it: the box holds it, the nearest names are picks under it. */
  read?: ScannedMedication["nameRead"];
  error?: string;
}) {
  const t = useText(medications);
  const said = useText(scan);
  const words = useWords();
  const [name, setName] = useState(defaultValue);
  const { suggested } = useDrugNames();
  const options = useMemo(
    () => medicationNameSuggestions(name, names, { names: suggested }).map((label) => ({ id: label, label })),
    [name, names, suggested],
  );
  const { id: groupId } = useGroup();
  const { allergies } = useAllergies(groupId, NO_ALLERGIES);
  const warning = useMemo(
    () => allergyWarning(allergyMatches(name, allergies), words) ?? undefined,
    [name, allergies, words],
  );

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
              onSelect={setName}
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
        <div className="space-y-2 pb-1" data-name-read="">
          <p className="text-sm">
            {said(read.nearest.length ? "label.nameRead" : "label.nameReadOnly", { text: read.text })}
          </p>
          {read.nearest.length > 0 && (
            <ul aria-label={said("label.picks")} className="flex flex-wrap gap-2">
              {read.nearest.map((near) => (
                <li key={near}>
                  {/* A suggestion is a pill, as the entry's are (`PeriodSuggestionChip`). */}
                  <Button
                    variant="ghost"
                    size="sm"
                    shape="pill"
                    className="bg-primary/10 text-primary-ink"
                    onClick={() => setName(near)}
                  >
                    {near}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
