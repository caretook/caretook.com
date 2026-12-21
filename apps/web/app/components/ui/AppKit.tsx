// The app's one kit provider: the kit's built-in words from the app's catalog
// (`common.kit`, `common.actions`), its fields' errors through the app's
// error text, and React Aria's locale for its date fields, all in the language
// on screen. The root and the test harness (test/device.tsx) both set it, so
// tests and the pseudo-language check see the catalog's words.

import type { ReactNode } from "react";
import type { KitWords } from "@caretook/ui";

import { useMemo } from "react";
import { I18nProvider } from "react-aria-components";
import { KitProvider } from "@caretook/ui";
import { common } from "@caretook/data/i18n";
import { useMessageText } from "~/lib/i18n/errorText";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";

export function AppKit({ children }: { children: ReactNode }) {
  const t = useText(common);
  const errorText = useMessageText();
  const { locale } = useFormat();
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
    <I18nProvider locale={locale}>
      <KitProvider words={words} errorText={errorText}>
        {children}
      </KitProvider>
    </I18nProvider>
  );
}
