import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPrint } from "@caretook/data/i18n";
import { shownIngredientName } from "@caretook/data/domain";
import { ingredientsPerText, shownIngredients } from "@caretook/data/schema";
import { useState } from "react";
import { Button } from "~/components/ui";
import { keepUnits } from "~/lib/core/keepUnits";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { IngredientTable } from "./IngredientTable";

/** The lines a page shows before "Show all 19": one more is shown too, never left out alone. */
const LINES = 6;

/**
 * What is in a medication, to read: its lines in the label's order in the one table (`IngredientTable`), under what
 * their amounts are for. Nothing where there are none to show (`shownIngredients`).
 */
export function IngredientList({
  medication,
}: {
  medication: Pick<LocalMedication, "name" | "ingredients">;
}) {
  const t = useText(medicationPrint);
  const words = useWords();
  const [all, setAll] = useState(false);
  const lines = shownIngredients(medication);
  if (!lines.length) return null;
  const shown = all || lines.length <= LINES + 1 ? lines : lines.slice(0, LINES);
  const per = ingredientsPerText(medication.ingredients, words);
  return (
    <div className="space-y-1">
      {per && (
        <p className="text-muted text-sm" data-ingredients-per="">
          {keepUnits(per)}
        </p>
      )}
      <IngredientTable
        lines={shown.map(({ name, strength }, i) => ({
          key: String(i),
          // A line with no name is the medication's own.
          name: name ? shownIngredientName(name) : medication.name,
          amount: strength ?? "",
        }))}
      />
      {shown.length < lines.length && (
        <Button variant="link" onClick={() => setAll(true)} data-show-ingredients="">
          {t("page.ingredients.showAll", { count: lines.length })}
        </Button>
      )}
    </div>
  );
}
