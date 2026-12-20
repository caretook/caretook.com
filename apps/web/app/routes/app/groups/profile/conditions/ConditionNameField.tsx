import { setup } from "@caretook/data/i18n";
import { useMemo, useState } from "react";
import { Field } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useText } from "~/lib/i18n/useText";
import { conditionSuggestions } from "~/lib/profiles/conditionSuggestions";
import { CONDITION_FIELD } from "~/lib/profiles/conditionActions";

/**
 * The condition's name (required): a combo box whose text is the name, with
 * plain-language suggestions once you type (the group's own names first;
 * none on focus or for an empty field). Picking one fills it in; any other
 * text is kept as typed. Posts `name`.
 */
export function ConditionNameField({
  initial,
  groupNames,
  error,
}: {
  initial: string;
  groupNames: readonly string[];
  error?: string;
}) {
  const t = useText(setup);
  const [name, setName] = useState(initial);
  const options = useMemo(
    () => conditionSuggestions(name, groupNames).map((label) => ({ id: label, label })),
    [name, groupNames],
  );

  return (
    <Field kind="input" label={t("conditions.form.name")} error={error} required>
      {(control) => (
        <div data-condition-name-field="">
          <ComboBox
            label={t("conditions.form.name")}
            placeholder={t("conditions.form.nameExample")}
            options={options}
            inputValue={name}
            onInputChange={setName}
            onSelect={setName}
            emptyText={t("conditions.form.noSuggestions")}
            opensOn="typing"
            control={control}
          />
          <input type="hidden" name={CONDITION_FIELD.name} value={name} />
        </div>
      )}
    </Field>
  );
}
