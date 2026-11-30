import { carePeriods } from "@caretook/data/i18n";
import { isCarePeriodType } from "@caretook/data/schema";
import { activeLanguage } from "../i18n/text";
import { activeWords } from "../i18n/useWords";

// Apart from `periodDisplay`, which the /app layout loads: only an event's page offers a period.

/** The entry page's offer: "Start a hospital period?", "Start an emergency room period?". A type this build doesn't know reads as Other. */
export const suggestionText = (type: string, language = activeLanguage()) =>
  activeWords(language).of(carePeriods)(`suggest.${isCarePeriodType(type) ? type : "other"}`);
