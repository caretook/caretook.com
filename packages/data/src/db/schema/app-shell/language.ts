// The languages Caretook speaks and how one is chosen. Client-safe, and the
// only list of languages: everything else reads it. No Zod here: the client's
// entry loads this file, and Zod would come with it (userPreferences.ts has the schema).

export const LANGUAGES = ["en", "es"] as const;
export type Language = (typeof LANGUAGES)[number];
/** The source language, and what anything untranslated falls back to. */
export const DEFAULT_LANGUAGE: Language = "en";

/** Each language's name in itself, so anyone can find their own in a list. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", es: "Español" };

/** The cookie that mirrors the choice: a language code, so the server renders in it. Not HttpOnly. */
export const LANGUAGE_COOKIE = "caretook:lang";
export const LANGUAGE_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * A language tag as one of ours: a regional variant is its base language
 * (`es-MX` is `es`), in any case. Null for one we don't speak, or a value
 * that isn't a language tag.
 */
export const parseLanguage = (value: unknown): Language | null => {
  if (typeof value !== "string") return null;
  const tag = /^([a-z]{2,3})(?:-[a-z0-9]{1,8})*$/i.exec(value.trim());
  return LANGUAGES.find((language) => language === tag?.[1]?.toLowerCase()) ?? null;
};

/**
 * An `Accept-Language` header's languages, the most wanted first (a tie keeps
 * the header's order). `q=0` (not wanted), `*` and an unreadable weight are
 * left out.
 */
export const parseAcceptLanguage = (header: string | null | undefined): string[] =>
  (header ?? "")
    .split(",")
    .flatMap((part) => {
      const [tag = "", ...params] = part.split(";").map((s) => s.trim());
      const q = params.find((p) => /^q=/i.test(p));
      const weight =
        q === undefined ? 1 : /^q=(0(\.\d{0,3})?|1(\.0{0,3})?)$/i.test(q) ? Number(q.slice(2)) : 0;
      return tag && tag !== "*" && weight > 0 ? [{ tag, weight }] : [];
    })
    .sort((a, b) => b.weight - a.weight)
    .map(({ tag }) => tag);

/** The language a `Cookie` header's cookie names, or null. */
export const languageFromCookies = (header: string | null | undefined): Language | null => {
  for (const pair of (header ?? "").split(";")) {
    const at = pair.indexOf("=");
    if (at > 0 && pair.slice(0, at).trim() === LANGUAGE_COOKIE) return parseLanguage(pair.slice(at + 1));
  }
  return null;
};

/**
 * The language a request names: the cookie, then the browser's languages in
 * order. Undefined when neither names a language we speak.
 */
export const requestedLanguage = ({
  cookie,
  browserLanguages,
}: {
  cookie?: unknown;
  browserLanguages?: readonly unknown[] | null;
}): Language | undefined => {
  for (const value of [cookie, ...(browserLanguages ?? [])]) {
    const language = parseLanguage(value);
    if (language) return language;
  }
  return undefined;
};

/**
 * The language to show: the saved preference, then the request's (the cookie,
 * or the device's own copy of it, then the browser's languages in order),
 * then English. A value we don't speak, or can't read, counts as not given.
 */
export const resolveLanguage = ({
  preference,
  cookie,
  browserLanguages,
}: {
  preference?: unknown;
  cookie?: unknown;
  browserLanguages?: readonly unknown[] | null;
}): Language =>
  parseLanguage(preference) ?? requestedLanguage({ cookie, browserLanguages }) ?? DEFAULT_LANGUAGE;
