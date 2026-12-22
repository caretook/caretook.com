import type { TFunction } from "i18next";
import type { ComboBoxOption } from "~/components/ui/combobox";

import { groupPages } from "@caretook/data/i18n";
import { textOf } from "../i18n/text";

// The member pickers' choices (a todo's assignee, the people on an entry;
// pure, web:unit tests it): "Unassigned" (left out by `EntryPeople`),
// then the group's members whose name matches what's typed (every word, at
// the start of a word, case and accents ignored), me first, then by name.
// A typed name that isn't a member's can be assigned as someone outside the
// group.

export const UNASSIGNED_OPTION = "\u0000unassigned";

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

export const assigneeOptions = (
  members: readonly AssigneeMember[],
  typed: string,
  meId: string,
  t: TFunction<"groupPages"> = textOf(groupPages),
): ComboBoxOption[] => {
  const sorted = [...members].sort((a, b) =>
    a.userId === meId ? -1 : b.userId === meId ? 1 : (a.name ?? "").localeCompare(b.name ?? ""),
  );
  const found = sorted
    .filter((m) => !typed.trim() || matchesName(m.name ?? "", typed))
    .map((m) => ({ id: m.userId, label: memberName(m, meId, t) }));
  return typed.trim() ? found : [{ id: UNASSIGNED_OPTION, label: t("members.unassigned") }, ...found];
};

/** Whether the typed text can be assigned as a name: not empty, and not exactly a member's name. */
export const canAssignName = (members: readonly AssigneeMember[], typed: string) =>
  !!typed.trim() && !members.some((m) => fold(m.name ?? "") === fold(typed));
