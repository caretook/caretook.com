import type { MedicationIngredients } from "../../db/schema/medications/medicationIngredients";
import type { Reading } from "./target";

import { firstIngredients } from "../medications/firstIngredients";
import {
  AMOUNT_IN,
  type CountedPart,
  hasNew,
  isMisread,
  joinedParts,
  type LineRead,
  lineReads,
  longer,
  NAMED_IN,
  panelIngredients,
  supplementMeant,
} from "./factsPanel";
import {
  type BigLines,
  type FrontLists,
  frontName,
  type FrontSeen,
  NO_FRONT,
  SEEN_IN,
  seenFront,
} from "./frontName";
import type { FoodNamer } from "./foodNamed";
import { FEW_WORDS } from "./enough";
import { lettersApart } from "./gatherLines";
import { foodAfter, type FoodLook, foodSaid, type FoodSaid, type FoodSeen, NO_FOOD } from "./nutritionSeen";
import { scanTokens } from "./scanText";

// One turn of a bottle in the hand: what each look at it says is counted, and the scan decides once, when the
// turn has given what matters or at its limit. Pure: it is told the moment and the look, and holds no clock.

/** What a target says of its turn: which fields end it, and which are only filled. */
export type TurnSpec<Key extends string = string> = {
  /** The record is worth nothing without them: each is sure or asked. */
  vital: readonly Key[];
  /** Links to other records: a guess is enough, and always asked. Tried for unless a facts panel is seen (`panel`). */
  links: readonly Key[];
  /** Filled when seen, never waited for or asked. */
  filled: readonly Key[];
  /** Those of `filled` that may ever stand with no "?": the rest always carry one. */
  safe: readonly Key[];
  /** The fields a product with a facts panel never prints (a prescription's number): the scan looks for none of them. */
  signs: readonly Key[];
  /** The lists a box's front is read by. With none, no name is looked for there. */
  lists?: FrontLists;
  /** A food is called by what its front's words name, never by the largest of them. */
  calls?: FoodNamer;
};

/** One row of a facts panel: an ingredient and how much of it. */
export type TurnPart = {
  name: string;
  amount: string;
  kind: "drug" | "supplement";
  /** Its amount's unit was misread: the row is there, and says no amount. */
  untold?: true;
  /** Its printed row, as the words were read. */
  row?: string;
  /** No list has it: the name is its printed words. */
  unlisted?: true;
};

/** Whose facts panel it is: a medicine's, a supplement's, or a food's, whose rows are no ingredients (`parts`). */
export type PanelKind = TurnPart["kind"] | "nutrition";

/** One changed view, read by itself. */
export type TurnLook<Key extends string = string> = {
  reading: Reading<Key>;
  /** The printed row(s) each value was read from. */
  from?: Partial<Record<Key, readonly string[]>>;
  /** It shows a facts panel's heading: no prescription, so nobody prescribed or filled it. */
  panel?: PanelKind;
  /** The facts panel in it, heading or none, and how many of its rows say how much, read or not (`factsIn`). */
  facts?: { kind: PanelKind; printed: number };
  /** The ingredients that panel shows. */
  parts?: readonly TurnPart[];
  /** What that panel's amounts are for, as printed. */
  serving?: string;
  /** The biggest words in it: a box's name (`frontName`). */
  big?: BigLines;
  /** What it shows of a food's package. */
  food?: FoodLook;
};

/** One value of a field: in how many looks it was read, and in how many with no doubt. */
export type TurnValue = {
  words: readonly string[];
  spelled: Readonly<Record<string, number>>;
  looks: number;
  clean: number;
  /** From a look that read it with no doubt, where one did. */
  from?: readonly string[];
  fromClean?: true;
  /** By the first vital field: the values of it read in the same looks. */
  beside: readonly string[];
};

