import type { ListedField, ScanRow } from "@caretook/data/domain";
import type { MedicationForm } from "@caretook/data/schema";
import type { RowAsk } from "../scan/rowAsks";
import type { ReviewRow } from "../scan/reviewRows";

import { MEDICATION_FORMS, MEDICATION_LIMITS } from "@caretook/data/schema";
import { printedFor } from "../scan/rowAsks";
import { strengthKey } from "./scannedMedications";

// What a scanned medication list asks of its rows, and which directions the one tap for all of them leaves out. Pure.

/** A row's values its tick waits for, in the order they are asked. Its directions are asked by themselves. */
export const LIST_ASKED = ["name", "strength", "form", "reason"] as const;
export type ListAsked = (typeof LIST_ASKED)[number];

export type ListQuestionWords = {
  ask: (key: ListAsked) => string;
  label: (key: ListAsked) => string;
  form: (form: MedicationForm) => string;
  /** Under the box of a value a medicine may do without. */
  leaveOut: string;
  /** Under a name that isn't the one printed, only one like it. */
  nearName: string;
};

/** The most answers offered beside "Other". */
const MOST = 3;

const STRENGTH =
  /(?<![\d.,/])\d[\d.,]*(?:\s?-\s?\d[\d.,]*)?\s?(?:mg|mcg|µg|ug|g|ml|units?|iu|meq|%)(?:\s?\/\s?(?:\d[\d.,]*\s?)?(?:ml|mg|mcg|g|hr|hour|h|tablet|spray|puff|dose))?(?![\p{L}\d])/giu;
/** The strengths an entry's printed lines hold, as printed. */
export const strengthsIn = (source: string) => source.match(STRENGTH) ?? [];

const lower = (text: string) => text.toLowerCase();
/** Each once, by what `key` says it is, the first as it stands. */
const once = (all: readonly (string | undefined)[], key: (value: string) => string) => {
  const kept = new Map<string, string>();
  for (const one of all) {
    const value = one?.trim();
    if (value && !kept.has(key(value))) kept.set(key(value), value);
  }
  return [...kept.values()].slice(0, MOST);
};

/**
 * What a scanned list's row asks: each value in doubt but its directions, over its printed line. A name: the
 * nearest listed ones, then as printed. A strength: as read, then the others the entry prints.
 */
