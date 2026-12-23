import type { TFunction } from "i18next";

import { groupPages } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

// How a member's name reads, and how names are compared and searched (pure, web:unit tests it).

export type AssigneeMember = { userId: string; name: string | null };

/** A name as names are compared: case, accents and outer spaces ignored. */
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

/** A member's name on screen (in the language in use unless given its `t`). */
export const memberName = (
  member: AssigneeMember,
  meId: string,
  t: TFunction<"groupPages"> = textOf(groupPages),
) => {
  const name = member.name || t("members.member");
  return member.userId === meId ? t("members.nameYou", { name }) : name;
};

/** Whether every typed word starts a word of the name. */
export const matchesName = (name: string, typed: string) => {
  const words = fold(name).split(/\s+/);
  return fold(typed)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => words.some((word) => word.startsWith(w)));
};
