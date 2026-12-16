import { defineNamespace } from "../namespace";

// What a nutrition entry's row says: the portion eaten, and the item when the entry has no title.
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
  line: "{{portion}} · {{energy}}",
});