export type TurnState<Key extends string = string> = {
  phase: "turning" | "decided";
  /** Why it decided: what matters is read and held still, or its time was up. */
  why?: "held" | "limit";
  counts: Partial<Record<Key, readonly TurnValue[]>>;
  /** The first value of each vital field to be sure: another that overtakes it may be another record's. */
  first: Partial<Record<Key, string>>;
  /** When the first words were in view, whatever they said: the limit counts from there. */
  begun: number | null;
  /** How many looks there were, and since when, and since which of them, the values that end it are the same. */
  looks: number;
  same: { said: string; at: number; looks: number } | null;
  panel: PanelKind | null;
  /** The facts panel as it was seen, over every turn: in how many looks, how long, and the most rows one showed. */
  facts: FactsSeen | null;
  /** By name: a facts panel's ingredients, over every turn. They say the name and strength in place of the rest. */
  parts: Readonly<Record<string, CountedPart>>;
  /** By what the amounts are said to be for: how many looks read it, over every turn. */
  servings: Readonly<Record<string, number>>;
  /** The biggest words of every view, over every turn: they name a product once a facts panel is seen. */
  front: FrontSeen;
  /** Those of the views before a panel was seen, looked up in no list: most are a bottle's, which has no such name. */
  views: readonly BigLines[];
  /** The panel's rows have stood still, each as sure as it will be: only the front may still be wanted. */
  panelStands: boolean;
  /** How long words that are no part of a panel have been in view since one was, pauses left out; null for none. */
  frontSeen: { ms: number; since: number | null } | null;
  /** What every view showed of a food's package, over every turn. */
  food: FoodSeen;
  /**
   * After "Keep scanning" (`turnAgain`): what the turns before it read. The new turn runs its own time, and what is
   * said is of all their looks. `stood`: the vital values that were sure as the person went on, which stay sure.
   */
  past?: {
    counts: TurnState<Key>["counts"];
    first: TurnState<Key>["first"];
    stood: Partial<Record<Key, string>>;
  };
};

/** `since`: when its view was last counted; null while it is out of view. */
export type FactsSeen = {
  kind: PanelKind;
  looks: number;
  ms: number;
  printed: number;
  since: number | null;
};

export const NOT_TURNED: TurnState<never> = {
  phase: "turning",
  counts: {},
  first: {},
  begun: null,
  looks: 0,
  same: null,
  panel: null,
  facts: null,
  parts: {},
  servings: {},
  front: NO_FRONT,
  views: [],
  panelStands: false,
  frontSeen: null,
  food: NO_FOOD,
};

/** Looks that make a value sure where they read it with no doubt, and looks that do whatever they doubted. */
export const TURN_LOOKS = 2;
export const TURN_SAME_LOOKS = 3;
/** The values that end a turn stay the same this long, over at least so many new looks. */
export const TURN_HOLD_MS = 1000;
export const TURN_HOLD_LOOKS = 2;
/** The longest a turn goes on (the user, 2026-12-28, of 5, 6 and 7 seconds tried on real bottles). */
export const TURN_LIMIT_MS = 6000;
/**
 * The longest one goes on for a product with a facts panel (the user, 2026-12-29, to be tried on real boxes): it has
 * more to read, and is turned from its panel to the name on its front.
 */
export const BOX_LIMIT_MS = 9000;
/** How long a panel stands still where one look only named an ingredient of it, or none an amount: it may come yet. */
export const PANEL_HOLD_MS = 3000;
/** A panel in view this long, over so many looks, was given its chance to be read by the moving camera (B-5613). */
export const FACTS_MS = 3000;
export const FACTS_LOOKS = 2;
/** The most other values offered beside the leading one. */
const RUNNERS = 3;

const idOf = (words: readonly string[]) => words.join(" ");
/** Whether one holds all the other's words: a name read in part is no other name. */
const partOf = (a: string, b: string) => {
  const [x, y] = [a.split(" "), b.split(" ")];
  const [few, many] = x.length <= y.length ? [x, y] : [y, x];
  return few.every((word) => many.includes(word));
};
const near = (a: readonly string[], b: readonly string[]) => {
  const [x, y] = [a.join(""), b.join("")];
  const slips = Math.min(x.length, y.length) >= 8 ? 2 : 1;
  return Math.min(x.length, y.length) >= 4 && lettersApart(x, y, slips) <= slips;
};

/** Whether `long` says all of `short` and more: a name read in full beside one cut short. */
const holds = (long: TurnValue, short: TurnValue) =>
  long.words.length > short.words.length && partOf(idOf(short.words), idOf(long.words));

/**
 * A field's values, the leading one first: one that stood sure as the person went on scanning, then
 * the one most looks gave, the first come of two alike. A name (the first vital field) read longer, even once, leads
 * the shorter one it holds, however often that was read: the short is the long one cut (the user, 2026-12-28).
 */
