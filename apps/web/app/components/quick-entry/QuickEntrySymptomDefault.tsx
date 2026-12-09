import type { SymptomDefault } from "./quickEntryCards";

import { useId } from "react";
import { jot } from "@caretook/data/i18n";
import { ChipGroup } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { mark, nodesIn } from "./nodesIn";

/**
 * A symptom card's default: the typed name is like
 * names the group has, so the card saves as the closest one ("Saves as
 * Knee pain"), with the others and the name as typed one tap away, as the
 * card's other readings are (`ChipGroup`). It never stops Save or takes
 * focus: the timeline's sheet asks instead (`SymptomGate`), but a quick
 * line goes ahead.
 */
export function QuickEntrySymptomDefault({
  symptom,
  onChoose,
}: {
  symptom: SymptomDefault;
  /** The catalog's name to use, or null to add the name as typed. */
  onChoose: (use: string | null) => void;
}) {
  const t = useText(jot);
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="mt-2 space-y-1.5 text-sm" data-symptom-default="">
      <p id={id} className="text-muted">
        {nodesIn(t("card.savesAs", { name: mark("name") }), {
          name: <span className="text-base-content font-medium">{symptom.using}</span>,
        })}
      </p>
      <ChipGroup
        label={t("card.otherNames", { name: symptom.typed })}
        actions={[
          ...symptom.others.map((type) => ({
            id: type.id,
            label: t("card.useName", { name: type.name }),
            onPress: () => onChoose(type.name),
          })),
          { id: "new", label: t("card.addAsNew", { name: symptom.typed }), onPress: () => onChoose(null) },
        ]}
      />
    </div>
  );
}
