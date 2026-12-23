// What Zod says where a schema limits a length, a count or a number and gives no message of its own, in plain
// English. The raw words stay what schemas and services send, and what a translation is looked up by (`errors`);
// an English screen, which doesn't load `errors`, shows these instead.

const LIMIT =
  /^Too (?:big|small): expected (string|array|number|int) to (?:have|be) (<=|>=|exactly )(-?\d+(?:\.\d+)?)(?: \w+)?$/;

const NUMBER = new Intl.NumberFormat("en-US", { maximumFractionDigits: 20 });

const characters = (limit: string) => `${NUMBER.format(Number(limit))} character${limit === "1" ? "" : "s"}`;

/** A limit's message in plain English; any other message as it is. */
export const plainLimit = (message: string): string => {
  const [, kind, bound, limit] = LIMIT.exec(message) ?? [];
  if (!kind || !limit) return message;
  if (kind === "string") {
    if (bound === "<=") return `Keep this to ${characters(limit)} or fewer`;
    if (bound === ">=") return limit === "1" ? "Fill this in" : `Use at least ${characters(limit)}`;
    return `Use exactly ${characters(limit)}`;
  }
  const number = NUMBER.format(Number(limit));
  if (kind === "array") {
    if (bound === "<=") return `Keep this to ${number} or fewer`;
    return bound === ">=" ? `Add at least ${number}` : `Add exactly ${number}`;
  }
  return bound === "<=" ? `Enter ${number} or less` : `Enter ${number} or more`;
};
