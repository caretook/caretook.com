import type { Fixtures } from "./fixtures";

import { ENGLISH as CATALOGS } from "@caretook/data/i18n/server";
import { LANGUAGE_NAMES } from "@caretook/data/language";
import { UNIT_LABEL, VITALS } from "@caretook/data/schema";
import { BRAND } from "~/components/brand/name";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { deviceText } from "~/lib/i18n/text";
import { flattenFixtures, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "./fixtures";
import { pseudoText } from "./pseudoText";

// The pseudo-language (pseudoText.ts) in place of the device's English, and the scan for what a screen shows in
// plain English all the same: a screen rendered in it shows no plain ASCII word but the user's own data, what
// `Intl` writes and the few words no catalog holds on purpose, so a plain English word left on screen is text that
// doesn't come from a catalog (a hardcoded string, an English-only builder).

/**
 * The device's English becomes the pseudo-language, every namespace at once (a screen's own English, which it
 * registers as it renders, finds its namespace already there). Call it before the render; the returned function
 * puts English back.
 */
export const enterPseudoLanguage = (): (() => void) => {
  for (const { ns, text } of CATALOGS) deviceText.addResourceBundle("en", ns, pseudoText(text), false, true);
  return () => {
    for (const { ns, text } of CATALOGS) deviceText.addResourceBundle("en", ns, text, false, true);
  };
};

/**
 * Every string a set of fixtures holds, JSON columns' too, and a stored zone's city: the user's own data, which no
 * catalog translates.
 */
export const userData = (fixtures: Fixtures): string[] => {
  const out: string[] = [TEST_USER.name, TEST_USER.email, TEST_GROUP.name, TEST_RECIPIENT.name];
  out.push(TEST_RECIPIENT.preferredName);
  const zones = new Set(Intl.supportedValuesOf("timeZone"));
  const collect = (value: unknown) => {
    if (typeof value === "string") {
      out.push(value);
      // A stored zone's city as the screens name a place no one set ("America/Los_Angeles": "Los Angeles").
      if (zones.has(value)) out.push(value.split("/").at(-1)!.replaceAll("_", " "));
      if (/^[[{]/.test(value))
        try {
          collect(JSON.parse(value));
        } catch {
          // Not JSON: the string itself is the data.
        }
    } else if (value && typeof value === "object") for (const v of Object.values(value)) collect(v);
  };
  for (const { row } of flattenFixtures(fixtures)) collect(row);
  // A name as the screens shorten it: the first name and the initials ("Sam Okafor": "Sam", "SO").
  for (const name of out.filter((s) => /^(\p{Lu}[\p{L}'.-]*)( \p{Lu}[\p{L}'.-]*){1,2}$/u.test(s)))
    out.push(name.split(" ")[0]!, name.replace(/(\p{Lu})[^ ]* ?/gu, "$1"));
  return out.filter((s) => /[a-z]{2}/i.test(s));
};

/**
 * Words no catalog holds on purpose: the brand (its name and tagline) and Jot's name, which every language keeps;
 * each language's own name (the language picker); and the units, which stay as they are.
 */
export const UNTRANSLATED: ReadonlySet<string> = new Set(
  [
    BRAND.name,
    BRAND.tagline,
    JOT,
    ...Object.values(LANGUAGE_NAMES),
    ...Object.values(UNIT_LABEL),
    ...Object.values(VITALS).flatMap(({ fields }) =>
      fields.map(({ unit }) => (typeof unit === "object" ? unit.fixed : "")),
    ),
  ].flatMap((text) => text.match(/[a-z]+/gi) ?? []),
);

/** The words `Intl` writes in `locale` (months, weekdays, day periods, relative days, list joins): not catalog text. */
export const intlWords = (locale: string): Set<string> => {
  const words = new Set<string>();
  const add = (text: string) => {
    for (const word of text.match(/[a-z]+/gi) ?? []) words.add(word);
  };
  const styles = ["long", "short", "narrow"] as const;
  for (let month = 0; month < 12; month++)
    for (const style of styles)
      add(new Intl.DateTimeFormat(locale, { month: style }).format(new Date(2027, month, 1)));
  for (let day = 0; day < 7; day++)
    for (const style of styles)
      add(new Intl.DateTimeFormat(locale, { weekday: style }).format(new Date(2027, 5, 6 + day)));
  for (const hour of [1, 13])
    add(
      new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(
        new Date(2027, 5, 9, hour),
      ),
    );
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const unit of ["second", "minute", "hour", "day", "week", "month", "year"] as const)
    for (const n of [-2, -1, 0, 1, 2]) add(relative.format(n, unit));
  for (const type of ["conjunction", "disjunction"] as const)
    add(new Intl.ListFormat(locale, { type }).format(["x", "y", "z"]));
  return words;
};

/** What the scan reads besides text: names, hints and titles people hear or see. */
const ATTRIBUTES = [
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "aria-valuetext",
  "title",
  "placeholder",
  "alt",
];

/** Where a piece of plain English sits, for the failure message. */
export type PlainEnglish = { text: string; words: string[]; where: string };

const describe = (el: Element, attribute?: string) => {
  const id = el.id ? `#${el.id}` : "";
  const data = [...el.attributes].find((a) => a.name.startsWith("data-"))?.name;
  return `<${el.tagName.toLowerCase()}${id}${data ? ` ${data}` : ""}>${attribute ? `[${attribute}]` : ""}`;
};

/**
 * Plain English on the page in the pseudo-language: each text and named attribute under `root` with an ASCII
 * word of two letters or more once the user's `data` and `Intl`'s words are taken out. Scripts and styles aside.
 */
export const plainEnglish = (
  root: Element,
  {
    data,
    allowed = new Set(),
    skip,
  }: {
    data: readonly string[];
    allowed?: ReadonlySet<string>;
    /** A selector for what holds words from elsewhere, said why where it's given. */
    skip?: string;
  },
): PlainEnglish[] => {
  const skipped = (el: Element) => !!el.closest(skip ? `script, style, ${skip}` : "script, style");
  // The longest first, so a name holding another (Grandma June, June) goes whole.
  const known = [...new Set(data)].sort((a, b) => b.length - a.length);
  const check = (text: string, where: string): PlainEnglish | null => {
    let rest = text;
    for (const value of known) rest = rest.split(value).join(" ");
    const words = (rest.match(/[a-z]{2,}/gi) ?? []).filter((word) => !allowed.has(word));
    return words.length ? { text: text.trim(), words, where } : null;
  };
  const found: PlainEnglish[] = [];
  const seen = new Set<string>();
  const add = (hit: PlainEnglish | null | "") => {
    const key = hit && `${hit.where} ${hit.text}`;
    if (!hit || seen.has(key || "")) return;
    seen.add(key || "");
    found.push(hit);
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || skipped(parent)) continue;
    add(check(node.textContent ?? "", describe(parent)));
  }
  for (const el of root.querySelectorAll("*"))
    if (!skipped(el))
      for (const attribute of ATTRIBUTES) {
        const value = el.getAttribute(attribute);
        add(value && check(value, describe(el, attribute)));
      }
  return found;
};
