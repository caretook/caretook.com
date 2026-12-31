// What this install keeps of the phone's answer on age: only whether the app may open, never the age or the group.
// It is the install's, like the theme: a sign-out leaves it, and it goes when the app is removed.

import type { AgeAnswer } from "./ageSignal";

import { readItem, writeItem } from "../auth/storedItem";

const AGE_KEY = "caretook:age-check";

/** `open`: asked, and the app opens without asking again. `stopped`: the phone said under 13. `null`: not settled. */
export type AgeMark = "open" | "stopped" | null;

export const ageMark = (): AgeMark => {
  const kept = readItem(AGE_KEY);
  return kept === "open" || kept === "stopped" ? kept : null;
};

export const keepAgeMark = (mark: AgeMark) => writeItem(AGE_KEY, mark);

/** The mark after an answer. Once stopped, only an answer of 13 or older opens: being offline mustn't undo the stop. */
export const markAfter = (mark: AgeMark, answer: AgeAnswer): AgeMark => {
  if (answer === "under13") return "stopped";
  if (answer === "oldEnough") return "open";
  return answer === "declined" && mark !== "stopped" ? "open" : mark;
};
