import type { FoodName } from "@caretook/data/domain";
import type { OneReader } from "../scan/scanFound";
import type { NutritionTitle } from "./nutritionTitles.sync";

import { foodNamer, nutritionTarget, weighNutrition } from "@caretook/data/domain";
import { scan } from "@caretook/data/i18n";
import { useMemo } from "react";
import { textOf } from "../i18n/text";
import { useNutritionTitles } from "./nutritionTitles.sync";
import { useFoodList } from "./useFoodList";

type NutritionReader = OneReader<"nutritionLabel">;

/** A food or drink's package: its Nutrition Facts panel, and its front by the names given. */
export const nutritionReader = (
  listed: readonly FoodName[] = [],
  titles: Record<"food" | "drink", readonly NutritionTitle[]> = { food: [], drink: [] },
): NutritionReader => ({
  kind: "nutritionLabel",
  target: nutritionTarget(
    foodNamer(
      listed,
      (["food", "drink"] as const).flatMap((item) =>
        titles[item].map(({ title }) => ({ name: title, item })),
      ),
    ),
  ),
  weigh: weighNutrition,
  // Its name alone is shown as it is read.
  words: { label: () => textOf(scan)("food.name") },
});

/** That reader with the foods the group has logged and the list's: both are asked for as it mounts. */
export function useNutritionReader(groupId: string, on: boolean): NutritionReader {
  const listed = useFoodList(on);
  const titles = useNutritionTitles(groupId);
  return useMemo(() => nutritionReader(listed, titles), [listed, titles]);
}
