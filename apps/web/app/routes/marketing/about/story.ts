import type { Language } from "@caretook/data/language";

/**
 * The founders' story's opening sentence in each language: the first paragraph
 * of About's `who` section, and what Home's story section quotes. The founders'
 * own words: change them only on the user's word.
 */
export const STORY_OPENING: Record<Language, string> = {
  en: "We're Bo and Tedder, partners in Mars Hill, North Carolina, and we've both been family caregivers.",
  es: "Somos Bo y Tedder, pareja en Mars Hill, Carolina del Norte, y sabemos lo que es cuidar a un familiar.",
};
