import { groupHome } from "../core/urls";

export const assistantUrls = {
  /** What you can tell Jot: the cheat sheet, its example lines by kind. */
  jotHelp: (groupId: string) => `${groupHome(groupId)}/jot`,
  /** What you can tell Jot: every word it knows. */
  jotWords: (groupId: string) => `${groupHome(groupId)}/jot/words`,
} as const;
