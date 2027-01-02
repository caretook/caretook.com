import { foldHead } from "./pageColumns";

// Oils the lists of medicines have that most papers name as food: "Cook with olive oil instead of butter".

const FOOD_OILS = /^(?:olive|coconut) oil$/;
/** Words of a kitchen or of diet advice, whatever household amount stands beside them: "2 tablespoons when cooking". */
const FOOD =
  /\b(?:cook\w*|bak(?:e|ed|ing)|fry\w*|fried|saute\w*|roast\w*|grill\w*|butter|margarine|lard|fats?|salads?|soups?|dressings?|recipes?|eat|eating|nuts|vegetables|virgin|mediterranean|limit|cholesterol|healthy (?:heart|diet|oils?)|cocin\w+|hornear|freir|mantequilla|margarina|manteca|grasas?|ensaladas?|sopas?|aderezos?|recetas?|com(?:a|er)|nueces|verduras|limite|colesterol)\b/;
/** What no food has: a strength, a medicine's form, "by mouth", so many mL so often. */
const MEDICINAL =
  /\b(?:\d+ ?(?:mg|mcg|iu|units?|unidades)|capsules?|softgels?|caps?|tablets?|drops?|by mouth|capsulas?|tabletas?|gotas?|por via oral|\d+ ?ml (?:(?:once|twice) )?(?:a day|daily|at|every|cada|al dia|diari[oa]s?))\b/;
/** When a medicine is taken, by a meal: no word of a kitchen. */
const BY_A_MEAL =
  /\b(?:before|after|with|without|while|when|antes de|despues de|con|sin|al) (?:you )?(?:eat|eating|food|comer|comida)\b/g;

/** Whether a row read off `source` is an oil a paper speaks of as food. In doubt it stays a medicine's. */
export function isFoodLine(name: string | undefined, source: string): boolean {
  if (!name || !FOOD_OILS.test(foldHead(name))) return false;
  const said = foldHead(source).replace(BY_A_MEAL, " ");
  return !MEDICINAL.test(said) && FOOD.test(said);
}
