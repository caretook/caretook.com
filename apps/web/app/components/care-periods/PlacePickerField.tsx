import type { LocalProvider } from "~/lib/providers/providers.sync";

import { useId, useMemo, useState } from "react";
import { ChipList, Message } from "~/components/ui";
import { ComboBox } from "~/components/ui/combobox";
import { FIELD } from "~/lib/care-periods/periodFormData";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { carePeriods } from "@caretook/data/i18n";
import { canAddPlace, placeChipLabel, placeOptions } from "~/lib/care-periods/periodPlaces";

type Choice = { kind: "none" } | { kind: "existing"; id: string } | { kind: "new"; name: string };

/**
 * Where care is: once chosen, a chip with × to clear it; otherwise a combo
 * box over the group's providers (practices first), which can also add the
 * typed name as a new place: "Add "<typed>" as a new place". A new place is
 * only a name until the form is saved, when the device writes it with the
 * period (one transaction), so cancelling leaves nothing behind. Posts
 * `placeProviderId` or `newPlace`.
 */
export function PlacePickerField({
  providers,
  initialId,
  error,
}: {
  providers: readonly LocalProvider[];
  initialId: string | null;
  error?: string;
}) {
  const t = useText(carePeriods);
  const language = useLanguage();
  const labelId = useId();
  const [choice, setChoice] = useState<Choice>(
    initialId ? { kind: "existing", id: initialId } : { kind: "none" },
  );
  const [text, setText] = useState("");
  const options = useMemo(
    () => placeOptions(providers, text, undefined, language),
    [providers, text, language],
  );

  const chosen = choice.kind === "existing" ? providers.find((p) => p.id === choice.id) : null;
  const chipText =
    choice.kind === "new"
      ? placeChipLabel(choice.name, { isNew: true }, language)
      : chosen
        ? placeChipLabel(chosen.name, { deleted: !!chosen.deletedAt }, language)
        : t("place.chosen");

  return (
    <div className="fieldset" data-place-picker>
      <span id={labelId} className="fieldset-legend">
        {t("place.title")}
      </span>
      {choice.kind === "none" ? (
        <div role="group" aria-labelledby={labelId}>
          <ComboBox
            label={t("place.find")}
            placeholder={t("place.search")}
            options={options}
            inputValue={text}
            onInputChange={setText}
            onSelect={(id) => {
              setChoice({ kind: "existing", id });
              setText("");
            }}
            emptyText={t("place.noMatch")}
            {...(canAddPlace(providers, text) && {
              onCreate: (name: string) => {
                setChoice({ kind: "new", name });
                setText("");
              },
              createLabel: (typed: string) => t("place.add", { name: typed }),
            })}
          />
        </div>
      ) : (
        <ChipList
          label={t("place.title")}
          chips={[
            {
              id: choice.kind === "existing" ? choice.id : "new",
              label: chipText,
              // Plain text: a link would leave the form unsaved.
              to: null,
              muted: !!chosen?.deletedAt,
              removeLabel: t("place.clear"),
              onRemove: () => setChoice({ kind: "none" }),
            },
          ]}
        />
      )}
      <input type="hidden" name={FIELD.placeProviderId} value={choice.kind === "existing" ? choice.id : ""} />
      <input type="hidden" name={FIELD.newPlace} value={choice.kind === "new" ? choice.name : ""} />
      {error && (
        <Message tone="error" data-picker-error="">
          {error}
        </Message>
      )}
    </div>
  );
}
