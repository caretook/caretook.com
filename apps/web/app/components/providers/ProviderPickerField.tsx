import type { LocalProvider } from "~/lib/providers/providers.sync";
import type { ProviderFit, ProviderNoun } from "~/lib/providers/providerPicker";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { providerParts } from "@caretook/data/i18n";
import { ChipList, Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { canAddPicked, chosenLabel, pickerOptions } from "~/lib/providers/providerPicker";

type Choice = { kind: "none" } | { kind: "existing"; id: string } | { kind: "new"; name: string };

/**
 * One provider for a form (a medication's prescriber or pharmacy, who
 * diagnosed a condition): once chosen, a chip with × to clear it; otherwise
 * a combo box over the group's providers that `fits`, which can also add the
 * typed name: "Add "<typed>" as a new <noun>". A new one is only a name
 * until the form is saved, when the device writes it with the form's row
 * (one transaction), so cancelling leaves nothing behind. A deleted one
 * already chosen shows "Removed contact". Posts `name` (the id) or `newName`.
 */
export function ProviderPickerField({
  pickerId,
  name,
  newName,
  legend,
  chipsLabel,
  noun,
  placeholder,
  emptyText,
  fits,
  providers,
  initialId,
  initialNew,
  error,
}: {
  /** `data-provider-picker`'s value: which picker this is. */
  pickerId: string;
  name: string;
  newName: string;
  /** "Prescriber". */
  legend: string;
  /** The chosen chip's list name: "Prescriber". */
  chipsLabel: string;
  /** Who it picks: "Find a prescriber", "Clear the prescriber". */
  noun: ProviderNoun;
  placeholder: string;
  emptyText: string;
  fits: ProviderFit;
  providers: readonly LocalProvider[];
  initialId: string | null;
  /** With no `initialId`: a new contact's name to start with, written only on Save. */
  initialNew?: string;
  error?: string;
}) {
  const t = useText(providerParts);
  const words = useWords();
  const labelId = useId();
  const [choice, setChoice] = useState<Choice>(
    initialId
      ? { kind: "existing", id: initialId }
      : initialNew
        ? { kind: "new", name: initialNew }
        : { kind: "none" },
  );
  const [text, setText] = useState("");
  // A pick or a removal changes the field as typing does: the form hears it as an input (its "edited", a
  // scanned value's mark), which the hidden inputs alone never say.
  const root = useRef<HTMLDivElement>(null);
  // Told from the choice itself, never from "the first run": a dev build runs a mount's effects twice.
  const last = useRef(choice);
  useEffect(() => {
    if (last.current === choice) return;
    last.current = choice;
    root.current?.dispatchEvent(new Event("input", { bubbles: true }));
  }, [choice]);
  const options = useMemo(
    () => pickerOptions(providers, fits, text, {}, words),
    [providers, fits, text, words],
  );

  const chosen = choice.kind === "existing" ? providers.find((p) => p.id === choice.id) : null;
  const chipText =
    choice.kind === "new"
      ? chosenLabel(choice.name, { isNew: true }, words)
      : chosen
        ? chosenLabel(chosen.name, { deleted: !!chosen.deletedAt }, words)
        : t(`picker.${noun}.chosen`);

  return (
    <div ref={root} className="fieldset" data-provider-picker={pickerId}>
      <span id={labelId} className="fieldset-legend">
        {legend}
      </span>
      {choice.kind === "none" ? (
        <div role="group" aria-labelledby={labelId}>
          <ComboBox
            label={t(`picker.${noun}.find`)}
            placeholder={placeholder}
            options={options}
            inputValue={text}
            onInputChange={setText}
            onSelect={(id) => {
              setChoice({ kind: "existing", id });
              setText("");
            }}
            emptyText={emptyText}
            {...(canAddPicked(providers, fits, text) && {
              onCreate: (typed: string) => {
                setChoice({ kind: "new", name: typed });
                setText("");
              },
              createLabel: (typed: string) => t(`picker.${noun}.add`, { name: typed }),
            })}
          />
        </div>
      ) : (
        <ChipList
          label={chipsLabel}
          chips={[
            {
              id: choice.kind === "existing" ? choice.id : "new",
              label: chipText,
              // Plain text: a link would leave the form unsaved.
              to: null,
              muted: !!chosen?.deletedAt,
              removeLabel: t(`picker.${noun}.clear`),
              onRemove: () => setChoice({ kind: "none" }),
            },
          ]}
        />
      )}
      <input type="hidden" name={name} value={choice.kind === "existing" ? choice.id : ""} />
      <input type="hidden" name={newName} value={choice.kind === "new" ? choice.name : ""} />
      {error && (
        <Message tone="error" data-picker-error="">
          {error}
        </Message>
      )}
    </div>
  );
}
