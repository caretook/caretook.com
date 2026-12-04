import type { EntryPeopleRead, EntryPerson, EntryRole } from "@caretook/data/domain";
import type { ListChip } from "~/components/ui";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Badge, ChipList, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { fromEntryMemberLink, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { personChip } from "./personChip";
import { useClaims } from "./useClaims";
import { usePeopleNames } from "./usePeopleNames";
import { ClaimControl } from "../claim";

const NONE_BARE: readonly EntryRole[] = [];

/**
 * The people on a note or event, as everyone reads them: chips grouped by
 * role, no Add, and no × but on one's own claim, since writers change the
 * people in the People sheet. Every role of member also sees "<Role> needed"
 * for each needed role that nobody fills, with "I'll take it" beside it
 * (`ClaimControl`). Whoever took a role, whatever their own, has an × on that
 * chip, which gives back what they took. The region takes focus when the
 * pressed control has nothing in its place. Nothing when there's no one and
 * nothing open.
 *
 * It runs no query: the caller reads the people (`readEntryPeople`) and the
 * group's members, so a list can show one on every row. Give it no roles and
 * none open until those are read.
 *
 * A list imports it from here, not the folder's index, which has the adder.
 * The entry page shows it in parts, one per section (`part`, given only the
 * roles of that section), with the section's own role unnamed (`bare`): its
 * heading says it.
 */
export function PeopleSummary({
  entryId,
  read,
  members,
  roleNames,
  compact = false,
  part,
  bare = NONE_BARE,
  scope,
  whole,
  onGone,
}: {
  entryId: string;
  read: EntryPeopleRead;
  members: readonly MemberRow[];
  /** The names of the group's own roles, for those on the entry. */
  roleNames?: RoleNames;
  /** A list row's size. */
  compact?: boolean;
  /** Which part of the entry page's people this is (`data-entry-people`). */
  part?: string;
  /** Roles whose chips show without the role's name before them. */
  bare?: readonly EntryRole[];
  /** Focus after a claim may go past it, in this ancestor (a selector): the entry page's other section. */
  scope?: string;
  /** All the entry's people, when this shows a part: a claim shows in another part, and is seen there. */
  whole?: EntryPeopleRead;
  /** It goes with the focus in it, after a claim or giving one back: a list whose filter drops the row moves focus on. */
  onGone?: (region: HTMLElement, role: EntryRole) => void;
}) {
  const { canWrite } = useGroup();
  const t = useText(entryMembersText);
  const { meId, nameOf } = usePeopleNames(members);
  const words = useWords();
  const roleWord = (role: EntryRole) => roleText(role, roleNames, words);
  const { region, acted, error, act, write, claim, release } = useClaims({
    entryId,
    read: whole ?? read,
    meId,
    roleWord,
    scope,
    onGone,
  });
  const { roles, open, links, needed } = read;
  // Once used, it stays though empty, to hold focus and an error.
  if (!roles.length && !open.length && !acted && !error) return null;

  /** Their rows, if they're this member, that they claimed themselves. */
  const ownClaims = (person: EntryPerson) =>
    person.type === "member" && person.userId === meId
      ? links.filter(({ id, claimed }) => claimed && person.linkIds.includes(id))
      : [];
  /** Taken off, not released: Undo puts the rows back. */
  const remove = async (role: EntryRole, person: EntryPerson, own: EntryPeopleRead["links"]) => {
    const db = getSync();
    const linkIds = own.map(({ id }) => id);
    if (!(await write(role, false, () => unlinkMember(db, linkIds)))) return;
    const rows = own.map((link) => fromEntryMemberLink(entryId, link));
    toast({
      message: t("remove.removed", { name: nameOf(person) }),
      undo: () => void write(role, true, () => restoreMember(db, entryId, rows)),
      data: { "data-person-removed": "" },
    });
  };
  /** A writer's own claim is removed, not released, where Undo couldn't claim it again. */
  const giveBack = (role: EntryRole, person: EntryPerson) => {
    const own = ownClaims(person);
    if (!canWrite || own.some((link) => needed.stored.has(link.role))) return release(role);
    act();
    // The × pressed goes with the chip, and nothing takes its place.
    region.current?.focus({ preventScroll: true });
    void remove(role, person, own);
  };
  const chipOf = (role: EntryRole, person: EntryPerson): ListChip => {
    const label = nameOf(person);
    return {
      ...personChip(person, label, members),
      ...(ownClaims(person).length > 0 && {
        removeLabel: t("remove.label", { name: label, role: roleWord(role) }),
        onRemove: () => giveBack(role, person),
      }),
    };
  };

  return (
    <div
      ref={region}
      tabIndex={-1}
      className="flex max-w-full flex-wrap items-center gap-1.5 outline-none"
      data-entry-people={part ?? ""}
    >
      {roles.map(({ role, people }) => (
        <div key={role} className="flex flex-wrap items-center gap-1.5" data-people-role={role}>
          {!bare.includes(role) && <span className="text-muted text-sm">{roleWord(role)}</span>}
          <ChipList label={roleWord(role)} chips={people.map((person) => chipOf(role, person))} />
        </div>
      ))}
      {open.map(({ role, stored }) => (
        <div key={role} className="flex flex-wrap items-center gap-1.5" data-open-need={role}>
          <Badge tone="info">{t("need.open", { role: roleWord(role) })}</Badge>
          <ClaimControl
            label={roleWord(role)}
            open
            mine={null}
            compact={compact}
            onClaim={() => claim({ role, stored })}
            onRelease={() => release(role)}
          />
        </div>
      ))}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
