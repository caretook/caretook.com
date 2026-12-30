import type { VitalType } from "../../db/schema/timeline/vitals";

import { AFTER_AMOUNT } from "./quickEntryFractions";
import { VITAL_WORDS } from "./quickEntryVitalWords";

// "She weighs 172 and a half": a reading's half, written as its decimal before the line is read, so the line reads
// just as "She weighs 172.5" does. Only "and a half", only right after a labeled reading's whole number, and only
// where what follows can't be what the half is of. Any other half is left as it is said: the microphone asks about
// it (`heardDoubts`). A dose's half is `quickEntryFractions`'. Pure; English only.

/** Words that go on after a reading: those after any amount that can't open what the half is of, and more. */
const GOES_ON = new Set(
  [
    ...AFTER_AMOUNT,
    ..."fasting resting standing sitting lying without wearing dressed clothed barefoot".split(" "),
    ..."over under during since until from is was but or up down gave took ate drank".split(" "),
  ].filter((word) => !"of de given taken more extra mas más per every".split(" ").includes(word)),
);

const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const labels = (types: (type: VitalType) => boolean) =>
  VITAL_WORDS.filter(([, type]) => types(type))
    .map(([said]) => said.map(escaped).join("[ \\t]+"))
    .sort((a, b) => b.length - a.length)
    .join("|");
const LINK = "(?:[ \\t]*[:=~-]|[ \\t]+(?:is|was|of|about|around)(?![\\p{L}\\p{N}]))*[ \\t]*";
/** Another reading with its number: "hr 70", "her pulse is 68". */
const NEXT_READING = new RegExp(
  `^(?:(?:her|his|their|the)[ \\t]+)?(?:${labels(() => true)})${LINK}\\d`,
  "iu",
);
/** When it was: "an hour ago", "30 minutes ago", "right now". */
const WHEN =
  /^(?:(?:an?|\d{1,2})[ \t]*(?:minutes?|mins?|hours?|hrs?|days?|weeks?)[ \t]+ago|right[ \t]+now)(?!\p{L})/iu;
/** The least a "fever" is a temperature: "fever 3 and a half" is how bad it is. */
const LEAST_FEVER = 30;

/**
 * The words with each reading's "and a half" written into its number: "weight 72.5". `takesHalf`: whether a kind
 * of reading can have one (a pulse has none); `isUnit`: whether a word is a unit of that kind's.
 */
export const withReadingHalves = (
  text: string,
  takesHalf: (type: VitalType) => boolean,
  isUnit: (type: VitalType, word: string) => boolean,
): string => {
  if (!/\bhalf\b/i.test(text)) return text;
  const reading = new RegExp(
    `(?<![\\p{L}\\p{N}])(${labels(takesHalf)})(${LINK})(\\d{1,3})([ \\t]*[a-z°/]+)??[ \\t]+and[ \\t]+a[ \\t]+half(?![\\p{L}\\p{N}-])`,
    "giu",
  );
  return text.replace(
    reading,
    (all, label: string, link: string, number: string, unit: string | undefined, at: number) => {
      const said = label
        .toLowerCase()
        .split(/[ \t]+/)
        .join(" ");
      const type = VITAL_WORDS.find(([words]) => words.join(" ") === said)?.[1];
      if (!type || (unit && !isUnit(type, unit.trim().toLowerCase()))) return all;
      let rest = text.slice(at + all.length);
      if (said === "fever" && Number(number) < LEAST_FEVER) return all;
      const own = unit ? null : /^[ \t]*([a-z°/]+)/i.exec(rest);
      const measured = !!own && isUnit(type, own[1]!.toLowerCase());
      if (measured) rest = rest.slice(own[0].length);
      const next = rest.trimStart();
      const word = /^\p{L}+/u.exec(next)?.[0].toLowerCase();
      const isReading =
        /^(?:$|[,;!?)]|\.(?!\d))/.test(next) ||
        /^[ \t]*\n/.test(rest) ||
        (word !== undefined && GOES_ON.has(word)) ||
        NEXT_READING.test(next) ||
        WHEN.test(next) ||
        // Its own unit after it says the half is the reading's: "72 and a half pounds fully clothed".
        (measured && word !== undefined && !/^(?:of|ago|de)$/.test(word));
      return isReading ? `${label}${link}${number}.5${unit ?? ""}` : all;
    },
  );
};
