import type { LocalMedication } from "~/lib/medications/medications.sync";

import { useId, useMemo, useState } from "react";
import { common, medicationPages } from "@caretook/data/i18n";
import { medicationTitle } from "@caretook/data/schema";
import { ChipList, toast } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useText } from "~/lib/i18n/useText";
import { PASS_FIELD } from "./passActions";

const matches = (label: string, text: string) => {
  const typed = text.trim().toLocaleLowerCase();
  return !typed || label.toLocaleLowerCase().includes(typed);
};

/**
 * A Med time's medications in its edit sheet: each a chip (the medication
 * form's "For" field's control: chosen things in a form are chips, not the
 * list's cards, whose links would leave the form unsaved). Writers take one
 * out with its × ("Removed" with Undo, no confirm) and put another in from a
 * combo box over `others`; the save posts one `removeMedication` or
 * `addMedication` per change, so a medication another device moved meanwhile
 * keeps its move. Readers see the chips only.
 */
export function PassMedicationsField({
  passName,
  medications,
  others,
  canWrite,
}: {
  passName: string;
  /** The current medications in it, live. */
  medications: readonly LocalMedication[];
  /** Current medications at set times not in it, live: what can be added. */
  others: readonly LocalMedication[];
  canWrite: boolean;
}) {
  const t = useText(medicationPages);
  const shared = useText(common);
  const legendId = useId();
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [text, setText] = useState("");

  const kept = medications.filter((m) => !removed.includes(m.id));
  const joining = others.filter((m) => added.includes(m.id));
  const shown = [...kept, ...joining];
  const options = useMemo(
    () =>
      [...others.filter((m) => !added.includes(m.id)), ...medications.filter((m) => removed.includes(m.id))]
        .map((m) => ({ id: m.id, label: medicationTitle(m) }))
        .filter((o) => matches(o.label, text)),
    [others, medications, added, removed, text],
  );

  const take = (medication: LocalMedication) => {
    const { id } = medication;
    const wasAdded = added.includes(id);
    if (wasAdded) setAdded((ids) => ids.filter((a) => a !== id));
    else setRemoved((ids) => [...ids, id]);
    toast({
      message: t("passes.removed", { name: medicationTitle(medication), pass: passName }),
      undo: () =>
        wasAdded
          ? setAdded((ids) => (ids.includes(id) ? ids : [...ids, id]))
          : setRemoved((ids) => ids.filter((r) => r !== id)),
    });
  };
  const put = (id: string) => {
    if (removed.includes(id)) setRemoved((ids) => ids.filter((r) => r !== id));
    else setAdded((ids) => (ids.includes(id) ? ids : [...ids, id]));
    setText("");
  };

  return (
    <div className="fieldset" data-pass-medications-field>
      <span id={legendId} className="fieldset-legend">
        {t("passes.medications")}
      </span>
      {shown.length > 0 ? (
        <ChipList
          label={t("passes.inPass", { pass: passName })}
          className="mb-1.5"
          chips={shown.map((m) => ({
            id: m.id,
            label: medicationTitle(m),
            to: null,
            ...(canWrite && {
              removeLabel: shared("kit.remove", { label: medicationTitle(m) }),
              onRemove: () => take(m),
            }),
          }))}
        />
      ) : (
        <p className="text-muted mb-1.5 text-sm" data-pass-medications-none>
          {t("passes.noMedications")}
        </p>
      )}
      {canWrite && (
        <div role="group" aria-labelledby={legendId}>
          <ComboBox
            label={t("passes.addMedication", { pass: passName })}
            placeholder={t("passes.chooseMedication")}
            options={options}
            inputValue={text}
            onInputChange={setText}
            onSelect={put}
            emptyText={t("passes.noOtherMedications")}
          />
        </div>
      )}
      {medications
        .filter((m) => removed.includes(m.id))
        .map((m) => (
          <input key={m.id} type="hidden" name={PASS_FIELD.removeMedication} value={m.id} />
        ))}
      {joining.map((m) => (
        <input key={m.id} type="hidden" name={PASS_FIELD.addMedication} value={m.id} />
      ))}
    </div>
  );
}