const ranked = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>, key: Key): TurnValue[] => {
  const stood = state.past?.stood[key];
  const leads = (value: TurnValue) => Number(stood !== undefined && idOf(value.words) === stood);
  const values = [...(state.counts[key] ?? [])].sort(
    (a, b) => leads(b) - leads(a) || b.looks - a.looks || b.clean - a.clean,
  );
  let [leader] = values;
  if (key !== spec.vital[0] || !leader) return values;
  // Of two that say more, the one more looks gave, and on to one that says more again.
  for (let longer: TurnValue | undefined = leader; longer;) {
    leader = longer;
    const short: TurnValue = longer;
    longer = values.find((one) => holds(one, short));
  }
  return [leader, ...values.filter((one) => one !== leader)];
};

/** One value as two turns read it. */
const both = (was: TurnValue, now: TurnValue): TurnValue => {
  const spelled = { ...was.spelled };
  for (const [said, times] of Object.entries(now.spelled)) spelled[said] = (spelled[said] ?? 0) + times;
  const clearer = now.from && (!was.from || (now.fromClean && !was.fromClean)) ? now : was;
  return {
    words: was.words,
    spelled,
    looks: was.looks + now.looks,
    clean: was.clean + now.clean,
    beside: [...new Set([...was.beside, ...now.beside])],
    ...(clearer.from && { from: clearer.from }),
    ...(clearer.fromClean && { fromClean: true as const }),
  };
};

/** A facts panel says itself what is in the box: its words are the one name and strength, over all else read. */
const withParts = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>): TurnState<Key> => {
  const joined = joinedParts(state.parts);
  const [name, strength] = spec.vital;
  if (!name || !strength) return state;
  if (!joined) {
    const names = state.panel === "supplement" ? state.counts[name] : undefined;
    // A nutrient misread as a medicine's name says neither.
    return names
      ? {
          ...state,
          counts: { ...state.counts, [name]: names.filter((one) => !supplementMeant(spelling(one))) },
        }
      : state;
  }
  const beside = [idOf(scanTokens(joined.name))];
  const said = (value: string | null, doubt: boolean): TurnValue[] => {
    // One look makes nothing sure.
    const looks = doubt ? 1 : joined.looks;
    return value === null
      ? []
      : [{ words: scanTokens(value), spelled: { [value]: looks }, looks, clean: looks, beside }];
  };
  return {
    ...state,
    counts: {
      ...state.counts,
      [name]: said(joined.name, joined.doubt.name),
      // Its rows read with no amount, the panel gives none: one printed elsewhere stands (the user, 2026-12-29).
      ...(joined.told && { [strength]: said(joined.strength, joined.doubt.strength) }),
    },
    first: { ...state.first, [name]: undefined, ...(joined.told && { [strength]: undefined }) },
  };
};

/** The state with every turn's looks in its counts. */
const whole = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>): TurnState<Key> =>
  withParts(spec, everyTurn(spec, state));

const everyTurn = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>): TurnState<Key> => {
  const { past } = state;
  if (!past) return state;
  const counts = { ...past.counts };
  for (const key of [...spec.vital, ...spec.links, ...spec.filled])
    for (const now of state.counts[key] ?? []) {
      const had = counts[key] ?? [];
      const same =
        had.find((one) => idOf(one.words) === idOf(now.words)) ??
        (spec.links.includes(key) ? had.find((one) => near(one.words, now.words)) : undefined);
      counts[key] = same ? had.map((one) => (one === same ? both(one, now) : one)) : [...had, now];
    }
  return { ...state, counts, first: { ...state.first, ...past.first } };
};

/** What names a product with a facts panel; no lines for any other. */
const boxName = ({ panel, front, parts }: Pick<TurnState, "panel" | "front" | "parts">) =>
  panel ? frontName(front, Object.keys(parts).filter(Boolean)) : { lines: [], doubt: false };

const spelling = ({ spelled }: TurnValue) => Object.entries(spelled).sort(([, a], [, b]) => b - a)[0]![0];

/**
 * Whether the counts alone make the leading value sure. `vital`: `TURN_SAME_LOOKS` are enough. `name`: its shorter
 * forms are no rivals and count with it; never a strength's, for "10 mg" is a part of "10 mg/5 mL".
 */
const wins = (values: readonly TurnValue[], vital: boolean, name: boolean) => {
  const [leader, ...others] = values;
  if (!leader) return false;
  const isForm = (one: TurnValue) => name && holds(leader, one);
  const same = [leader, ...others.filter(isForm)];
  const looks = same.reduce((sum, one) => sum + one.looks, 0);
  const clean = same.reduce((sum, one) => sum + one.clean, 0);
  return (
    (clean >= TURN_LOOKS || (vital && looks >= TURN_SAME_LOOKS)) &&
    others.every((rival) => isForm(rival) || rival.looks * 2 <= looks)
  );
};

