import type { ParseKeys } from "i18next";
import type { CatalogName } from "@caretook/data/i18n";
import type { ReactElement } from "react";
import type { English } from "./text";

import { Trans } from "react-i18next";
import { useActiveText, useText } from "./useText";

// Apart from useText.tsx, which the root loads: `Trans` and its parser come only with the screens that use it.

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
  return <Trans i18n={text} ns={of.ns} i18nKey={k as never} components={parts} values={values} />;
}
