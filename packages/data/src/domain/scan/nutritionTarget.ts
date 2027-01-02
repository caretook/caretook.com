import type { Nutrient } from "../../db/schema/timeline/nutrition";
import type { ScanLine, ScanText } from "./scanText";
import type { Reading, ScanField, ScanTarget } from "./target";

import { FACTS_PANEL } from "./factsPanel";
import {
  type BigLines,
  bigLines,
  type FrontLists,
  frontName,
  NO_FRONT,
  SEEN_IN,
  seenFront,
} from "./frontName";
import { nameCase } from "./medicationTarget";
import {
  hasNutritionRows,
  isNutritionFacts,
  NUTRIENT_UNITS,
  nutritionIn,
  nutritionSigns,
  type NutritionRead,
  type NutritionValue,
  servingVolume,
} from "./nutritionFacts";

// A package's food or drink, one a scan: its panel's numbers off a photo, its name off the front. The moving camera
// only sees that the panel is there, and asks for the two photos.

export type NutritionField = "name" | "item" | "serving" | "servingsPerContainer" | "calories" | Nutrient;

/** What a food's check starts from: everything as printed, for one serving. Nothing of it is stored before the check. */
export type ScannedNutrition = Omit<NutritionRead, "serving"> & {
  /** The large words on the front, always to be asked, and the printed rows they are. */
  name: { text: string; rows: readonly string[] } | null;
  /** A drink where its serving is a volume. */
  item: "food" | "drink";
  serving: { text: string; row?: string; doubt?: true } | null;
  /** The panel itself was read, not the front alone. */
  panel: boolean;
};

/** No list has foods: a front's words stand as they are printed. */
const NO_LISTS: FrontLists = { listed: () => null, near: () => null };
/** Beside the panel nothing is a name: its "Calories 230" is as large as one. */
const NO_NAME: BigLines = { beside: true, lines: [] };

/**
 * Whether a text read for a food shows its panel: by its heading, or by its rows where that wasn't read. For a scan
 * that knows it is a food's: rows alone prove no kind (`weighNutrition`).
 */
export const isNutritionPanel = (lines: readonly ScanLine[]): boolean =>
  isNutritionFacts(lines) || (!lines.some(({ text }) => FACTS_PANEL.test(text)) && hasNutritionRows(lines));

/** The large words of one photo of the front, a printed row each. One photo stands for as many looks as a name wants. */
function frontRows(lines: readonly ScanLine[]): readonly string[] {
  const view = bigLines(lines);
  let seen = NO_FRONT;
  for (let i = 0; i < SEEN_IN; i++) seen = seenFront(seen, view, NO_LISTS);
  return frontName(seen, []).lines;
}

/**
 * How surely a text is a food's package: by its heading, over every other reader, for a medicine's reads the same
 * panel as a supplement's and a list's may find a row in it. None without the heading.
 */
export const weighNutrition = ({ lines }: Pick<ScanText, "lines">): number =>
  isNutritionFacts(lines) ? lines.length + 3 : 0;

const quiet = (key: NutritionField, hint: string): ScanField<NutritionField> => ({ key, hint, quiet: true });
const FIELDS: readonly ScanField<NutritionField>[] = [
  { key: "name", hint: "The product's name on the front of the package", rulesOnly: true },
  quiet("item", "Food or drink"),
  quiet("serving", "The serving size as printed"),
  quiet("servingsPerContainer", "The servings per container, the number only"),
  quiet("calories", "The calories of one serving, the number only"),
  ...(Object.keys(NUTRIENT_UNITS) as Nutrient[]).map((key) => quiet(key, "Its amount in one serving")),
];

const itemOf = (serving: string | undefined) =>
  serving !== undefined && servingVolume(serving) !== null ? "drink" : "food";

export function nutritionTarget(): ScanTarget<NutritionField, ScannedNutrition> {
  return {
    rows: "one",
    fields: FIELDS,
    read(text): Reading<NutritionField> {
      if (!isNutritionPanel(text.lines)) {
        // Of a live view the turn counts the front's words itself.
        const name = text.seen ? frontRows(text.lines).join(" ") : "";
        return name ? { values: { name }, unsure: [], doubt: ["name"] } : { values: {}, unsure: [] };
      }
      const { serving, servingsPerContainer, calories, nutrients } = nutritionIn(text.lines);
      const values: Partial<Record<NutritionField, string>> = { item: itemOf(serving?.text) };
      if (serving) values.serving = serving.text;
      if (servingsPerContainer) values.servingsPerContainer = String(servingsPerContainer);
      const numbers = { calories, ...nutrients };
      const doubt: NutritionField[] = [];
      for (const [key, said] of Object.entries(numbers) as [keyof typeof numbers, NutritionValue?][]) {
        if (said?.amount == null) continue;
        values[key] = String(said.amount);
        if (said.doubt) doubt.push(key);
      }
      return { values, unsure: [], ...(doubt.length && { doubt }) };
    },
    turn: {
      vital: ["name"],
      links: [],
      filled: [],
      safe: [],
      signs: [],
      lists: NO_LISTS,
      whole: nutritionSigns,
      look({ lines }, reading) {
        const panel = isNutritionPanel(lines);
        return {
          reading,
          big: panel ? NO_NAME : bigLines(lines),
          ...(isNutritionFacts(lines) && { panel: "nutrition" as const }),
          ...(panel && { facts: { kind: "nutrition" as const, printed: 0 } }),
        };
      },
    },
    toDraft({ values }, text, turned) {
      const panel = !!text && isNutritionPanel(text.lines);
      const { serving, calories, nutrients, ...about }: NutritionRead = panel
        ? nutritionIn(text.lines)
        : { nutrients: {} };
      // Off the moving camera no number is sure.
      const unsure = turned ? { doubt: true as const } : {};
      const rows = turned?.from.name ?? (text && !panel ? frontRows(text.lines) : []);
      return {
        ...about,
        name: values.name ? { text: nameCase(values.name)!, rows } : null,
        item: itemOf(serving?.text),
        serving: serving ? { ...serving, ...unsure } : null,
        ...(calories && { calories: { ...calories, ...unsure } }),
        nutrients: Object.fromEntries(
          Object.entries(nutrients).map(([key, said]) => [key, { ...said, ...unsure }]),
        ),
        panel,
      };
    },
    // The panel's numbers are its photo's, whole: never a part of one reading beside a part of another.
    join: (live, photo) =>
      photo.panel ? { ...photo, name: live.name ?? photo.name } : { ...live, name: photo.name ?? live.name },
  };
}