/** Whether two values are of one thing: the same but for a letter or two, or one a part of the other. */
const alike = (a: TurnValue, b: TurnValue) => partOf(idOf(a.words), idOf(b.words)) || near(a.words, b.words);

/** Whether another record's first vital value (a second bottle's name) was read as well as a value can be. */
const mixed = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>) => {
  const [leader, ...rivals] = spec.vital[0] ? ranked(spec, state, spec.vital[0]) : [];
  return !!leader && rivals.some((rival) => rival.clean >= TURN_LOOKS && !alike(rival, leader));
};

/**
 * Whether the name that leads came after another one: a bottle was shown for a look, then a second for many. What
 * is counted since is as likely the second one's, so none of it is sure.
 */
const overtook = <Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>) => {
  const [name] = spec.vital;
  const leader = name && ranked(spec, state, name)[0];
  if (!leader) return false;
  const values = state.counts[name]!;
  return values.slice(0, values.indexOf(leader)).some((one) => !alike(one, leader));
};

/** `state`: with every turn's looks (`whole`). */
function isSure<Key extends string>(spec: TurnSpec<Key>, state: TurnState<Key>, key: Key): boolean {
  if (spec.links.includes(key)) return false;
  if (spec.filled.includes(key) && (!spec.safe.includes(key) || mixed(spec, state))) return false;
  const [name] = spec.vital;
  const values = ranked(spec, state, key);
  const [leader] = values;
  if (!leader) return false;
  const id = idOf(leader.words);
  if (state.past?.stood[key] === id) return true;
  // A supplement's name from elsewhere on its bottle was wrong on real ones: only its panel's is sure.
  if (key === name && state.panel === "supplement" && !joinedParts(state.parts)) return false;
  if (!wins(values, spec.vital.includes(key), key === name)) return false;
  // The name sure first may be this one cut short.
  const first = state.first[key];
  if (first !== undefined && first !== id && !(key === name && partOf(first, id))) return false;
  if (overtook(spec, state)) return false;
  // Never read in one look with the name that leads: it may be another bottle's.
  const named = name && name !== key ? ranked(spec, state, name)[0] : undefined;
  return !named || leader.beside.some((one) => partOf(one, idOf(named.words)));
}

/** The counts with one look more. */
function counted<Key extends string>(
  spec: TurnSpec<Key>,
  state: TurnState<Key>,
  { reading, from }: TurnLook<Key>,
): TurnState<Key>["counts"] {
  const counts = { ...state.counts };
  const said = spec.vital[0] && reading.values[spec.vital[0]];
  const name = said ? idOf(scanTokens(said)) : null;
  for (const key of [...spec.vital, ...spec.links, ...spec.filled]) {
    const value = reading.values[key];
    const words = scanTokens(value ?? "");
    if (value === undefined || !words.length) continue;
    const had = counts[key] ?? [];
    const same =
      had.find((one) => idOf(one.words) === idOf(words)) ??
      (spec.links.includes(key) ? had.find((one) => near(one.words, words)) : undefined);
    const was: TurnValue = same ?? { words, spelled: {}, looks: 0, clean: 0, beside: [] };
    const clean = !reading.doubt?.includes(key);
    const rows = from?.[key];
    const next: TurnValue = {
      ...was,
      spelled: { ...was.spelled, [value]: (was.spelled[value] ?? 0) + 1 },
      looks: was.looks + 1,
      clean: was.clean + (clean ? 1 : 0),
      ...(rows?.length &&
        (!was.from || (clean && !was.fromClean)) && {
          from: rows,
          ...(clean && { fromClean: true as const }),
        }),
      beside: name && !was.beside.includes(name) ? [...was.beside, name] : was.beside,
    };
    counts[key] = same ? had.map((one) => (one === same ? next : one)) : [...had, next];
  }
  return counts;
}

