import { defineNamespace } from "../namespace";

// Jot's help pages: the cheat sheet and the words (the examples and words themselves are the parser's, in English).
export const jotHelp = defineNamespace("jotHelp", {
  title: "What you can tell {{jot}}",
  back: "Timeline",
  tabsLabel: "{{jot}} help",
  tabs: {
    cheatSheet: "Cheat sheet",
    words: "Words",
  },
  /** To the help site's Jot pages, in English; not shown where Jot is a plain box. */
  helpSite: "More about {{jot}} on our help site",
  wordsTitle: "Words {{jot}} knows",
  /** In a language its parser doesn't read, both pages say this instead of the examples and words. */
  plain: {
    title: "A plain note",
    about:
      "{{jot}} saves what you write as a note, just as you wrote it. It has no example lines or word list for this language.",
  },
});
