import type { Nutrient } from "../../db/schema/timeline/nutrition";
import type { FrontLine } from "./foodNamed";
import type { ScanLine } from "./scanText";

import { bigLines } from "./frontName";
import {
  isNutritionFacts,
  type NetContents,
  netContentsIn,
  NUTRIENT_UNITS,
  nutritionIn,
  type NutritionRead,
  type NutritionValue,
} from "./nutritionFacts";

// What the moving camera has seen of a food's package, look by look: each number of its panel in how many looks, and
// the words of its front. A panel is read live only when all of it is sure: anything less is a photo's.

/** One view: of the panel, or of the front. */
export type FoodLook = {
  panel?: NutritionRead & { heading: boolean };
  front?: { lines: readonly FrontLine[]; net: NetContents | null };
};

/** One value as the looks read it. `clean`: in how many with no doubt. */
type Tally<Value> = Readonly<Record<string, { value: Value; looks: number; clean: number }>>;
type Amount = "calories" | Nutrient;
export type FoodSeen = {
  heading: boolean;
  columns: boolean;
  serving: Tally<{ text: string; row?: string }>;
  servings: Tally<number>;
  amounts: Readonly<Partial<Record<Amount, Tally<NutritionValue>>>>;
  /** Rows that were there and said no amount. */
  untold: Readonly<Partial<Record<Amount, NutritionValue>>>;
  /** What a look's doubtful or unread amount may be, whichever look: only ever to pick. */
  guesses: Readonly<Partial<Record<Amount, readonly number[]>>>;
  insignificant: Readonly<Partial<Record<Nutrient, number>>>;
  /** The front's lines, by their words. */
  lines: Readonly<Record<string, FrontLine & { looks: number }>>;
  nets: Tally<NetContents>;
  /** Since when a front with words is in view, once the panel isn't. */
  frontFrom: number | null;
  /** How long fronts were in view before that, in ms. */
  frontMs: number;
};
export const NO_FOOD: FoodSeen = {
  heading: false,
  columns: false,
  serving: {},
  servings: {},
  amounts: {},
  untold: {},
  guesses: {},
  insignificant: {},
  lines: {},
  nets: {},
  frontFrom: null,
  frontMs: 0,
};

/** In so many looks a value is sure, where none read another. */
const SURE_LOOKS = 2;
const NUTRIENTS = Object.keys(NUTRIENT_UNITS) as Nutrient[];
/** The words round a package that are no front: what is in it, and who made it. */
const NO_FRONT = /\bingredient|\bcontains?\b.*:|\bdistributed\b|\bdirections\b/i;
/** A front's line is a name from this share of its tallest; a longer one is a sentence. */
const OF_TALLEST = 0.25;
const WORDS_MOST = 6;

/** What one view says. A row the picture's edge cut says another number ("1,160" is "160"), so none is read off it. */
export function foodLook(lines: readonly ScanLine[], isPanel: boolean): FoodLook {
  const whole = lines.filter(({ edge }) => !edge);
  if (isPanel) return { panel: { ...nutritionIn(whole), heading: isNutritionFacts(lines) } };
  if (bigLines(lines).beside || lines.some(({ text }) => NO_FRONT.test(text))) return {};
  const front = frontLines(whole);
  return front.length ? { front: { lines: front, net: netContentsIn(whole) } } : {};
}

/** The lines of a front that may hold its name. */
export function frontLines(lines: readonly ScanLine[]): readonly FrontLine[] {
  const placed = lines.flatMap(({ text, box }) => (box ? [{ text, height: box.height, y: box.y }] : []));
  const least = OF_TALLEST * Math.max(0, ...placed.map(({ height }) => height));
  return placed.filter(
    ({ text, height }) =>
      height >= least && /\p{L}{3}/u.test(text) && text.trim().split(/\s+/).length <= WORDS_MOST,
  );
}

const squeezed = (text: string) => text.toLowerCase().replace(/\s+/g, "");
const more = <Value>(
  was: Tally<Value> | undefined,
  key: string,
  value: Value,
  clean = true,
): Tally<Value> => ({
  ...was,
  [key]: {
    value: was?.[key]?.value ?? value,
    looks: (was?.[key]?.looks ?? 0) + 1,
    clean: (was?.[key]?.clean ?? 0) + Number(clean),
  },
});

/** What was seen with one look more. A panel read whole is settled: no later look at a part of it undoes that. */
export function foodAfter(was: FoodSeen, { panel, front }: FoodLook, at: number): FoodSeen {
  if (front) {
    const lines = { ...was.lines };
    for (const line of front.lines) {
      const key = squeezed(line.text);
      lines[key] = { ...line, looks: (lines[key]?.looks ?? 0) + 1 };
    }
    const { net } = front;
    return {
      ...was,
      lines,
      frontFrom: was.frontFrom ?? at,
      ...(net && { nets: more(was.nets, String(net.volume), net) }),
    };
  }
  if (!panel) return was;
  const frontMs = was.frontMs + (was.frontFrom === null ? 0 : Math.max(0, at - was.frontFrom));
  if (isAllRead(was)) return { ...was, frontFrom: null, frontMs };
  const { serving, servingsPerContainer, calories, nutrients, insignificant = [] } = panel;
  const amounts = { ...was.amounts };
  const untold = { ...was.untold };
  const guesses = { ...was.guesses };
  for (const [key, said] of Object.entries({ calories, ...nutrients }) as [Amount, NutritionValue?][]) {
    if (!said) continue;
    if (said.rivals) guesses[key] = [...new Set([...(guesses[key] ?? []), ...said.rivals])];
    if (said.amount === null) untold[key] ??= said;
    else
      amounts[key] = more(amounts[key], String(said.amount), { ...said, amount: said.amount }, !said.doubt);
  }
  const less = { ...was.insignificant };
  for (const name of insignificant) less[name] = (less[name] ?? 0) + 1;
  return {
    ...was,
    heading: was.heading || panel.heading,
    columns: was.columns || panel.unread === "columns",
    amounts,
    untold,
    guesses,
    insignificant: less,
    frontFrom: null,
    frontMs,
    ...(serving && { serving: more(was.serving, squeezed(serving.text), serving) }),
    ...(servingsPerContainer && {
      servings: more(was.servings, String(servingsPerContainer), servingsPerContainer),
    }),
  };
}

