import { foldHead } from "./pageColumns";

// Oils the lists of medicines have that most papers name as food: "Cook with olive oil instead of butter".

const FOOD_OILS = /^(?:olive|coconut) oil$/;
/** Words of a kitchen, whatever amount stands beside them: "2 tablespoons of olive oil when cooking". */
const KITCHEN =
  /\b(?:cook\w*|bak(?:e|ed|ing)|fry\w*|fried|saute\w*|roast\w*|grill\w*|butter|margarine|lard|fats?|salads?|dressings?|recipes?|eat|eating|nuts|vegetables|cocin\w+|hornear|freir|mantequilla|margarina|manteca|grasas?|ensaladas?|aderezos?|recetas?|com(?:a|er)|nueces|verduras)\b/;
/** What no food has: a strength, a medicine's form, "by mouth". */
const MEDICINAL =
  /\b(?:\d+ ?(?:mg|mcg|iu|units?|unidades)|capsules?|softgels?|caps?|tablets?|drops?|by mouth|capsulas?|tabletas?|gotas?|por via oral)\b/;
/** What makes a line one of something taken or put on, unless a kitchen's word stands in it: an amount, when, on what. */
const DOSED = new RegExp(
  String.raw`\b(?:${[
    String.raw`\d+ ?(?:g|ml|cc)|tablespoons?|teaspoons?|tbsp|tsp|cucharad(?:as?|itas?)`,
    "daily|once|twice|nightly|every|times an?|an? day|at bedtime|as needed|prn|diari[oa]s?|cada|veces|al dia",
    String.raw`segun (?:sea )?necesari[oa]|si (?:es|lo) necesit\w*|si es necesario|cuando (?:sea )?necesari[oa]`,
    "over the counter|otc|sin receta|topical(?:ly)?|topic[oa]|apply|applied|rub|aplique|aplicar|frote|frotar",
    "skin|scalp|hair|ears?|rash|wax|earwax|piel|cuero cabelludo|cabello|pelo|oidos?|orejas?|sarpullido|cera|cerumen",
  ].join("|")})\b`,
);
/** When a medicine is taken, by a meal: no word of a kitchen. */
const BY_A_MEAL =
  /\b(?:before|after|with|without|while|when|antes de|despues de|con|sin|al) (?:you )?(?:eat|eating|food|comer|comida)\b/g;
/** What to do with a medicine, before its name: with nothing else said, the line is a medicine's. */
const TO_TAKE =
  /\b(?:(?:do not|don t|no) (?=take|tome|tomar)|(?:start|begin|stop|hold|continue|resume|keep|take|taking|your|the|new|empiece|comience|suspenda|deje|de|siga|tome|tomar|tomando|su|el)\b)/g;

/** The line ends in what to do with it, whatever heading stands before: "Instructions Stop taking olive oil". */
const ENDS_IN_IT =
  /\b(?:start|begin|stop|hold|continue|resume|take|taking|empiece|comience|suspenda|deje|siga|tome|tomar|tomando)(?: (?:taking|your|the|new|de|a|con|tomar|tomando|su|el))* $/;

/** Whether a row read off `source` is an oil a paper speaks of as food, and no medicine: neither its name alone nor a dose of it. */
export function isFoodLine(name: string | undefined, source: string): boolean {
  const oil = name && foldHead(name);
  if (!oil || !FOOD_OILS.test(oil)) return false;
  const said = foldHead(source).replace(BY_A_MEAL, " ");
  if (MEDICINAL.test(said)) return false;
  if (KITCHEN.test(said)) return true;
  // A heading may stand in the source over the line that names it, or before it.
  const isAlone = (line: string) =>
    line.includes(oil) &&
    (!line.replaceAll(oil, " ").replace(TO_TAKE, " ").trim() ||
      (line.endsWith(oil) && ENDS_IN_IT.test(line.slice(0, -oil.length))));
  return !DOSED.test(said) && !source.split("\n").map(foldHead).some(isAlone);
}
