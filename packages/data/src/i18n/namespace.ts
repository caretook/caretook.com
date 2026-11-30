import type { Language } from "../db/schema/app-shell/language";
import type { TranslateMessage } from "./messageText";

import { DEFAULT_LANGUAGE } from "../db/schema/app-shell/language";

/** A namespace's text: whole sentences, nested by meaning. */
export type Text = { readonly [key: string]: string | Text };

/** One area's English text, with its name. A screen imports it, so its text loads with the screen. */
export type Namespace<N extends string = string, T extends Text = Text> = {
  readonly ns: N;
  readonly text: T;
};

/** An English namespace. Its literal keys are what `t` and every translation are checked against. */
export const defineNamespace = <const N extends string, const T extends Text>(
  ns: N,
  text: T,
): Namespace<N, T> => ({
  ns,
  text,
});

/** The plural forms a Spanish count needs beyond English's `_one` and `_other`. */
type ManyForms<K> = K extends `${infer Base}_other` ? `${Base}_many` : never;

/** A translation of `T`: the same keys, no more and no fewer, with `_many` beside each `_other`. */
export type Translated<T extends Text> = {
  readonly [K in keyof T]: T[K] extends Text ? Translated<T[K]> : string;
} & { readonly [K in ManyForms<keyof T>]: string };

/** Whether a person who reads the language has checked it: not yet, or who and when. */
export type Review = false | { readonly by: string; readonly on: string };

/** Any namespace's translation, where which one it is doesn't matter. */
export type AnyTranslation = {
  readonly ns: string;
  readonly reviewed: Review;
  readonly text: Text;
  /** The English it's looked up by, when no screen brings that (errors): it loads with the translation. */
  readonly english?: Namespace;
  /** Finds a message in it by that English (errors). It comes with the translation, so English loads none of it. */
  readonly translate?: TranslateMessage;
};

/** The translation of one namespace: `satisfies` it, so a missing or extra key fails the type check. */
export type Translation<N extends Namespace> = {
  readonly ns: N["ns"];
  readonly reviewed: Review;
  readonly text: Translated<N["text"]>;
};

/** The language every namespace is written in first. */
export const SOURCE_LANGUAGE = DEFAULT_LANGUAGE;

/** A language's own locale, where no device's is known: Spanish as Latin America writes it ("7:00 p.m.", "1,234.5"). */
export const localeOf = (language: Language): string => (language === "es" ? "es-419" : language);
