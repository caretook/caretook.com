import { foldSearchText } from "../search/search";

// Directions that say two different things side by side ("1 puff 2 puffs", "every 8 hours every 12 hours", "daily
// BID") are two lines run together or a slip of the printer: nobody can say which is meant.

const TIMES: Readonly<Record<string, number>> = { once: 1, twice: 2, two: 2, three: 3, four: 4 };
const SHORT: Readonly<Record<string, number>> = { daily: 1, nightly: 1, qd: 1, bid: 2, tid: 3, qid: 4 };
/** How many times a day, said one way: by the hours between, by a count, by a short word, or as every day or night. */
const RATE =
  /\b(?:every|q)\s*(\d{1,2})\s*(?:hours?|hrs?|h)\b|\b(once|twice|two|three|four|\d)(?:\s*(?:times|x))?\s+(?:(?:a|per|each)\s+day|daily)\b|\b(daily|nightly|qd|bid|tid|qid)\b|\bevery\s+(?:day|night)\b/g;
/** Two amounts of one form with nothing between them but a comma. */
const AMOUNTS =
  /(?<![\d./-])(\d+(?:\.\d+)?)\s+(tablet|tab|capsule|cap|pill|puff|spray|drop|patch|unit|packet|ml|teaspoon|tsp|tablespoon|tbsp|lozenge|syringe|scoop)(?:e?s)?(?:\s*,)?\s+(\d+(?:\.\d+)?)\s+\2(?:e?s)?\b/;

/** Whether directions say two amounts, or two numbers of times a day, straight after one another. */
export function saysTwoWays(directions: string): boolean {
  const said = foldSearchText(directions);
  const amounts = AMOUNTS.exec(said);
  if (amounts && Number(amounts[1]) !== Number(amounts[3])) return true;
  const rates = [...said.matchAll(RATE)].map((match) => {
    const [whole, hours, count, short] = match;
    const perDay = hours
      ? 24 / Number(hours)
      : count
        ? (TIMES[count] ?? Number(count))
        : short
          ? SHORT[short]!
          : 1;
    return { perDay, at: match.index, end: match.index + whole.length };
  });
  return rates.some((rate, i) => {
    const next = rates[i + 1];
    if (!next || next.perDay === rate.perDay) return false;
    const between = said.slice(rate.end, next.at).trim();
    // "Twice daily, every day", "every 8 hours, daily": how often in the day, then on which days. "Daily" with more
    // after it ("twice daily daily at bedtime") is a second direction.
    const day = said.slice(next.at, next.end);
    if (rate.perDay > 1 && day === "every day") return false;
    if (rate.perDay > 1 && day === "daily" && between === "," && !/[\p{L}\p{N}]/u.test(said.slice(next.end)))
      return false;
    // "Every day, three times a day" is how people talk: with the comma it says one thing.
    return !between || (between === "," && !said.slice(rate.at, rate.end).startsWith("every d"));
  });
}
