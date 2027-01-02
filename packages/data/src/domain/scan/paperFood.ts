import { foldHead } from "./pageColumns";

// Oils the lists of medicines have that most papers name as food: "Cook with olive oil instead of butter".

const FOOD_OILS = /^(?:olive|coconut) oil$/;
/** Words of a kitchen or of diet advice, whatever household amount stands beside them: "2 tablespoons when cooking". */
const FOOD =
  /\b(?:cook\w*|bak(?:e|ed|ing)|fry\w*|fried|saute\w*|roast\w*|grill\w*|butter|margarine|lard|fats?|salads?|soups?|dressings?|recipes?|eat|eating|nuts|vegetables|mediterranean|limit (?:the |your |extra )*(?:virgin |olive |coconut )*oils?|healthy (?:heart|diet|oils?)|cocin\w+|hornear|freir|mantequilla|margarina|manteca|grasas?|ensaladas?|sopas?|aderezos?|recetas?|com(?:a|er)|nueces|verduras|limite (?:el |su |tu )*aceites?)\b/;
/** Words of a kitchen that stand in a medicine's line too: "1 tablespoon daily for cholesterol", "Virgin coconut oil". */
const MAYBE_FOOD =
  /\b(?:(?:use|using|choose|try|buy|switch to|prefer) (?:\w+ )*virgin|limit|(?<!\bfor (?:\w+ )?)cholesterol|instead of|meals?|bread|toast|(?:other|all|any|these|most|vegetable|seed) oils|(?:use|usar|elija|prefiera) (?:\w+ )*virgen|colesterol|en (?:lugar|vez) de|comidas?|pan|otros aceites)\b/;
/** What outweighs those: it is taken, goes on the skin, or is so much so often. */
const AS_A_DOSE =
  /\b(?:tak(?:e|es|en|ing)|start(?! using)|apply|applied|skin|scalp|rash|ears?|tom(?:e|a|ar|ando)|aplique|aplicar|piel|oidos?)\b|\b(?:\d+(?:[/.]\d+)?|one|two|half|una?|dos|media) ?(?:tablespoons?|teaspoons?|tbsps?|tsps?|ml|cucharad(?:it)?as?|cucharaditas?)\b.*\b(?:daily|a day|per day|once|twice|every|each|nightly|at bedtime|cada|al dia|diari[oa]s?|veces)\b/;
/** What no food has: a strength, a medicine's form, "by mouth", so many mL so often. */
const MEDICINAL =
  /\b(?:\d+ ?(?:mg|mcg|iu|units?|unidades)|capsules?|softgels?|caps?|tablets?|drops?|by mouth|capsulas?|tabletas?|gotas?|por via oral|\d+ ?ml (?:(?:once|twice) )?(?:a day|daily|at|every|cada|al dia|diari[oa]s?))\b/;
/** When a medicine is taken, by a meal: no word of a kitchen. */
const BY_A_MEAL =
  /\b(?:before|after|with|without|while|when|antes de|despues de|con|sin|al) (?:you |your |each |every |the |las |los |sus |cada )?(?:eat|eating|food|meals?|comer|comidas?)\b/g;

/** Whether a row read off `source` is an oil a paper speaks of as food. In doubt it stays a medicine's. */
export function isFoodLine(name: string | undefined, source: string): boolean {
  if (!name || !FOOD_OILS.test(foldHead(name))) return false;
  const said = foldHead(source).replace(BY_A_MEAL, " ");
  return !MEDICINAL.test(said) && (FOOD.test(said) || (MAYBE_FOOD.test(said) && !AS_A_DOSE.test(said)));
}
