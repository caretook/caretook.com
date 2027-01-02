import type { Nutrient } from "../../db/schema/timeline/nutrition";
import type { ScanLine, ScanText } from "./scanText";
import type { Reading, ScanField, ScanTarget } from "./target";

import { type FoodNamer, type FrontLine, printedNames } from "./foodNamed";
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
import {
  hasNutritionRows,
  isNutritionFacts,
  measureVolume,
  type NetContents,
  netContentsIn,
  NUTRIENT_UNITS,
  nutritionIn,
  nutritionSigns,
  type NutritionRead,
  type NutritionServing,
  type NutritionValue,
  servingVolume,
  servingWeighs,
} from "./nutritionFacts";
import { foodLook, frontLines } from "./nutritionSeen";

// A package's food or drink, one a scan: its panel's numbers, read live where all of them are sure and else off a
// photo, and its name and a drink's size off the front.

export type NutritionField = "name" | "item" | "serving" | "servingsPerContainer" | "calories" | Nutrient;

/** What a food's check starts from: everything as printed, for one serving. Nothing of it is stored before the check. */
export type ScannedNutrition = Omit<NutritionRead, "serving"> & {
  /**
   * What the front's words name, always to be asked ("": no food we know), and those words as printed. `guesses`: names
   * those words may be, only ever to pick.
   */
  name: {
    text: string;
    rows: readonly string[];
    guesses?: readonly string[];
    item?: "food" | "drink";
  } | null;
  /** How much the front says is in the package: a drink's amount where the panel gives none (`packageVolume`). */
  net?: NetContents;
  /** The front's volumes where its looks settled on none. */
  sizes?: readonly number[];
  /** A drink where its serving, or the package that is one serving, is a volume; else what its name is. */
  item: "food" | "drink";
  serving: NutritionServing | null;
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

/** The package is one serving, and that says neither a volume nor a weight ("1 can"): its front says how much it is. */
const wantsVolume = ({ serving, servingsPerContainer }: NutritionRead) =>
  !!serving &&
  servingsPerContainer === 1 &&
  servingVolume(serving.text) === null &&
  !servingWeighs(serving.text);
/** What one serving of a drink holds by the front of its package, in mL: null where the panel says, or nothing does. */
export const packageVolume = (food: Pick<ScannedNutrition, "net" | "serving" | "servingsPerContainer">) =>
  food.net && wantsVolume({ nutrients: {}, ...food, serving: food.serving ?? undefined })
    ? food.net.volume
    : null;
/** A serving that is the package's own container. */
const CONTAINER = /\b(?:can|bottle|pouch|carton|box|lata|botella|caja)\b/i;
/** So near each other, two volumes are one in two units ("8 fl oz" is 237 mL, a cup 240). */
const SAME_VOLUME = 0.05;
/**
 * What one serving of a drink may hold, in mL, the likeliest first, where the panel gives no volume: its kitchen
 * measure, then its share of the front's size. Only ever to pick.
 */
export function volumeGuesses({
  serving,
  servingsPerContainer,
  net,
  sizes = [],
}: Pick<ScannedNutrition, "serving" | "servingsPerContainer" | "net" | "sizes">): number[] {
  const measure = serving && measureVolume(serving.text);
  const fronts = net ? [net.volume] : sizes;
  // A serving that is a container is what the front says, of a pack of several too; any other is its share of it.
  const parts = CONTAINER.test(serving?.text ?? "") ? 1 : (servingsPerContainer ?? 1);
  const printed = fronts.map((size) => Math.round(size / parts));
  const all: number[] = [];
  for (const one of [...(measure ? [measure] : []), ...printed])
    if (one > 0 && !all.some((had) => Math.abs(had - one) <= SAME_VOLUME * had)) all.push(one);
  return all;
}
const withItem = (food: Omit<ScannedNutrition, "item">): ScannedNutrition => {
  const serving = food.serving?.text;
  const isDrink =
    (serving !== undefined && servingVolume(serving) !== null) ||
    packageVolume(food) !== null ||
    (food.name?.item === "drink" && !(serving && servingWeighs(serving)));
  return { ...food, item: isDrink ? "drink" : "food" };
};

/** A photo's number in doubt, or none, with what was read of it before as more to pick from; a sure one stands alone. */
const withRead = (photo?: NutritionValue, live?: NutritionValue): NutritionValue | undefined => {
  const had = live ? [live.amount, ...(live.rivals ?? [])].filter((one) => one !== null) : [];
  if (!had.length || (photo && !photo.doubt && photo.amount !== null)) return photo;
  const rivals = [...new Set([...(photo?.rivals ?? []), ...had])].filter((one) => one !== photo?.amount);
  return {
    ...(photo ?? { amount: null, ...(live!.row && { row: live!.row }) }),
    doubt: true,
    ...(rivals.length > 0 && { rivals }),
  };
};
/** The panel of a photo, what it left in doubt with the earlier reading's as more to pick from. */
function withEarlier(photo: ScannedNutrition, live: ScannedNutrition): ScannedNutrition {
  if (photo.unread || live.unread || !live.panel) return photo;
  const calories = withRead(photo.calories, live.calories);
  // One the photo has no row for was read before: it is asked too, unless the photo says there is next to none.
  const names = new Set([...Object.keys(photo.nutrients), ...Object.keys(live.nutrients)] as Nutrient[]);
  const nutrients = Object.fromEntries(
    [...names].flatMap((name) => {
      const own = photo.nutrients[name];
      if (!own && photo.insignificant?.includes(name)) return [];
      const before = live.nutrients[name];
      const one = withRead(own, before) ?? (before && { ...before, doubt: true });
      return one ? [[name, one]] : [];
    }),
  );
  const { serving } = photo;
  return {
    ...photo,
    ...(calories && { calories }),
    nutrients,
    // With none in the photo the earlier one is asked, never taken as it is.
    serving:
      serving?.doubt && live.serving
        ? {
            ...serving,
            rivals: [...(serving.rivals ?? []), live.serving.text, ...(live.serving.rivals ?? [])],
          }
        : (serving ?? (live.serving && { ...live.serving, doubt: true })),
  };
}

/**
 * What was read of a package with one photo more. The panel's numbers are its photo's: another reading's are never
 * taken beside them, only offered where the photo's is in doubt.
 */
export function joinFood(live: ScannedNutrition, photo: ScannedNutrition): ScannedNutrition {
  const [own, other] = photo.panel ? [live, photo] : [photo, live];
  const name = own.name?.text ? own.name : other.name?.text ? other.name : (own.name ?? other.name);
  const net = own.net ?? other.net;
  const sizes = own.sizes ?? other.sizes;
  return withItem({
    ...(photo.panel ? withEarlier(photo, live) : live),
    name,
    ...(net ? { net } : sizes && { sizes }),
  });
}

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

/** `calls`: the foods a front may name. With none, its own words alone are offered. */
export function nutritionTarget(calls: FoodNamer = () => []): ScanTarget<NutritionField, ScannedNutrition> {
  const nameOf = (rows: readonly string[], lines: readonly FrontLine[]): ScannedNutrition["name"] => {
    const [named] = calls(lines);
    const more = named && !rows.join(" ").includes(named.line) ? [named.line] : [];
    const all = [...rows, ...more];
    const guesses = printedNames(rows, lines, calls.mend);
    return all.length
      ? {
          text: named?.name ?? "",
          rows: all,
          ...(guesses.length > 0 && { guesses }),
          ...(named && { item: named.item }),
        }
      : null;
  };
  return {
    rows: "one",
    fields: FIELDS,
    read(text): Reading<NutritionField> {
      if (!isNutritionPanel(text.lines)) {
        // Of a live view the turn counts the front's words itself.
        const name = text.seen ? calls(frontLines(text.lines))[0]?.name : undefined;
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
      calls,
      whole: nutritionSigns,
      owes: (food) => !food.net && wantsVolume({ ...food, serving: food.serving ?? undefined }),
      look({ lines }, reading) {
        const panel = isNutritionPanel(lines);
        return {
          reading,
          big: panel ? NO_NAME : bigLines(lines),
          food: foodLook(lines, panel),
          ...(isNutritionFacts(lines) && { panel: "nutrition" as const }),
          ...(panel && { facts: { kind: "nutrition" as const, printed: 0 } }),
        };
      },
    },
    toDraft(_, text, turned) {
      const panel = !!text && isNutritionPanel(text.lines);
      const seen = turned?.food;
      if (seen) {
        const { serving, ...read } = seen.read ?? { nutrients: {} };
        return withItem({
          ...read,
          serving: serving ?? null,
          name: turned.frontUnread ? null : nameOf(turned.from.name ?? [], seen.lines),
          ...(seen.net ? { net: seen.net } : seen.sizes && { sizes: seen.sizes }),
          panel: seen.read !== null,
        });
      }
      const { serving, ...read }: NutritionRead = panel ? nutritionIn(text.lines) : { nutrients: {} };
      const net = text && !panel ? netContentsIn(text.lines) : null;
      return withItem({
        ...read,
        serving: serving ?? null,
        name: text && !panel ? nameOf(frontRows(text.lines), frontLines(text.lines)) : null,
        ...(net && { net }),
        panel,
      });
    },
    join: joinFood,
  };
}
