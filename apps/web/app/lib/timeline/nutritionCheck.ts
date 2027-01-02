import type { FoodName, ScannedNutrition, ScanRow } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";
import type { Nutrient, NutritionDetails, UnitChoices } from "@caretook/data/schema";
import type { StripAnswer, StripAsk } from "~/components/scan";
import type { ReviewRow, ReviewRules } from "../scan/reviewRows";
import type { NutritionTitle } from "./nutritionTitles.sync";

import { joinFood, nutritionAsHad, packageVolume, servingVolume, volumeGuesses } from "@caretook/data/domain";
import { ENGLISH, nutritionText, scan } from "@caretook/data/i18n";
import {
  energyText,
  NUTRIENT_MAX,
  NUTRIENTS,
  NUTRITION_LIMITS,
  TIMELINE_LIMITS,
} from "@caretook/data/schema";
import { guessesOf } from "../scan/guesses";
import { retakenRow } from "../scan/retaken";
import { suggestedTitles } from "./nutritionTitles.sync";
import { foldName } from "./timelineFilterQuery.sync";

// One scanned food or drink on its way through its quick check (`NutritionLabelCheck`): its reading as the shared
// review's one row, what is asked of it, and the entry it is saved as. Its numbers are one serving's throughout;
// only `nutritionAsHad` multiplies. Pure.

export const NUTRIENT_KEYS = Object.keys(NUTRIENTS) as Nutrient[];
/** `had`: how many servings. `volume`: one serving's. `at`: when, as the phone's own box writes it. */
export type FoodField = "name" | "had" | "serving" | "calories" | "volume" | "item" | "at" | Nutrient;
type Values = Partial<Record<FoodField, string>>;
type Row = Pick<ReviewRow<FoodField>, "values" | "unsure">;
type Scanned = ScannedNutrition;

const SERVING_MAX = NUTRITION_LIMITS.serving.max;
const SERVINGS_MAX = NUTRITION_LIMITS.servings.max;
/** A word this short ("of", "no") says nothing of which food it is. */
const WORD = 3;

export const isNutrient = (key: string): key is Nutrient => key in NUTRIENTS;

/** A number as it may be typed: "1/2", "1,5" and "1.5 g" too. Null: none. */
const numberIn = (typed: string): number | null => {
  const [, top, under] = /^(\d+)\s*\/\s*(\d+)$/.exec(typed.trim()) ?? [];
  if (top && Number(under)) return Number(top) / Number(under);
  // A comma before three digits parts thousands, as the panel prints them.
  const [number] = /^\d*[.,]?\d+/.exec(typed.trim().replace(/^(\d{1,3}),(?=\d{3}(\D|$))/, "$1")) ?? [];
  return number ? Number(number.replace(",", ".")) : null;
};
const within = (value: number | null, max: number): value is number => value !== null && value <= max;
const plain = (value: number, decimals: number) =>
  String(Math.round(value * 10 ** decimals) / 10 ** decimals);

/** A nutrient's amount as the check keeps and shows it: with its unit, which the panel always prints. */
const amountOf = (key: Nutrient, value: number) => `${plain(value, 2)} ${NUTRIENTS[key].unit}`;

/** A value as the check keeps it: within what an entry holds, and "" where it is none. */
export const acceptFood = (key: FoodField, typed: string): string => {
  if (key === "name") return typed.slice(0, TIMELINE_LIMITS.title);
  if (key === "serving") return typed.slice(0, SERVING_MAX);
  if (key === "item") return typed === "drink" ? "drink" : "food";
  if (key === "at") return Number.isNaN(Date.parse(typed)) ? "" : typed;
  if (key === "volume") {
    // A bare number is mL; one with a unit that gives no volume is none.
    const volume = servingVolume(typed) ?? (/\p{L}/u.test(typed) ? null : numberIn(typed));
    return volume && within(volume, NUTRITION_LIMITS.volume.max) ? `${plain(volume, 0)} mL` : "";
  }
  const value = numberIn(typed);
  if (key === "had") return value && within(value, SERVINGS_MAX) ? plain(value, 4) : "";
  if (key === "calories") return within(value, NUTRITION_LIMITS.energy.max) ? plain(value, 0) : "";
  return within(value, NUTRIENT_MAX[NUTRIENTS[key].unit]) ? amountOf(key, value) : "";
};

