// The app's one kit provider: the kit's built-in words from the app's catalog
// (`common.kit`, `common.actions`), its fields' errors through the app's
// error text, and the locale its date fields write in, all in the language on
// screen. No React Aria here: the root loads it, and React Aria stays off the
// first load. The root and the test harness (test/device.tsx) both set it, so
// tests and the pseudo-language check see the catalog's words.

import type { ReactNode } from "react";
import type { KitWords } from "@caretook/ui/plain";

import { useMemo } from "react";
import { KitProvider } from "@caretook/ui/plain";
import { common } from "@caretook/data/i18n";
import { useMessageText } from "~/lib/i18n/messageText";
import { localeFor } from "~/lib/i18n/locale";
import { useLanguage, useText } from "~/lib/i18n/useText";

export function AppKit({ children }: { children: ReactNode }) {
  const t = useText(common);
  const errorText = useMessageText();
  // `localeFor`, not `useFormat`: the root loads this, and the format helpers bring the domain package.
  const locale = localeFor(useLanguage());
  const words = useMemo<KitWords>(
    () => ({
      close: t("kit.close"),
      cancel: t("kit.cancel"),
      done: t("actions.done"),
      dismiss: t("kit.dismiss"),
      undo: t("kit.undo"),
      remove: (label) => t("kit.remove", { label }),
      discard: t("kit.discard"),
      discardTitle: t("kit.discardTitle"),
      discardMessage: t("kit.discardMessage"),
      keepEditing: t("kit.keepEditing"),
      noMatches: t("kit.noMatches"),
      chooseDate: t("kit.chooseDate"),
      clearDate: t("kit.clearDate"),
      dateMissing: t("kit.dateMissing"),
      dayUnfinished: t("kit.dayUnfinished"),
      previousMonth: t("kit.previousMonth"),
      nextMonth: t("kit.nextMonth"),
    }),
    [t],
  );
  return (
    <KitProvider words={words} errorText={errorText} locale={locale}>
      {children}
    </KitProvider>
  );
}
