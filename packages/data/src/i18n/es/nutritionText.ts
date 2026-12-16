import type { nutritionText } from "../en/nutritionText";
import type { Translation } from "../namespace";

export default {
  ns: "nutritionText",
  reviewed: false,
  text: {
    item: {
      food: "Comida",
      drink: "Bebida",
    },
    portion: {
      none: "No comió nada",
      quarter: "Comió un cuarto",
      half: "Comió la mitad",
      threeQuarters: "Comió tres cuartos",
      all: "Comió todo",
    },
    line: "{{portion}} · {{energy}}",
  },
} satisfies Translation<typeof nutritionText>;