/** The ingredients with one look more. */
const countedParts = (was: TurnState["parts"], seen: readonly TurnPart[]): TurnState["parts"] => {
  const parts = { ...was };
  for (const { name, amount, kind, untold, row, unlisted } of seen) {
    const had: Omit<CountedPart, "kind"> = parts[name] ?? { looks: 0, amounts: {} };
    const beside = seen.flatMap((other) => (longer(other.name, name) ? [other.name] : []));
    const apart = seen.flatMap((other) =>
      other.name && name && other.name !== name && (unlisted || other.unlisted) && isMisread(other.name, name)
        ? [other.name]
        : [],
    );
    parts[name] = {
      ...had,
      kind,
      ...(unlisted && { unlisted }),
      ...((had.beside || beside.length > 0) && { beside: [...new Set([...(had.beside ?? []), ...beside])] }),
      ...((had.apart || apart.length > 0) && { apart: [...new Set([...(had.apart ?? []), ...apart])] }),
      looks: had.looks + 1,
      ...(row && { rows: { ...had.rows, [amount]: row } }),
      ...(untold
        ? { untold: (had.untold ?? 0) + 1 }
        : { amounts: { ...had.amounts, [amount]: (had.amounts[amount] ?? 0) + 1 } }),
    };
  }
  return parts;
};

/** The moments come several times a second: a longer gap is the reading stopped, and no more of it is time in view. */
const MOMENT_MOST_MS = 1000;
const withMoment = (was: { ms: number; since: number | null } | null, at: number) =>
  (was?.ms ?? 0) + (was && was.since !== null ? Math.min(MOMENT_MOST_MS, Math.max(0, at - was.since)) : 0);

/** The panel's time in view with one moment more. */
const factsAfter = (was: FactsSeen | null, at: number, look: TurnLook | undefined, blank: boolean) => {
  const ms = withMoment(was, at);
  if (!look) return was && { ...was, ms, since: blank || was.since === null ? null : at };
  const { facts } = look;
  if (!facts) return was && { ...was, ms, since: null };
  return {
    kind: was?.kind ?? facts.kind,
    looks: (was?.looks ?? 0) + 1,
    ms,
    printed: Math.max(was?.printed ?? 0, facts.printed),
    since: at,
  };
};

/**
 * A front's time in view with one moment more: a panel's view ends it, and one with no words of its own, or `few` in
 * all (blurred or moving), only stops its clock, so a box turned slowly uses none of it up.
 */
const frontAfter = (
  was: TurnState["frontSeen"],
  at: number,
  look: TurnLook | undefined,
  few: boolean,
): TurnState["frontSeen"] => {
  if (look?.facts || look?.panel || look?.big?.beside) return null;
  const ms = withMoment(was, at);
  if (look?.big?.lines.length && !few) return { ms, since: at };
  return was && { ms, since: look || few || was.since === null ? null : at };
};

/** Whether a panel stood in view long enough for the moving camera to have read it. */
const hadItsChance = (facts: FactsSeen | null) =>
  !!facts && facts.ms >= FACTS_MS && (facts.kind === "nutrition" || facts.looks >= FACTS_LOOKS);

/**
 * The turn after one moment: `look` when the view changed, else the moment alone (a bottle held still is one look,
 * however long). `words`: how many are in view, 0 too while nothing says it is a label; `inView`: how many are,
 * whatever it is; enough, where it isn't told.
 *
 * It ends once the vital fields and the links all have a value, none of them has changed for `TURN_HOLD_MS` over
 * `TURN_HOLD_LOOKS` new looks, and each vital one is sure; else at `TURN_LIMIT_MS`, with what is there. Decided, it
 * changes no more.
 *
 * A product with a facts panel ends once the panel's rows have stood still so and its name is read, in either order
 * (the user, 2026-12-29: the person turns the box); else at `BOX_LIMIT_MS`.
 */
