import type { Language } from "@caretook/data/language";

import { layoutContent, type LayoutContent } from "./content";
import { layoutContentEs } from "./content.es";

/** The frame's words in each language. */
export const FRAME_WORDS: Record<Language, LayoutContent> = { en: layoutContent, es: layoutContentEs };