/** A local time as the phone's own box for one writes it: "2026-12-18T21:00". */
export const momentAt = (at: Date): string => {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}:${two(at.getMinutes())}`;
};

/** The values that stand: one still in doubt is nobody's word yet, and is saved by none. */
const standing = ({ values, unsure }: Row): Values =>
  Object.fromEntries(Object.entries(values).filter(([key]) => !unsure.includes(key as FoodField)));

/** What the check as it stands would save, of this many servings. */
const asHad = (row: Row, had: number) => {
  const values = standing(row);
  const amount = (key: FoodField) => (values[key] ? numberIn(values[key]) : null);
  const volume = amount("volume");
  return nutritionAsHad(
    {
      item: "food",
      serving: values.serving ? { text: values.serving } : null,
      ...(values.calories && { calories: { amount: amount("calories") } }),
      nutrients: Object.fromEntries(
        NUTRIENT_KEYS.flatMap((key) => (values[key] ? [[key, { amount: amount(key) }]] : [])),
      ),
    },
    had,
    { item: values.item === "drink" ? "drink" : "food", ...(volume && { volume }) },
  );
};

/** The entry the check as it stands is saved as; null while it can't be one. */
export function checkedFood(row: Row): { title?: string; at: string; details: NutritionDetails } | null {
  const { name, had, at } = standing(row);
  const { details } = had ? asHad(row, Number(had)) : {};
  return details
    ? { ...(name && { title: name }), at: new Date(at ?? Date.now()).toISOString(), details }
    : null;
}

/** The group's foods that share a whole word with a name, in the order given (the most logged first). */
export const nearTitles = (titles: readonly NutritionTitle[], name: string): string[] => {
  const wordsOf = (text: string) =>
    foldName(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= WORD);
  const own = new Set(wordsOf(name));
  return titles
    .map(({ title }) => title)
    .filter((title) => foldName(title) !== foldName(name) && wordsOf(title).some((word) => own.has(word)));
};

/** The scanned food as the review's one row. What nobody can read off a package, how much was had, is always asked. */
export function foodRow(scanned: Scanned, now: Date): ScanRow<FoodField> {
  const values: Values = { item: scanned.item, at: momentAt(now) };
  const unsure: FoodField[] = ["name"];
  if (scanned.name?.text) values.name = acceptFood("name", scanned.name.text);
  const size = packageVolume(scanned);
  if (size !== null) values.volume = acceptFood("volume", String(size));
  if (scanned.serving) values.serving = acceptFood("serving", scanned.serving.text);
  // Of a front alone, or a panel of two columns, no serving was there to read: only the calories are worth asking.
  if (scanned.serving ? scanned.serving.doubt : scanned.panel && !scanned.unread) unsure.push("serving");
  const { calories } = scanned;
  if (calories?.amount != null) values.calories = acceptFood("calories", String(calories.amount));
  if (!values.calories || calories?.doubt) unsure.push("calories");
  for (const key of NUTRIENT_KEYS) {
    const read = scanned.nutrients[key];
    if (!read) continue;
    if (read.amount !== null) values[key] = acceptFood(key, String(read.amount));
    if (!values[key]) delete values[key];
    if (read.doubt || !values[key]) unsure.push(key);
  }
  unsure.push("had");
  if (lacksVolume(values)) unsure.push("volume");
  return { reading: { values, unsure }, source: "" };
}

/** A drink's entry holds how much was drunk: a serving of "1 can" doesn't say, nor one misread as more than an entry holds. */
const lacksVolume = ({ item, serving, volume }: Values) => {
  const printed = serving ? servingVolume(serving) : null;
  return item === "drink" && !volume && !(printed && within(printed, NUTRITION_LIMITS.volume.max));
};

/** So many servings of a drink are more than an entry holds, or none of it: how many is asked again, as one serving's is known. */
const wrongDrunk = (values: Values): "over" | "none" | null => {
  const had = Number(values.had ?? 0);
  if (!had || lacksVolume(values) || asHad({ values, unsure: [] }, had).details) return null;
  return had > 1 ? "over" : "none";
};

/**
 * What an edit newly leaves to be asked: how much, once emptied (it is asked from the start) or too much of a drink, a
 * drink's volume, and a total no entry would hold.
 */
const leftBy = (values: Values, key: FoodField): FoodField[] => {
  const had = Number(values.had ?? 0);
  return [
    ...((!had && key === "had") || wrongDrunk(values) ? (["had"] as const) : []),
    ...(lacksVolume(values) ? (["volume"] as const) : []),
    ...(had ? asHad({ values, unsure: [] }, had).over : []),
  ];
};

export const foodRules: ReviewRules<FoodField> = {
  // The one thing no entry is saved without. Its name may stay empty.
  name: "had",
  isHere: () => false,
  same: () => "",
  // Only an answer settles what is asked: a look at the other values doesn't.
  holds: (key) => key !== "item" && key !== "at",
  edited: (values, key) => {
    const unsure = leftBy(values, key);
    const settles = [
      ...(!unsure.includes("volume") ? (["volume"] as const) : []),
      // Answered, it was only too much, and isn't now.
      ...(values.had && !unsure.includes("had") ? (["had"] as const) : []),
    ];
    return { values, unsure, settles };
  },
};
/** What an answer or an edit may bring, beyond what the check opened with. */
export const LATER: readonly FoodField[] = ["volume", "calories", ...NUTRIENT_KEYS];

/** The printed row of each value, as the panel's photo shows it; the name's are the front's. */
export const printedFood = (scanned: Scanned): { key: FoodField; printed: string }[] => {
  const serving = scanned.serving?.row;
  const rows: [FoodField, string | undefined][] = [
    ["name", scanned.name?.rows.join("\n")],
    ["serving", serving],
    ["had", serving],
    ["volume", packageVolume(scanned) === null ? serving : scanned.net?.row],
    ["calories", scanned.calories?.row],
    ...NUTRIENT_KEYS.map((key): [FoodField, string | undefined] => [key, scanned.nutrients[key]?.row]),
  ];
  return rows.flatMap(([key, printed]) => (printed ? [{ key, printed }] : []));
};

/** How many servings, in words. */
export const hadWord = (had: string, words: Words = ENGLISH): string => {
  const t = words.of(scan);
  return had === "0.5"
    ? t("food.half")
    : t("food.servings", { count: Number(had), number: Number(had).toLocaleString(words.locale) });
};

export type FoodAsk = StripAsk & { key: FoodField; needed?: true };
type Around = {
  titles: Record<"food" | "drink", readonly NutritionTitle[]>;
  /** The plain foods and drinks the name's box suggests after the group's own. */
  listed?: readonly FoodName[];
  units: UnitChoices;
  words?: Words;
};

/** A nutrient's name within a sentence. */
const inSentence = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);

/** What one value is asked by: in its card, or in its line of the table. */
export function foodAsk(scanned: Scanned, row: Row, key: FoodField, around: Around): FoodAsk {
  const { titles, listed = [], units, words = ENGLISH } = around;
  const t = words.of(scan);
  const printed = printedFood(scanned).find((one) => one.key === key)?.printed;
  const from = { from: t("check.from"), ...(printed && { printed }) };
  const maybe = { none: t("check.none") };
  if (key === "name") {
    const front = scanned.name && acceptFood("name", scanned.name.text);
    const rows = scanned.name?.rows.join("\n");
    const item = row.values.item === "drink" ? "drink" : "food";
    const known = [front ?? "", ...nearTitles(titles[item], rows ?? "")];
    const answers = guessesOf(known, scanned.name?.guesses).map((value) => ({ value }));
    return {
      key,
      ask: t("food.ask.name"),
      label: t("food.name"),
      answers,
      ...maybe,
      ...(rows ? { from: t("check.from"), printed: rows } : { says: t("food.noFront") }),
      ...(!answers.length && { typed: true as const }),
      maxLength: TIMELINE_LIMITS.title,
      suggests: (typed) => suggestedTitles(titles[item], listed, item, typed),
    };
  }
  if (key === "had") {
    /** What a tap on it would save. */
    const answer = (had: number, label?: string): StripAnswer => {
      const value = plain(had, 4);
      const energy = asHad(row, had).details?.energy;
      const under = [
        label && hadWord(value, words),
        energy != null && energyText(energy, units, words),
      ].filter(Boolean);
      return {
        value,
        label: label ?? hadWord(value, words),
        ...(under.length && { under: under.join(" · ") }),
      };
    };
    const whole = scanned.servingsPerContainer;
    const offered = whole && whole !== 1 && whole <= SERVINGS_MAX ? whole : null;
    return {
      key,
      ask: t("food.ask.had"),
      label: t("food.had"),
      needed: true,
      answers: [
        answer(1),
        ...(offered ? [answer(offered, t("food.whole"))] : []),
        answer(0.5),
        ...(offered === 2 ? [] : [answer(2)]),
      ],
      ...(wrongDrunk(row.values) === "over" ? { says: t("food.tooMuch") } : from),
      inputMode: "decimal",
    };
  }
  const guessed = (read: readonly (string | number | null | undefined)[]) =>
    guessesOf(read.map((one) => (one == null ? "" : acceptFood(key, String(one)))));
  if (key === "volume") {
    const answers = guessed(volumeGuesses(scanned)).map((value) => ({ value }));
    return {
      key,
      ask: t("food.ask.volume"),
      label: t("food.volume"),
      needed: true,
      answers,
      ...(!answers.length && { typed: true as const }),
      ...from,
      inputMode: "decimal",
    };
  }
  const { serving } = scanned;
  const read = key === "calories" ? scanned.calories : isNutrient(key) ? scanned.nutrients[key] : undefined;
  const all =
    key === "serving" ? [serving?.text, ...(serving?.rivals ?? [])] : [read?.amount, ...(read?.rivals ?? [])];
  const name = isNutrient(key) ? words.of(nutritionText)(`nutrient.${key}`) : "";
  const label =
    key === "serving" ? words.of(nutritionText)("serving") : key === "calories" ? t("food.calories") : name;
  // A total past what an entry holds was misread, whatever it was read as: no such one is offered.
  const had = Number(row.values.had ?? 0);
  const isOver = (values: Values) =>
    had > 0 && asHad({ values, unsure: [] }, had).over.some((one) => one === key);
  const over = isOver(row.values);
  const answers = guessed(
    all.filter((one) => one == null || !isOver({ [key]: acceptFood(key, String(one)) })),
  );
  const asked = {
    key,
    ask: isNutrient(key)
      ? t("check.ask.amount", { name: inSentence(name) })
      : t(`food.ask.${key as "serving" | "calories"}`),
    label,
    ...from,
    ...maybe,
    empty: t("check.table.left"),
    ...(key === "serving" ? { maxLength: SERVING_MAX } : { inputMode: "decimal" as const }),
  };
  return answers.length
    ? {
        ...asked,
        answers: answers.map((value) => ({ value })),
        ...(!printed && over && { says: t("food.tooMuch") }),
      }
    : {
        ...asked,
        ...(!printed && { says: t(over ? "food.tooMuch" : "food.notRead") }),
        typeIt: t("check.amount.type"),
        answers: [{ value: "", label: t("check.amount.leave") }],
        beside: true,
      };
}

/** Whether a value is one of those its question offers, not one of the person's own. */
export const isOffered = (scanned: Scanned, row: Row, key: FoodField, around: Around): boolean =>
  foodAsk(scanned, row, key, around).answers.some(({ value }) => !!value && value === row.values[key]);

/** What is asked, in order: what the food is, what the answers' calories hang on, how much of it, then the rest. */
export function foodQuestions(
  scanned: Scanned,
  row: Row & Pick<ReviewRow<FoodField>, "settled">,
  around: Around,
): FoodAsk[] {
  const asks = (key: FoodField) => row.unsure.includes(key) || !!row.settled?.includes(key);
  const keys: FoodField[] = [
    "name",
    ...(["serving", "calories"] as const).filter(asks),
    ...(row.values.item === "drink" && asks("volume") ? (["volume"] as const) : []),
    "had",
    ...NUTRIENT_KEYS.filter(asks),
  ];
  return keys.map((key) => foodAsk(scanned, row, key, around));
}

/**
 * A food's check once its panel was photographed again: the new photo's numbers in place of the old one's, and the
 * name, how many and when as the person left them (`retakenRow`).
 */
export function retakenFood(
  was: Scanned,
  photo: Scanned,
  row: ReviewRow<FoodField>,
): { scanned: Scanned; row: ReviewRow<FoodField> } {
  if (!photo.panel) return { scanned: was, row };
  const scanned = joinFood(was, photo);
  const { reading } = foodRow(scanned, new Date());
  const had = foodRow(was, new Date()).reading;
  const next = retakenRow(row, reading, (key) =>
    OWN.includes(key) || had.values[key] !== undefined || had.unsure.includes(key) ? key : null,
  );
  const values = { ...next.values };
  for (const key of OWN) {
    delete values[key];
    if (row.values[key] !== undefined) values[key] = row.values[key];
  }
  // A number typed for a row this photo doesn't show is the person's all the same.
  for (const key of row.byHand ?? []) if (row.values[key] !== undefined) values[key] = row.values[key];
  const own = (list: readonly FoodField[] = []) => list.filter((key) => OWN.includes(key));
  return {
    scanned,
    row: {
      ...next,
      values,
      unsure: [...new Set([...own(row.unsure), ...next.unsure.filter((key) => !OWN.includes(key))])],
      ...(row.byHand && { byHand: row.byHand }),
      ...(row.settled && { settled: row.settled }),
    },
  };
}
/** What no panel says. */
const OWN: readonly FoodField[] = ["name", "had", "at"];
