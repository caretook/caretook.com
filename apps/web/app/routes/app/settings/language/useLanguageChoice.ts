import type { Language } from "@caretook/data/language";

import { useRef, useState } from "react";
import { useSavedChoice } from "~/components/settings";
import { cachedSettings, cacheSettings, saveSettings } from "~/lib/app-shell/me";
import { chooseLanguage } from "~/lib/i18n/chooseLanguage";
import { wanted } from "~/lib/i18n/language";

/**
 * The account's language, saved as soon as it's chosen: shown first, so one the page can't show isn't saved.
 * Choices can overlap (a load or a save takes its time), and only the latest counts: it alone is saved once
 * its text is here, and when it fails, the language last saved comes back. `saved` is the account's (none
 * until one is chosen: then the one `onScreen` stands).
 */
export function useLanguageChoice(
  userId: string,
  saved: Language | undefined,
  onScreen: Language,
  pickLanguage: typeof chooseLanguage = chooseLanguage,
) {
  // The choice being made is marked at once, so the one before it can be chosen again meanwhile.
  const [choosing, setChoosing] = useState<Language | null>(null);
  const order = useRef({
    latest: 0,
    latestFailed: false,
    inFlight: 0,
    // The language last saved, what the page showed for it, and which choice it was (0: none made here).
    kept: { saved, shown: saved ?? onScreen, choice: 0 },
  }).current;

  const putBack = () => {
    const { kept } = order;
    // A refused save stays in the settings' cache.
    if (cachedSettings(userId).language !== kept.saved) cacheSettings(userId, { language: kept.saved });
    void pickLanguage(kept.shown);
  };

  const attempt = async (next: Language, mine: number) => {
    const picked = await pickLanguage(next);
    if (picked !== "shown" || mine !== order.latest) throw new Error("The language isn't on screen");
    const outcome = await saveSettings(userId, { language: next });
    if (mine > order.kept.choice) order.kept = { saved: next, shown: next, choice: mine };
    return outcome;
  };

  const save = async (next: Language) => {
    if (order.inFlight === 0) order.kept = { saved, shown: saved ?? onScreen, choice: order.latest };
    const mine = ++order.latest;
    order.latestFailed = false;
    order.inFlight++;
    setChoosing(next);
    try {
      return await attempt(next, mine);
    } catch (e) {
      // Not when another language was asked for since, here or by another device's choice.
      if (mine === order.latest) order.latestFailed = wanted === next;
      throw e;
    } finally {
      // An older save still on its way may yet be the last saved.
      if (--order.inFlight === 0) {
        if (order.latestFailed) putBack();
        setChoosing(null);
      }
    }
  };

  return useSavedChoice(choosing ?? saved ?? onScreen, save);
}
