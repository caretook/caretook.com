import type { Text } from "./namespace";

/** Where an English message is in a namespace, and what its placeholders hold. */
export type MessageMatch = { key: string; values: Record<string, string> };

const leaves = (text: Text, prefix = ""): [key: string, english: string][] =>
  Object.entries(text).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value]] : leaves(value, `${prefix}${key}.`),
  );

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A message with placeholders as a pattern that reads their values back. */
const pattern = (english: string) =>
  new RegExp(
    `^${english
      .split(/\{\{\w+\}\}/)
      .map(escaped)
      .join("(.+)")}$`,
  );

/** Zod's own messages go on with types, values and patterns nobody should read: only what's before them is looked up. */
const TECHNICAL = /^(Invalid (?:input|option|string|number|discriminator value)|Unrecognized keys?)[:.] .+$/s;

const lookup = (text: Text) => {
  const exact = new Map<string, string>();
  const patterns: { key: string; names: string[]; match: RegExp }[] = [];
  for (const [key, english] of leaves(text)) {
    const names = [...english.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1] ?? "");
    if (names.length) patterns.push({ key, names, match: pattern(english) });
    else if (!exact.has(english)) exact.set(english, key);
  }
  return { exact, patterns };
};

const lookups = new WeakMap<Text, ReturnType<typeof lookup>>();

/**
 * The key an English message has in a namespace, or null. Messages come from
 * schemas and services shared with the server and the connector, which stay
 * English; a screen in another language finds its own words by this.
 */
export const messageKey = (text: Text, message: string): MessageMatch | null => {
  let found = lookups.get(text);
  if (!found) lookups.set(text, (found = lookup(text)));
  const key = found.exact.get(message) ?? found.exact.get(message.replace(TECHNICAL, "$1"));
  if (key) return { key, values: {} };
  for (const { key, names, match } of found.patterns) {
    const values = match.exec(message);
    if (values)
      return { key, values: Object.fromEntries(names.map((name, i) => [name, values[i + 1] ?? ""])) };
  }
  return null;
};
