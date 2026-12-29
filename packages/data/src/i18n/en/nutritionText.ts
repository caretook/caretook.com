import { defineNamespace } from "../namespace";

// What a nutrition entry says: the portion eaten, the item when the entry has no title, and its other totals, named as
// a Nutrition Facts label names them.
export const nutritionText = defineNamespace("nutritionText", {
  item: {
    food: "Food",
    drink: "Drink",
  },
  portion: {
    none: "Ate none",
    quarter: "Ate a quarter",
    half: "Ate half",
    threeQuarters: "Ate three quarters",
    all: "Ate all",
  },
  line: "{{had}} · {{energy}}",
  nutrient: {
    totalFat: "Total fat",
    saturatedFat: "Saturated fat",
    transFat: "Trans fat",
    cholesterol: "Cholesterol",
    sodium: "Sodium",
    totalCarbohydrate: "Total carbohydrate",
    dietaryFiber: "Dietary fiber",
    totalSugars: "Total sugars",
    addedSugars: "Added sugars",
    protein: "Protein",
    vitaminD: "Vitamin D",
    calcium: "Calcium",
    iron: "Iron",
    potassium: "Potassium",
  },
  serving: "Serving",
  servings: "Servings",
});
