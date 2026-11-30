import type { ParseKeys, TFunction } from "i18next";
import type { CatalogName } from "@caretook/data/i18n";
import type { ReactElement } from "react";
import type { English } from "./text";

import { useContext } from "react";
import { I18nContext, Trans, useTranslation } from "react-i18next";
import { DEFAULT_LANGUAGE, parseLanguage, type Language } from "@caretook/data/language";
import { activeText, register } from "./text";

/** The provider's instance (entry.client.tsx, entry.server.tsx), else the one in use (a component alone in a test). */
const useActiveText = () => {
  const provided = useContext(I18nContext) as { i18n?: ReturnType<typeof activeText> } | undefined;
  return provided?.i18n ?? activeText();
};

/**
 * A namespace's `t`: its keys are checked against the English text, and the
 * component renders again when the language changes. Pass the English
 * namespace itself, so its text loads with the screen.
 */
export const useText = <N extends CatalogName>(english: English<N>): TFunction<N> => {
  const text = useActiveText();
  register(text, english);
  // The namespace is a type parameter, which react-i18next's own types can't narrow.
  return useTranslation(english.ns as CatalogName, { i18n: text, useSuspense: false })
    .t as unknown as TFunction<N>;
};

/** The language on screen, live. */
export const useLanguage = (): Language => {
  const { i18n } = useTranslation("common", { i18n: useActiveText(), useSuspense: false });
  return parseLanguage(i18n.language) ?? DEFAULT_LANGUAGE;
};

/** A sentence with links or emphasis inside: `parts` fills the `<name>…</name>` tags of the text at `k`. */
export function RichText<N extends CatalogName>({
  of,
  k,
  parts,
  values,
}: {
  of: English<N>;
  k: ParseKeys<N>;
  parts: Record<string, ReactElement>;
  values?: Record<string, string | number>;
}) {
  const text = useActiveText();
  useText(of);
  return (
    <Trans i18n={text} ns={of.ns as CatalogName} i18nKey={k as never} components={parts} values={values} />
  );
}
