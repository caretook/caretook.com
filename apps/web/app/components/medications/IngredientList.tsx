import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPrint } from "@caretook/data/i18n";
import {
  firstIngredients,
  ingredientsPerText,
  ingredientText,
  shownIngredients,
} from "@caretook/data/schema";
import { useState } from "react";
import { Button } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";

/**
 * What is in a medication, a line each in the label's order, with what the
 * amounts are for under them. The one display of the ingredients; nothing
 * where there are none to show (`shownIngredients`). With `short`, the
 * rest past the first few (`firstIngredients`) wait behind "Show all 20", which shows them in place.
 */
export function IngredientList({
  medication,
  short = false,
}: {
  medication: Pick<LocalMedication, "name" | "ingredients">;
  short?: boolean;
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const [all, setAll] = useState(false);
  const lines = shownIngredients(medication);
  if (!lines.length) return null;
  const shown = all || !short ? lines : firstIngredients(lines);
  const per = ingredientsPerText(medication.ingredients, words);
  return (
    <div className="space-y-1" data-ingredient-list="">
      <ul className="space-y-1">
        {shown.map((line, i) => (
          <li key={i} className="wrap-break-word" data-ingredient="">
            {keepUnits(ingredientText(line))}
          </li>
        ))}
      </ul>
      {per && (
        <p className="text-muted text-sm" data-ingredients-per="">
          {keepUnits(per)}
        </p>
      )}
      {shown.length < lines.length && (
        <Button variant="link" onClick={() => setAll(true)} data-show-ingredients="">
          {t("page.ingredients.showAll", { count: lines.length })}
        </Button>
      )}
    </div>
  );
}
