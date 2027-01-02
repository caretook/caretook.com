import { foldHead } from "./pageColumns";

// Oils the lists of medicines have that most papers name as food: "Cook with olive oil instead of butter".

const FOOD_OILS = /^(?:olive|coconut) oil$/;
/** Words of a kitchen, whatever amount stands beside them: "2 tablespoons of olive oil when cooking". */
const KITCHEN =
  /\b(?:cook\w*|bak(?:e|ed|ing)|fry\w*|fried|saute\w*|roast\w*|grill\w*|butter|margarine|lard|fats?|salads?|dressings?|recipes?|eat|eating|nuts|vegetables|cocin\w+|hornear|freir|mantequilla|margarina|manteca|grasas?|ensaladas?|aderezos?|recetas?|com(?:a|er)|nueces|verduras)\b/;
/** What no food has: a strength, a medicine's form, "by mouth". */
const MEDICINAL =
  /\b(?:\d+ ?(?:mg|mcg|iu|units?|unidades)|capsules?|softgels?|caps?|tablets?|drops?|by mouth|capsulas?|tabletas?|gotas?|por via oral)\b/;
/** What makes a line one of something taken or put on, unless a kitchen's word stands in it: an amount, how often. */
const DOSED =
  /\b(?:\d+ ?(?:g|ml|cc)|tablespoons?|teaspoons?|tbsp|tsp|daily|once|twice|nightly|every|times an?|an? day|at bedtime|cucharad(?:as?|itas?)|diari[oa]s?|cada|veces|al dia)\b/;
/** What to do with a medicine, before its name: with nothing else said, the line is a medicine's. */
const TO_TAKE =
  /\b(?:start|begin|stop|hold|continue|resume|keep|take|taking|your|the|new|empiece|comience|suspenda|deje|de|siga|continue|tome|tomar|tomando|su|el)\b/g;

/** Whether a row read off `source` is an oil a paper speaks of as food, and no medicine: neither its name alone nor a dose of it. */
export function isFoodLine(name: string | undefined, source: string): boolean {
  const oil = name && foldHead(name);
  if (!oil || !FOOD_OILS.test(oil)) return false;
  const said = foldHead(source);
  if (MEDICINAL.test(said)) return false;
  return (
    KITCHEN.test(said) || (!DOSED.test(said) && said.replaceAll(oil, " ").replace(TO_TAKE, " ").trim() !== "")
  );
}
