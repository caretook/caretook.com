import type { IntervalRule } from "./intervalRule";

import { passText } from "../../../i18n/en/passText";
import { ENGLISH, type Words } from "../../../i18n/words";

// How an interval reads. Apart from the rule (`intervalRule.ts`), which the
// app's startup loads: the words and their catalog load only with the screens.

/** "every 4 hours, from when given", "every hour, from the due time". */
export const intervalText = (
  { everyMinutes, from }: Pick<IntervalRule, "everyMinutes" | "from">,
  words: Words = ENGLISH,
): string => words.of(passText)(from, { count: everyMinutes / 60 });
