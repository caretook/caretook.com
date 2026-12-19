import type { LocalCondition } from "~/lib/profiles/conditions.sync";

import { useId, useMemo, useState } from "react";
import { common, medications } from "@caretook/data/i18n";
import { ChipList, Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { conditionChoices, hasConditionChoices } from "~/lib/profiles/medicationConditionChoices";
import { useText } from "~/lib/i18n/useText";
import { FIELD } from "~/lib/medications/medicationFormData";

/**
 * The medication form's "For" field: any number of the
 * recipient's conditions, each a chip with × once chosen, picked from a
 * combo box over the live active ones (a resolved one only when the
 * medication is already for it). Posts one `conditionId` per chosen
 * condition. Beside the free-text reason, which stays. Left out when the
 * profile has nothing to offer.
 */
export function ConditionsField({
  conditions,
  initialIds,
  error,
}: {
  /** The recipient's live conditions. */
  conditions: readonly LocalCondition[];
  /** What the medication is for as the form opens. */
  initialIds: readonly string[];
  error?: string;
}) {
  const t = useText(medications);
  const tCommon = useText(common);
  const legendId = useId();
  const [chosen, setChosen] = useState<string[]>(() => [...initialIds]);
  const [text, setText] = useState("");
  const options = useMemo(
    () => conditionChoices({ conditions, linkedIds: initialIds, chosenIds: chosen, text }),
    [conditions, initialIds, chosen, text],
  );
  const byId = useMemo(() => new Map(conditions.map((c) => [c.id, c])), [conditions]);
  // A chosen condition deleted while the form is open drops out.
  const shown = chosen.filter((id) => byId.has(id));

  if (!hasConditionChoices(conditions, initialIds) && !shown.length) return null;

  return (
    <div className="fieldset" data-conditions-picker>
      <span id={legendId} className="fieldset-legend">
        {t("conditions.for")}
      </span>
      {shown.length > 0 && (
        <ChipList
          label={t("conditions.chosen")}
          className="mb-1.5"
          chips={shown.map((id) => {
            const condition = byId.get(id)!;
            return {
              id,
              label: condition.name,
              // Plain text: a link would leave the form unsaved.
              to: null,
              muted: condition.status === "resolved",
              removeLabel: tCommon("kit.remove", { label: condition.name }),
              onRemove: () => setChosen((ids) => ids.filter((c) => c !== id)),
            };
          })}
        />
      )}
      <div role="group" aria-labelledby={legendId}>
        <ComboBox
          label={t("conditions.add")}
          placeholder={t("conditions.choose")}
          options={options}
          inputValue={text}
          onInputChange={setText}
          onSelect={(id) => {
            setChosen((ids) => (ids.includes(id) ? ids : [...ids, id]));
            setText("");
          }}
          emptyText={t("conditions.noOthers")}
        />
      </div>
      {shown.map((id) => (
        <input key={id} type="hidden" name={FIELD.conditionId} value={id} />
      ))}
      {error && (
        <Message tone="error" data-picker-error="">
          {error}
        </Message>
      )}
    </div>
  );
}
