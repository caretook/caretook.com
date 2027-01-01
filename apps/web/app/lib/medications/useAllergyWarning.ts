import type { AllergyRows } from "./allergies.sync";

import { useCallback } from "react";
import { useGroup } from "../app-shell/group";
import { useWords } from "../i18n/useWords";
import { allergyMatches, allergyWarning } from "./allergies";
import { useAllergies } from "./allergies.sync";

// The allergies before the live query's first answer (a module constant: see `useLiveQuery`).
const NO_ALLERGIES: AllergyRows = { allergyRows: [], statusRows: [] };

/**
 * What to warn of a medicine by this name: "Matches an allergy on file: Penicillin (severe)", or null. Wherever a
 * medicine is about to be added, typed or scanned; it never blocks the save. `ingredientNames`: what is in it.
 */
export function useAllergyWarning() {
  const words = useWords();
  const { id: groupId } = useGroup();
  const { allergies } = useAllergies(groupId, NO_ALLERGIES);
  return useCallback(
    (name: string | undefined, ingredientNames: readonly string[] = []) =>
      name || ingredientNames.length
        ? allergyWarning(allergyMatches(name ?? "", allergies, ingredientNames), words)
        : null,
    [allergies, words],
  );
}
