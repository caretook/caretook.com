import type { ScanLine } from "./scanText";

// Made-up packages, each with the rows that are right. No real product's words or numbers are in them.

/** A printed line: its words, how far right, how far down, and how tall. */
const at = (text: string, x: number, y: number, tall = 2): ScanLine => ({
  text,
  box: { x: x / 100, y: y / 100, width: (text.length * tall) / 250, height: tall / 100 },
});

const HEAD = [
  at("Nutrition Facts", 10, 5, 5),
  at("8 servings per container", 10, 11),
  at("Serving size 2/3 cup (55g)", 10, 14),
  at("Amount per serving", 10, 18),
];
const FOOT = [
  at("*The % Daily Value (DV) tells you how much a nutrient in a", 10, 72),
  at("serving of food contributes to a daily diet. 2,000 calories", 10, 74),
  at("Total Fat 65g 80g", 10, 78),
];

/** One column, each row's name and amount read as one line, the calories a large number of their own. */
export const PLAIN: readonly ScanLine[] = [
  ...HEAD,
  at("Calories", 10, 21, 3),
  at("230", 40, 20, 5),
  at("% Daily Value*", 35, 26),
  at("Total Fat 8g 10%", 10, 29),
  at("Saturated Fat 1g 5%", 12, 32),
  at("Trans Fat Og", 12, 35),
  at("Cholesterol 0mg 0%", 10, 38),
  at("Sodium 1,160mg 50%", 10, 41),
  at("Total Carbohydrate 37g 13%", 10, 44),
  at("Dietary Fiber 4g 14%", 12, 47),
  at("Total Sugars 12g", 12, 50),
  at("Includes 10g Added Sugars 20%", 14, 53),
  at("Protein 3.5g", 10, 56),
  at("Vitamin D 2mcg 10% • Calcium 260mg 20%", 10, 60),
  at("Iron 8mg 45%", 10, 63),
  at("Potassium 235mg 6%", 10, 66),
  ...FOOT,
];
export const PLAIN_SAYS = {
  calories: 230,
  totalFat: 8,
  saturatedFat: 1,
  transFat: 0,
  cholesterol: 0,
  sodium: 1160,
  totalCarbohydrate: 37,
  dietaryFiber: 4,
  totalSugars: 12,
  addedSugars: 10,
  protein: 3.5,
  vitaminD: 2,
  calcium: 260,
  iron: 8,
  potassium: 235,
};

/** The amounts read as a column of their own, the calories under their word, two values in doubt. */
export const APART: readonly ScanLine[] = [
  ...HEAD,
  at("Calories", 10, 21, 3),
  at("150", 10, 25, 4),
  at("Total Fat", 10, 31),
  at("7g", 32, 31),
  at("9%", 45, 31),
  at("Sodium", 10, 34),
  at("95g", 32, 34),
  at("Dietary Fiber", 12, 37),
  at("less than 1g", 32, 37),
  at("Protin 2g", 10, 40),
];

/** Amounts per serving beside those per container. */
export const TWO_COLUMNS: readonly ScanLine[] = [
  ...HEAD,
  at("Calories", 10, 21, 3),
  at("220", 40, 21, 4),
  at("440", 60, 21, 4),
  at("Total Fat 5g 6% 10g 13%", 10, 29),
  at("Sodium 240mg 10% 480mg 21%", 10, 32),
  at("Protein 9g 18g", 10, 35),
];
export const AS_PREPARED: readonly ScanLine[] = [
  ...HEAD,
  at("Per 1/4 cup mix", 35, 20),
  at("As prepared", 60, 20),
  at("Calories 160", 10, 24, 3),
  at("Total Fat 2g", 10, 29),
  at("Sodium 300mg", 10, 32),
];

const drink = (serving: string): readonly ScanLine[] => [
  at("Nutrition Facts", 10, 5, 5),
  at("1 serving per container", 10, 11),
  at("Serving size", 10, 14),
  at(serving, 40, 14),
  at("Calories 140", 10, 20, 4),
  at("Total Fat 0g 0%", 10, 29),
  at("Sodium 45mg 2%", 10, 32),
  at("Total Carbohydrate 39g 14%", 10, 35),
  at("Total Sugars 39g", 12, 38),
  at("Protein 0g", 10, 41),
];
export const DRINK = drink("12 fl oz (355 mL)");
/** A drink's, whose serving says no volume. */
export const CAN = drink("1 can");

/** A small bottle's: one text over several lines, each fact parted wherever a line ends. */
export const RUNNING: readonly ScanLine[] = [
  "Nutrition Facts Servings: 47, Serving size: 2 tsp",
  "(10mL), Amount per serving: Calories 5, Total Fat",
  "0g (0% DV), Sat. Fat Og (0% DV), Trans Fat 0g,",
  "Cholest. 0mg (0% DV), Sodium 190mg (8% DV), Total",
  "Carb. 1g (0% DV), Fiber 0g (0% DV), Total Sugars",
  "0g (Incl. 0g Added Sugars, 0% DV), Protein 0g,",
  "Vit. D 0mcg (0% DV), Calcium 10mg (0% DV), Iron 0mg",
  "(0% DV), Potas. 20mg (0% DV). INGREDIENTS: MADE-UP PEARS",
].map((text, i) => at(text, 10, 10 + 2.4 * i));
export const RUNNING_SAYS = {
  calories: 5,
  totalFat: 0,
  saturatedFat: 0,
  transFat: 0,
  cholesterol: 0,
  sodium: 190,
  totalCarbohydrate: 1,
  dietaryFiber: 0,
  totalSugars: 0,
  addedSugars: 0,
  protein: 0,
  vitaminD: 0,
  calcium: 10,
  iron: 0,
  potassium: 20,
};

/** A protein powder's: what a food's panel prints, under a supplement's heading. */
export const POWDER: readonly ScanLine[] = [
  at("Supplement Facts", 10, 5, 4),
  at("Serving Size 1 scoop (31 g)", 10, 11),
  at("Amount Per Serving", 10, 15),
  at("% Daily Value", 45, 15),
  at("Calories 120", 10, 19),
  at("Total Carbohydrate 3 g 1%", 10, 22),
  at("Protein 24 g 48%", 10, 25),
  at("Calcium 130 mg 10%", 10, 28),
  at("Sodium 50 mg 2%", 10, 31),
  at("Iron 1 mg 6%", 10, 34),
];

/** A front: its name in large words, its maker and its weight smaller. */
export const FRONT: readonly ScanLine[] = [
  at("made-up mills", 30, 10, 3),
  at("OAT & HONEY", 20, 25, 10),
  at("CRUNCH", 25, 38, 10),
  at("NET WT 15.5 OZ", 30, 80, 2),
];
