import { defineNamespace } from "../namespace";

// Jot (quick entry) and its help pages.
export const jot = defineNamespace("jot", {
  /** A saved line that only repeated what was already there: nothing new was written. */
  alreadyLogged: "Already logged.",
  /** In a language its parser doesn't read, the box saves what's typed as one note, as is. */
  plainBox: {
    placeholder: "Write a note",
    help: "What you write is saved as a note, just as you wrote it.",
  },
});