export function turnStep<Key extends string>(
  spec: TurnSpec<Key>,
  was: TurnState<Key>,
  {
    at,
    words,
    look,
    inView = FEW_WORDS,
  }: { at: number; words: number; look?: TurnLook<Key>; inView?: number },
): TurnState<Key> {
  if (was.phase === "decided") return was;
  const facts = factsAfter(was.facts, at, look, !inView);
  // Its heading may never be read: its table says as much, in view for long, or once a bottle's time is up.
  const late = was.begun !== null && at - was.begun >= TURN_LIMIT_MS;
  const byTable = facts && (hadItsChance(facts) || late) ? facts.kind : null;
  const state: TurnState<Key> = {
    ...was,
    facts,
    panel: was.panel ?? look?.panel ?? byTable,
    ...(look?.parts && { parts: countedParts(was.parts, look.parts) }),
    ...(look?.serving && {
      servings: { ...was.servings, [look.serving]: (was.servings[look.serving] ?? 0) + 1 },
    }),
    ...(look?.big && { views: [...was.views, look.big] }),
    frontSeen: frontAfter(was.frontSeen, at, look, inView < FEW_WORDS),
    ...(look?.food && { food: foodAfter(was.food, look.food, at) }),
    ...(look && { counts: counted(spec, was, look), looks: was.looks + 1 }),
  };
  const { lists } = spec;
  const { panel } = state;
  if (panel && lists && state.views.length) {
    // A food's words are on no list.
    const of = panel === "nutrition" ? undefined : panel;
    const own = { ...lists, near: (word: string) => lists.near(word, of) };
    state.front = state.views.reduce((front, view) => seenFront(front, view, own), state.front);
    state.views = [];
  }
  const sums = { ...whole(spec, state) };
  const joined = joinedParts(state.parts);
  // A joined name grows with each ingredient: none of its forms is the first.
  for (const key of joined ? [] : spec.vital)
    if (sums.first[key] === undefined && isSure(spec, sums, key)) {
      const first = { [key]: idOf(ranked(spec, sums, key)[0]!.words) } as Partial<Record<Key, string>>;
      state.first = { ...state.first, ...first };
      sums.first = { ...sums.first, ...first };
    }
  if (words) state.begun ??= at;

  // A target that tells no big words has no name on a front to wait for.
  const box = state.panel !== null && state.front !== NO_FRONT;
  // Nobody can say a supplement's strength: its rows are what is waited for, each with its amount or none.
  const rows = box && joined !== null && Object.values(state.parts).some(({ kind }) => kind === "supplement");
  const vital = rows ? [] : spec.vital;
  const ends = [...vital, ...(state.panel ? [] : spec.links)].map((key) => ranked(spec, sums, key)[0]);
  // An ingredient seen for the first time is something new too, before a second look counts it.
  const said = ends.every((value) => value)
    ? [
        ...ends.map((value) => idOf(value!.words)),
        ...Object.keys(state.parts).filter((name) => !state.parts[name]!.unlisted),
        ...(rows ? [JSON.stringify(panelIngredients(state.parts, state.servings, ""))] : []),
      ].join("\n")
    : null;
  if (said === null) state.same = null;
  else if (state.same?.said !== said) state.same = { said, at, looks: state.looks };
  const stands =
    !!state.same &&
    // A panel just come into view says it better in a look more.
    (joined || !Object.keys(state.parts).length) &&
    at - state.same.at >=
      (box && (hasNew(state.parts) || joined?.told === false) ? PANEL_HOLD_MS : TURN_HOLD_MS) &&
    state.looks - state.same.looks >= TURN_HOLD_LOOKS &&
    vital.every((key) => isSure(spec, sums, key)) &&
    // A strength printed elsewhere on a box ends nothing: its panel's rows do.
    (!box || joined !== null);
  state.panelStands = box && stands;
  const held = stands && (!box || boxName(state).lines.length > 0);
  if (held) return { ...state, phase: "decided", why: "held" };
  const limit = state.panel ? BOX_LIMIT_MS : TURN_LIMIT_MS;
  const over = state.begun !== null && at - state.begun >= limit;
  return over ? { ...state, phase: "decided", why: "limit" } : state;
}

/**
 * Another turn after one that is over ("Keep scanning"): it takes its own time, and nothing read is taken away. It
 * fills what is empty and adds its looks to what was unsure. A name or strength that was sure stays so, but for a
 * name read longer since.
 */
export function turnAgain<Key extends string>(spec: TurnSpec<Key>, was: TurnState<Key>): TurnState<Key> {
  const sums = whole(spec, was);
  const stood: Partial<Record<Key, string>> = {};
  for (const key of spec.vital)
    if (isSure(spec, sums, key)) stood[key] = idOf(ranked(spec, sums, key)[0]!.words);
  return {
    ...NOT_TURNED,
    panel: was.panel,
    facts: was.facts && { ...was.facts, since: null },
    parts: was.parts,
    servings: was.servings,
    front: was.front,
    views: was.views,
    frontSeen: was.frontSeen,
    food: was.food,
    past: { counts: sums.counts, first: sums.first, stood },
  };
}

