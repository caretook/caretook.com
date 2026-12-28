import type { LocalMedication } from "~/lib/medications/medications.sync";

import { medicationPrint } from "@caretook/data/i18n";
import { shownIngredients } from "@caretook/data/schema";
import { IngredientList } from "~/components/medications";
import { Section } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** How many a page shows before "Show all": a combination in full, a multivitamin's first few. */
const INGREDIENTS_SHOWN = 5;

/** What is in it, first on its page. No section for a plain medication: its title says it all. */
export function MedicationIngredients({ medication }: { medication: LocalMedication }) {
  const t = useText(medicationPrint);
  if (!shownIngredients(medication).length) return null;
  return (
    <Section title={t("page.ingredients.title")} id="ingredients">
      <IngredientList medication={medication} limit={INGREDIENTS_SHOWN} />
    </Section>
  );
}
