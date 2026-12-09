import type { Text } from "@caretook/data/i18n";

// The pseudo-language: an English catalog with each letter swapped for an accented one and about a third more
// length, so text that isn't the catalog's stands out in plain English, and a cramped layout shows in the longer
// words. Made at test time from the English catalogs and never shipped: only tests import it
// (pseudoText.test.ts holds that).

export const LOWER = "áƀçðéƒĝĥîĵķļɱñöþʠŕšţûṽŵẋýž";
export const UPPER = "ÅƁÇÐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ";

/** What a string keeps as it is: `{{values}}`, `$t(nesting)` and the tags of a sentence with markup. */
const KEPT = /(\{\{[^}]*\}\}|\$t\([^)]*\)|<\/?[\w-]+\s*\/?>)/;

const accent = (text: string) =>
  text.replace(/[a-z]/gi, (c) => (c <= "Z" ? UPPER[c.charCodeAt(0) - 65]! : LOWER[c.charCodeAt(0) - 97]!));

/** One English string in the pseudo-language: accented, a third longer, its values and tags left as they are. */
export const pseudoString = (english: string): string => {
  if (!/[a-z]/i.test(english)) return english;
  const parts = english.split(KEPT);
  const letters = parts.reduce((n, part, i) => (i % 2 ? n : n + (part.match(/[a-z]/gi)?.length ?? 0)), 0);
  const pseudo = parts.map((part, i) => (i % 2 ? part : accent(part))).join("");
  return `${pseudo}${"~".repeat(Math.ceil(letters / 3))}`;
};

/** A namespace's text in the pseudo-language. */
export const pseudoText = (text: Text): Text =>
  Object.fromEntries(
    Object.entries(text).map(([key, value]) => [
      key,
      typeof value === "string" ? pseudoString(value) : pseudoText(value),
    ]),
  );
