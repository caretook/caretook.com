import { useEffect } from "react";
import { useCachedSettings } from "../app-shell/me";
import { chooseLanguage } from "./chooseLanguage";

/**
 * The account's saved language, shown and kept on this device whenever it's
 * known: at sign-in, when a refresh brings another device's choice, and at
 * once when it's saved here. An account with none leaves the device's alone.
 */
export const useSavedLanguage = (userId: string) => {
  const { language } = useCachedSettings(userId);
  useEffect(() => {
    if (language) void chooseLanguage(language);
  }, [language]);
};