/** The value most looks gave; `sure`: two or more read it with no doubt, and none read another or doubted it. */
const leading = <Value>(tally: Tally<Value> = {}): { value: Value; sure: boolean } | null => {
  const [first, ...others] = Object.values(tally).sort((a, b) => b.clean - a.clean || b.looks - a.looks);
  return first
    ? { value: first.value, sure: !others.length && first.clean === first.looks && first.looks >= SURE_LOOKS }
    : null;
};
/** The other values the looks gave, the one most read first. */
const rivalsOf = <Value>(tally: Tally<Value> = {}): Value[] =>
  Object.values(tally)
    .sort((a, b) => b.clean - a.clean || b.looks - a.looks)
    .slice(1)
    .map(({ value }) => value);
/** A serving cut short is the longer one. */
const servingOf = (tally: FoodSeen["serving"]) => {
  const all = Object.entries(tally).sort(([a], [b]) => b.length - a.length);
  const [longest] = all;
  if (!longest) return null;
  const looks = all.reduce((sum, [, one]) => sum + one.looks, 0);
  const sure = looks >= SURE_LOOKS && all.every(([text]) => longest[0].startsWith(text));
  // One cut short is no other serving.
  const rivals = all.filter(([text]) => !longest[0].startsWith(text)).map(([, one]) => one.value.text);
  return { value: longest[1].value, sure, rivals };
};

const isLess = ({ insignificant }: FoodSeen, name: Nutrient) => (insignificant[name] ?? 0) >= SURE_LOOKS;

/** Whether all the panel says of one serving is read, each number surely: no photo of it is wanted. */
export const isAllRead = (seen: FoodSeen): boolean =>
  seen.heading &&
  !seen.columns &&
  !!servingOf(seen.serving)?.sure &&
  !!leading(seen.amounts.calories)?.sure &&
  NUTRIENTS.every((name) => {
    const said = leading(seen.amounts[name]);
    return said ? said.sure : isLess(seen, name);
  });

/** What was seen of a food so far. */
export type FoodSaid = {
  /** The panel, as the looks read it: null where none showed one. What isn't sure is in doubt. */
  read: NutritionRead | null;
  /** All of it is read, each number surely. */
  enough: boolean;
  /** How much of the panel is read: a photo that shows less is a poor one. */
  told: number;
  /** The front's lines that looks agreed on. */
  lines: readonly FrontLine[];
  net?: NetContents;
  /** The front's volumes where the looks settled on none: only ever to pick. */
  sizes?: readonly number[];
  frontFrom?: number;
  frontMs: number;
};

export function foodSaid(seen: FoodSeen): FoodSaid {
  const serving = servingOf(seen.serving);
  const servings = leading(seen.servings);
  const told = (key: Amount): NutritionValue | undefined => {
    const said = leading(seen.amounts[key]);
    const guesses = seen.guesses[key] ?? [];
    if (!said) {
      const unread = seen.untold[key];
      return unread && { ...unread, ...(guesses.length > 0 && { rivals: guesses }) };
    }
    const { doubt: _, rivals: __, ...value } = said.value;
    if (said.sure) return value;
    const others = rivalsOf(seen.amounts[key]).flatMap(({ amount }) => amount ?? []);
    const rivals = [...new Set([...others, ...guesses])].filter((one) => one !== value.amount);
    return { ...value, doubt: true, ...(rivals.length > 0 && { rivals }) };
  };
  const calories = told("calories");
  const nutrients = Object.fromEntries(
    NUTRIENTS.flatMap((name) => {
      const value = told(name);
      return value ? [[name, value]] : [];
    }),
  );
  const insignificant = NUTRIENTS.filter((name) => isLess(seen, name));
  const hasPanel = seen.heading || seen.columns || !!calories || Object.keys(nutrients).length > 0;
  const nets = Object.values(seen.nets).sort((a, b) => b.looks - a.looks);
  const [net, rival] = nets;
  const isNet = !!net && net.looks >= SURE_LOOKS && net.looks > 2 * (rival?.looks ?? 0);
  return {
    read: !hasPanel
      ? null
      : {
          ...(serving && {
            serving: {
              ...serving.value,
              ...(!serving.sure && { doubt: true as const }),
              ...(serving.rivals.length > 0 && { rivals: serving.rivals }),
            },
          }),
          ...(servings?.sure && { servingsPerContainer: servings.value }),
          ...(insignificant.length > 0 && { insignificant }),
          ...(seen.columns
            ? { unread: "columns" as const, nutrients: {} }
            : { ...(calories && { calories }), nutrients }),
        },
    enough: isAllRead(seen),
    told: [serving, servings, ...Object.values(seen.amounts).map(leading)].filter((one) => one?.sure).length,
    lines: Object.values(seen.lines).filter(({ looks }) => looks >= SURE_LOOKS),
    ...(isNet ? { net: net.value } : net && { sizes: nets.map(({ value }) => value.volume) }),
    frontMs: seen.frontMs,
    ...(seen.frontFrom !== null && { frontFrom: seen.frontFrom }),
  };
}
