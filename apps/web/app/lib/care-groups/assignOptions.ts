import type { Words } from "@caretook/data/i18n";
import type { ProviderPhone, ProviderType } from "@caretook/data/schema";
import type { ComboBoxSection } from "~/components/ui/combobox";

import { entryMembers, groupPages, labelWords, providerShell } from "@caretook/data/i18n";
import { providerType } from "@caretook/data/labels/providers";
import { role as roleNames } from "@caretook/data/labels/roles";
import { isGroupRoleName } from "@caretook/data/permissions";
import { PROVIDER_LIMITS } from "@caretook/data/schema";
import { activeWords } from "../i18n/useWords";
import { fold, matchesName, memberName } from "./memberOptions";

// The assign box's choices (pure, web:unit tests it): the group's members, me
// first, then the saved people who helped before, newest first, then, with
// text typed, any other saved person it matches. The box itself offers to add
// the typed name as a new person (`mayAdd`).

/** A member as the box lists them. */
export type AssignMember = {
  userId: string;
  name: string | null;
  role?: string | null;
  image?: string | null;
};

/** A saved person of the group, current unless `past`, with when they were last given something (null: never). */
export type AssignPerson = {
  id: string;
  name: string;
  type: ProviderType;
  specialty: string | null;
  phones: ProviderPhone[];
  past?: boolean;
  helpedAt: string | null;
};

/** Who was chosen: a member, a saved person, or a name to save as a new person. */
export type AssignPick = { userId: string } | { contactId: string; name: string } | { newPerson: string };

/** A pick's name as the screen says it: a member's by `nameOfMember`. */
export const pickName = (pick: AssignPick, nameOfMember: (userId: string) => string) => {
  if ("userId" in pick) return nameOfMember(pick.userId);
  return "contactId" in pick ? pick.name : pick.newPerson;
};

/** What a saved person is, in a few words ("Neighbor · not in this group"); `also` tells two of one name apart. */
export const personLine = (
  person: Pick<AssignPerson, "type" | "specialty">,
  words: Words = activeWords(),
  also: string | null = null,
) => {
  const t = words.of(entryMembers);
  const kind =
    person.specialty?.trim() ||
    (person.type === "person" ? null : labelWords({ providerType }, person.type, words));
  const known = [kind, also].filter(Boolean).join(" · ");
  return known ? t("assign.kind", { kind: known }) : t("assign.notInGroup");
};

export const assignSections = (
  {
    members,
    people,
    meId,
    without = [],
    only,
  }: {
    members: readonly AssignMember[];
    /** Newest helper first (`helpedBeforeQuery`). */
    people: readonly AssignPerson[];
    meId: string;
    /** Ids of members and people not to offer (they're in it already). */
    without?: readonly string[];
    /** One kind alone: members, or every saved person whether or not anything is typed. */
    only?: "members" | "people";
  },
  typed: string,
  words: Words = activeWords(),
): ComboBoxSection[] => {
  const t = words.of(entryMembers);
  const names = words.of(groupPages);
  const text = typed.trim();
  const all = !!text || only === "people";
  const shown = (person: { id: string; name: string | null }) =>
    !without.includes(person.id) && (!text || matchesName(person.name ?? "", text));
  const inGroup = members
    .map((m) => ({ ...m, id: m.userId }))
    .filter(shown)
    .sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : (a.name ?? "").localeCompare(b.name ?? "")));
  const found = people.filter(shown);
  // Two of one name (a saved person and anyone else): each also shows a number.
  const count = new Map<string, number>();
  for (const { name } of [...members, ...people])
    count.set(fold(name ?? ""), (count.get(fold(name ?? "")) ?? 0) + 1);
  const option = (p: AssignPerson) => ({
    id: p.id,
    label: p.name,
    description: personLine(
      p,
      words,
      [p.past && words.of(providerShell)("past"), count.get(fold(p.name))! > 1 && p.phones[0]?.number]
        .filter(Boolean)
        .join(" · ") || null,
    ),
  });
  return [
    {
      id: "members",
      heading: t("assign.members"),
      options: inGroup.map((m) => ({
        id: m.id,
        label: memberName(m, meId, names),
        ...(m.role &&
          isGroupRoleName(m.role) && { description: labelWords({ role: roleNames }, m.role, words) }),
      })),
    },
    {
      id: "helped",
      heading: t("assign.helped"),
      options: found.filter((p) => p.helpedAt && !p.past).map(option),
    },
    {
      id: "others",
      heading: t("assign.others"),
      // A past one is here though they helped before: after every current one (the query's order).
      options: all ? found.filter((p) => !p.helpedAt || p.past).map(option) : [],
    },
  ].filter(({ id }) => !only || (id === "members") === (only === "members"));
};

/** Whether the typed text may be saved as a new person: always, once there is any, a known name too. */
export const mayAdd = (typed: string) => !!typed.trim() && typed.trim().length <= PROVIDER_LIMITS.name;