/** What a turn says so far. */
export type TurnReading<Key extends string = string> = {
  /** The leading values, each that isn't sure in doubt. */
  reading: Reading<Key>;
  /** By field: the other values seen, most seen first. */
  others: Partial<Record<Key, readonly string[]>>;
  /** By field: the printed row(s) its value was read from. */
  from: Partial<Record<Key, readonly string[]>>;
  /** By vital field, by other value: the printed row(s) that one was read from, where a look gave them. */
  othersFrom: Partial<Record<Key, Readonly<Record<string, readonly string[]>>>>;
  /** What a facts panel says is in it, a line for each. */
  ingredients?: MedicationIngredients;
  /** By the name of each of those lines: how its amount was read. */
  lineReads?: Readonly<Record<string, LineRead>>;
  /** The kind of panel they stand in, by its rows: its heading may be out of view. */
  panel?: TurnPart["kind"];
  /** Its name is only those, too many to be one: shown as the scan reads on, never handed over. */
  nameless?: true;
  /**
   * The panel is too much for a moving camera, and a photo is asked for: it has more lines than a card shows and not
   * every amount is sure, or the turn's time is up with an amount still to read, or it had its chance and is unread.
   */
  photo?: true;
  /** What was seen of a facts panel, in counts alone: none of it is a word read. */
  facts?: FactsCount;
  /** A facts panel was seen, and no name on the box's front yet: the name given, if any, is another word's. */
  frontUnread?: true;
  /**
   * All of a medicine's or a supplement's panel is read surely, or its time is up with no photo of it wanted, and its
   * front was never read: that is all there is to ask for.
   */
  asksFront?: true;
  /** How long words off the panel have been in view, up to the last moment counted. */
  frontMs?: number;
  /** What was seen of a food's package. */
  food?: FoodSaid;
};

/** `named`: the ingredients enough looks named; `told`: those of them whose amount is sure. `front`: its name is read. */
export type FactsCount = Omit<FactsSeen, "since"> & { named: number; told: number; front: boolean };

/** What of a turn goes on to its draft beside the values (`ScanTarget.toDraft`). */
export type TurnHandover<Key extends string = string> = Omit<TurnReading<Key>, "reading">;

