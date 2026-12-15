import type { QuickEntryCommand } from "@caretook/data/domain";
import type { Words } from "@caretook/data/i18n";

import { ENGLISH, jot } from "@caretook/data/i18n";
import { jumpDayText } from "../../lib/timeline/timelineJump";

// Jot's sentences that read their words from the `jot` catalog. Apart from `quickEntryCopy`, which the
// `/app` layout's Jot button imports: nothing the layout reaches may import this.

/** The full rules, for the box's accessible description. */
export const quickEntryRules = (examples: readonly string[], words: Words = ENGLISH) =>
  words.of(jot)("box.rules", { examples: examples.join("; ") });

/** What a command card names: the page, or the timeline's day. */
export const commandTarget = (command: QuickEntryCommand, words: Words = ENGLISH) =>
  command.kind === "page"
    ? words.of(jot)(`command.pages.${command.page}`)
    : jumpDayText(command.day, words.locale);
