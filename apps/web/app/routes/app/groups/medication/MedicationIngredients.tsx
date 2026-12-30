import type { LocalMedication, MedicationRow } from "~/lib/medications/medications.sync";

import { medicationPrint } from "@caretook/data/i18n";
import { shownIngredients } from "@caretook/data/schema";
import { AlsoIn, IngredientList } from "~/components/medications";
import { Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * What is in it, first on its page, then the other medicines that hold some of it. No section for a plain
 * medication: its title says it all, and the header has those (`MedicationHeader`).
 */
export function MedicationIngredients({
  medication,
  currentRows,
}: {
  medication: LocalMedication;
  /** The group's current medications as the page opens. */
  currentRows: MedicationRow[];
}) {
  const t = useText(medicationPrint);
  if (!shownIngredients(medication).length) return null;
  return (
    <Section title={t("page.ingredients.title")} id="ingredients">
      <IngredientList medication={medication} short />
      <AlsoIn medication={medication} initialRows={currentRows} link />
    </Section>
  );
}