export function turnReading<Key extends string>(
  spec: TurnSpec<Key>,
  turned: TurnState<Key>,
): TurnReading<Key> {
  const state = whole(spec, turned);
  const values: Partial<Record<Key, string>> = {};
  const others: TurnReading<Key>["others"] = {};
  const from: TurnReading<Key>["from"] = {};
  const othersFrom: TurnReading<Key>["othersFrom"] = {};
  const doubt: Key[] = [];
  for (const key of [...spec.vital, ...(state.panel ? [] : spec.links), ...spec.filled]) {
    const [leader, ...rivals] = ranked(spec, state, key);
    if (!leader) continue;
    values[key] = spelling(leader);
    if (leader.from) from[key] = leader.from;
    if (rivals.length) others[key] = rivals.slice(0, RUNNERS).map(spelling);
    const rows = rivals.slice(0, RUNNERS).flatMap((one) => (one.from ? [[spelling(one), one.from]] : []));
    if (rows.length && spec.vital.includes(key))
      othersFrom[key] = Object.fromEntries(rows) as Record<string, readonly string[]>;
    if (!isSure(spec, state, key)) doubt.push(key);
  }
  // A box is called what its front says, and its ingredients are its lines.
  const [name] = spec.vital;
  const front = boxName(state);
  const food = spec.calls && foodSaid(state.food);
  const [foodName] = food ? spec.calls!(food.lines) : [];
  const called = food ? (foodName?.name ?? "") : front.lines.join(" ");
  if (food && name) {
    if (foodName) values[name] = called;
    // The words as they are printed, whether or not they name a food.
    const rows = foodName && !front.lines.join(" ").includes(foodName.line) ? [foodName.line] : [];
    if (front.lines.length || rows.length) from[name] = [...front.lines, ...rows];
    if (foodName && !doubt.includes(name)) doubt.unshift(name);
  } else if (called && name) {
    const read = values[name];
    values[name] = called;
    from[name] = front.lines;
    if (read !== undefined && read !== called)
      others[name] = [read, ...(others[name] ?? [])].slice(0, RUNNERS);
    if (front.doubt !== doubt.includes(name))
      if (front.doubt) doubt.unshift(name);
      else doubt.splice(doubt.indexOf(name), 1);
  }
  const ingredients = panelIngredients(state.parts, state.servings, called || undefined);
  // Of one ingredient too, which has no line of its own.
  const panel = joinedParts(state.parts)?.kind;
  const lines = ingredients?.lines ?? [];
  // More ingredients than a card shows are no name: the person gives it one (the user, 2026-12-29).
  const many = firstIngredients(lines).length < lines.length;
  const nameless = name && !called && many;
  if (nameless && !doubt.includes(name)) doubt.unshift(name);
  const reads = ingredients ? lineReads(state.parts) : undefined;
  // A row no list knows calls for no photo of its own.
  const lacks = lines.some((line) => {
    const read = line.name ? reads?.[line.name] : undefined;
    return !!line.name && !read?.unlisted && (!line.strength || read?.doubt);
  });
  const named = joinedParts(state.parts) ? Object.values(lineReads(state.parts)) : [];
  const told = named.filter((one) => one.amounts.length && !one.doubt).length;
  const { facts } = state;
  // A card's worth of rows or more, and less than half of them read: what was read is the least of it.
  const mostlyUnread =
    !!facts &&
    firstIngredients(Array(facts.printed).fill(0)).length < facts.printed &&
    told * 2 < facts.printed;
  // One ingredient's strength may be printed elsewhere on the box, and is enough. With no row read, only a medicine's
  // that is sure is: a supplement's from elsewhere was wrong on real ones.
  const strength = spec.vital[1];
  const elsewhere =
    !!strength &&
    values[strength] !== undefined &&
    (named.length === 1 || (!named.length && facts?.kind === "drug" && !doubt.includes(strength)));
  const unread =
    state.panel !== null &&
    (hadItsChance(facts) || (!!facts && state.phase === "decided")) &&
    (mostlyUnread || (!told && !elsewhere));
  const photo = (unread && !food?.enough) || (lacks && (many || state.why === "limit"));
  const frontUnread = state.panel && spec.lists && !called && !(food && front.lines.length);
  // A row that only says how much there is of it keeps the panel in view till the time is up.
  const panelRead =
    (state.panelStands && told > 0 && !lacks && told >= (facts?.printed ?? 0)) || state.why === "limit";
  const asksFront =
    frontUnread &&
    state.panel !== "nutrition" &&
    panelRead &&
    !photo &&
    (told > 0 || elsewhere) &&
    named.length;
  const absent = state.panel ? spec.signs.filter((key) => values[key] === undefined) : [];
  return {
    reading: {
      values,
      unsure: [],
      ...(doubt.length && { doubt }),
      ...(absent.length && { absent }),
    },
    others,
    from,
    othersFrom,
    ...(ingredients && { ingredients }),
    ...(reads && { lineReads: reads }),
    ...(panel && { panel }),
    ...(nameless && { nameless: true as const }),
    ...(photo && { photo: true as const }),
    ...(facts && {
      facts: {
        kind: facts.kind,
        looks: facts.looks,
        ms: facts.ms,
        printed: facts.printed,
        named: named.length,
        told: food ? food.told : told,
        front: called !== "",
      },
    }),
    ...(frontUnread && { frontUnread: true as const }),
    ...(asksFront && { asksFront: true as const }),
    ...(state.frontSeen && { frontMs: state.frontSeen.ms }),
    ...(food && { food }),
  };
}

/** How many looks a photo's one stands for: as many as any part of a panel's reading wants. */
const STILL_LOOKS = Math.max(SEEN_IN, NAMED_IN, AMOUNT_IN);

/**
 * What one photo of a facts panel says, read as a turn that saw nothing else. No second look will come, so what the
 * one gives is filled in, and whoever asks must doubt it all. Null: no ingredient in it.
 */
export function stillReading<Key extends string>(
  spec: TurnSpec<Key>,
  look: TurnLook<Key>,
): TurnReading<Key> | null {
  if (!look.parts?.some(({ name }) => name)) return null;
  let state: TurnState<Key> = NOT_TURNED;
  for (let i = 0; i < STILL_LOOKS; i++) state = turnStep(spec, state, { at: 0, words: 1, look });
  const said = turnReading(spec, state);
  if (!said.lineReads) return said;
  // Its looks are this function's own stand-ins: nobody is told of them.
  const reads = Object.entries(said.lineReads).map(([name, read]) => [
    name,
    { ...read, amounts: read.amounts.map(({ amount }) => ({ amount })) },
  ]);
  return { ...said, lineReads: Object.fromEntries(reads) as typeof said.lineReads };
}
