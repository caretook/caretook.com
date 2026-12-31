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
    line: "{{had}} · {{energy}}",
    day: {
      drinks: "Bebidas: cerca de {{volume}}",
      about: "Cerca de {{energy}}",
      atLeast: "Al menos {{energy}}",
      missing: "faltan calorías en {{missing}} de {{entries}}",
      allMissing: "Faltan calorías en {{missing}} de {{entries}}",
    },
    nutrient: {
      totalFat: "Grasa total",
      saturatedFat: "Grasa saturada",
      transFat: "Grasa trans",
      cholesterol: "Colesterol",
      sodium: "Sodio",
      totalCarbohydrate: "Carbohidrato total",
      dietaryFiber: "Fibra dietética",
      totalSugars: "Azúcares totales",
      addedSugars: "Azúcares añadidos",
      protein: "Proteína",
      vitaminD: "Vitamina D",
      calcium: "Calcio",
      iron: "Hierro",
      potassium: "Potasio",
    },
    serving: "Porción",
    servings: "Porciones",
  },
} satisfies Translation<typeof nutritionText>;