export function listQuestions(
  { values, unsure, source }: Pick<ReviewRow<ListedField>, "values" | "unsure" | "source">,
  nearestNames: (text: string) => readonly string[],
  words: ListQuestionWords,
): RowAsk<ListedField>[] {
  return LIST_ASKED.filter((key) => unsure.includes(key)).map((key): RowAsk<ListedField> => {
    const value = values[key]?.trim();
    const asked = { key, ask: words.ask(key), label: words.label(key) };
    if (key === "form")
      return {
        ...asked,
        printed: printedFor(source, values.name ?? values.nameRead),
        only: true,
        answers: [...MEDICATION_FORMS]
          .sort((a, b) => Number(b === value) - Number(a === value))
          .map((form) => ({ value: form, label: words.form(form) })),
        none: words.leaveOut,
      };
    const read = values.nameRead?.trim();
    const near = read ? nearestNames(read) : [];
    const answers =
      key === "name"
        ? // A listed name first, the printed word last: where it is on no list it is most often a misprint.
          once(
            [...once([value === read ? undefined : value, ...near], lower).slice(0, MOST - 1), read],
            lower,
          )
        : key === "strength"
          ? once([value, ...strengthsIn(source)], strengthKey)
          : once([value], (reason) => reason);
    const fit = answers.filter((one) => one.length <= MEDICATION_LIMITS[key]);
    return {
      ...asked,
      printed: printedFor(source, key === "name" ? (read ?? value) : (value ?? read)),
      answers: fit.map((one) => ({
        value: one,
        ...(key === "name" &&
          near.includes(one) &&
          lower(one) !== lower(read ?? "") && { under: words.nearName }),
      })),
      ...(!fit.length && { typed: true as const }),
      maxLength: MEDICATION_LIMITS[key],
      ...(key !== "name" && { none: words.leaveOut }),
    };
  });
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** The most printed lines directions are shown over. */
const LINES = 3;

/** The printed lines a row's directions were read from: an entry of a line or two whole, else those that say them. */
export const printedDirections = (source: string, directions: string) => {
  const lines = source.split("\n").filter((line) => line.trim());
  if (lines.length <= 2) return lines.join("\n");
  const said = letters(directions);
  const holds = (line: string) => said.includes(letters(line)) || letters(line).includes(said);
  // They start on a line of more than a word: "Tablet" by itself is the form's.
  const from = lines.findIndex((line) => /\S\s+\S/.test(line) && holds(line));
  const held = from < 0 ? [] : lines.slice(from).filter(holds);
  return (held.length ? held : lines).slice(0, LINES).join("\n");
};

/** How many doses a day some words say, where they say it outright. "Daily" alone says no number. */
const COUNTS: readonly [RegExp, (found: RegExpExecArray) => number][] = [
  [/\bonce (?:a|per|every|each) day\b|\bonce daily\b|\buna vez al d[ií]a\b/, () => 1],
  [
    /\b(?:twice|two times|2 times|2x|dos veces|2 veces)\b(?! (?:a|per|por|a la) (?:week|semana|month|mes)\b)/,
    () => 2,
  ],
  [
    /\b(?:three times|3 times|3x|thrice|tres veces|3 veces)\b(?! (?:a|per|por|a la) (?:week|semana|month|mes)\b)/,
    () => 3,
  ],
  [
    /\b(?:four times|4 times|4x|cuatro veces|4 veces)\b(?! (?:a|per|por|a la) (?:week|semana|month|mes)\b)/,
    () => 4,
  ],
  [
    /\b(?:every|cada) (\d{1,2})(?: ?(?:-|to|a) ?\d{1,2})? ?(?:hours?|hrs?|horas?)\b/,
    ([, hours]) => 24 / Number(hours),
  ],
];
const MOMENTS = [
  /\bmornings?\b|\ben la mañana\b|\bpor la mañana\b/,
  /\bnoon\b|\blunch\b|\bmid-?day\b|\bafternoons?\b|\bmediod[ií]a\b|\btarde\b/,
  /\bevenings?\b|\bdinner\b|\bsupper\b/,
  /\bbed ?time\b|\bnightly\b|\bnights?\b|\bnoches?\b|\bacostarse\b/,
];
const MEALS = /\bmeals?\b|\bfood\b|\bcomidas?\b/;
const BY_DAY = /\bdaily\b|\b(?:a|per|every|each) day\b|\bal d[ií]a\b|\bcada d[ií]a\b|\bdiari[oa](?:mente)?\b/;
const BY_WEEK = /\bweekly\b|\b(?:a|per|every|each) week\b|\bsemanal(?:mente)?\b|\b(?:por|a la|cada) semana\b/;
const OTHER_DAY = /\bevery other day\b|\bcada dos d[ií]as\b|\b(?:un )?d[ií]a (?:s[ií]|por medio)\b/;
const WEEKDAY =
  /\b(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:days?)?\b|\b(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)\b/;

/**
 * Whether directions say how often in two ways that don't agree ("daily, once a week"; "twice daily at bedtime"):
 * such a row's are asked about by themselves. It only marks: nothing is read otherwise by it.
 */
export function saysTwoOftens(directions: string) {
  const said = directions.toLowerCase().replace(/\s+/g, " ");
  const byDay = BY_DAY.test(said);
  if (OTHER_DAY.test(said) && (/\bdaily\b/.test(said) || BY_WEEK.test(said))) return true;
  if (byDay && BY_WEEK.test(said) && !WEEKDAY.test(said)) return true;
  const counts = new Set(
    COUNTS.flatMap(([words, count]) => {
      const found = words.exec(said);
      return found ? [count(found)] : [];
    }),
  );
  if (counts.size > 1) return true;
  const moments = MOMENTS.filter((words) => words.test(said)).length;
  if (/\bnightly\b/.test(said) && moments > 1) return true;
  const [count] = counts;
  // With meals the moments aren't all said: "three times a day with meals and at bedtime" is ordinary.
  return count !== undefined && moments > 0 && !MEALS.test(said) && moments !== count;
}

/** A list's rows (a paper's too) as its check takes them: directions whose own words disagree about how often are in doubt. */
export const checkListed = <Key extends string>(
  found: readonly ScanRow<Key | "directions">[],
): ScanRow<Key | "directions">[] =>
  found.map((row) => {
    const { values, unsure } = row.reading;
    return values.directions && !unsure.includes("directions") && saysTwoOftens(values.directions)
      ? { ...row, reading: { values, unsure: [...unsure, "directions"] } }
      : row;
  });

/**
 * A row's values as they are saved: its directions, and the schedule read from them, only once the person said
 * they are right.
 */
export const listedAsSaid = ({
  values,
  said,
}: Pick<ReviewRow<ListedField>, "values" | "said">): ReviewRow<ListedField>["values"] => {
  if (said) return values;
  const { directions: _, ...rest } = values;
  return rest;
};
