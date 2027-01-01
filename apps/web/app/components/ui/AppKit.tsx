// The app's one kit provider: the kit's built-in words from the app's catalog
// (`common.kit`, `common.actions`), its fields' errors through the app's
// error text, and the locale its date fields write in, each in the language
// where a kit component renders. No React Aria here: the root loads it, and it stays off the
// first load. The root and the test harness (test/device.tsx) both set it, so
// tests and the pseudo-language check see the catalog's words.

import type { ReactNode } from "react";
import type { KitSettings, KitWords } from "@caretook/ui/plain";

import { useMemo } from "react";
import { KitProvider } from "@caretook/ui/plain";
import { common } from "@caretook/data/i18n";
import { useMessageText } from "~/lib/i18n/messageText";
import { localeFor } from "~/lib/i18n/locale";
import { useLanguage, useText } from "~/lib/i18n/useText";

/**
 * The words the catalog holds under the same name, as they are. A list, since the root's budget is down to its last
 * bytes; a word of the kit's missing here is a type error below.
 */
const PLAIN = [
  "close",
  "cancel",
  "dismiss",
  "undo",
  "discard",
  "discardTitle",
  "discardMessage",
  "keepEditing",
  "noMatches",
  "chooseDate",
  "clearDate",
  "dateMissing",
  "dayUnfinished",
  "dateTimeUnfinished",
  "dateUnfinished",
  "previousMonth",
  "nextMonth",
  "noTime",
  "tabFilled",
  "tabCheck",
  "tabError",
] as const;
type Plain = (typeof PLAIN)[number];

/** The kit's settings where a kit component renders, in the language there (a page may set its own). */
function useAppKit(): KitSettings {
  const t = useText(common);
  const errorText = useMessageText();
  // `localeFor`, not `useFormat`: the root loads this, and the format helpers bring the domain package.
  const locale = localeFor(useLanguage());
  const words = useMemo<KitWords>(
    () => ({
      ...(Object.fromEntries(PLAIN.map((word) => [word, t(`kit.${word}`)])) as Record<Plain, string>),
      done: t("actions.done"),
      remove: (label) => t("kit.remove", { label }),
      hourOf: (label) => t("kit.hourOf", { label }),
      minuteOf: (label) => t("kit.minuteOf", { label }),
    }),
    [t],
  );
  return { words, errorText, locale };
}

export function AppKit({ children }: { children: ReactNode }) {
  return <KitProvider useSettings={useAppKit}>{children}</KitProvider>;
}
