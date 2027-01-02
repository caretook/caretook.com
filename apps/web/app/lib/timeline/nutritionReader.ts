import type { OneReader } from "../scan/scanFound";

import { nutritionTarget, weighNutrition } from "@caretook/data/domain";
import { scan } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

/** A food or drink's package: its Nutrition Facts panel and its front. */
export const nutritionReader: OneReader<"nutritionLabel"> = {
  kind: "nutritionLabel",
  target: nutritionTarget(),
  weigh: weighNutrition,
  // Its name alone is shown as it is read.
  words: { label: () => textOf(scan)("food.name") },
};
