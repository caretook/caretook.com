import type { EntryPeopleRead, EntryPerson } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { ListChip } from "~/components/ui";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Badge, ChipList, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { fromEntryMemberLink, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { personChip } from "./personChip";
import { useClaims } from "./useClaims";
import { usePeopleNames } from "./usePeopleNames";
import { ClaimControl } from "../claim";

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
 */
export function PeopleSummary({
  entryId,
  read,
  members,
  compact = false,
  onGone,
}: {
  entryId: string;
  read: EntryPeopleRead;
  members: readonly MemberRow[];
  /** A list row's size. */
  compact?: boolean;
  /** It goes with the focus in it, after a claim or giving one back: a list whose filter drops the row moves focus on. */
  onGone?: (region: HTMLElement) => void;
}) {
  const { canWrite } = useGroup();
  const t = useText(entryMembersText);
  const { meId, nameOf } = usePeopleNames(members);
  const { region, acted, error, act, write, claim, release } = useClaims({ entryId, read, meId, onGone });
  const { roles, open, links, needed } = read;
  // Once used, it stays though empty, to hold focus and an error.
  if (!roles.length && !open.length && !acted && !error) return null;

  /** Their rows, if they're this member, that they claimed themselves. */
  const ownClaims = (person: EntryPerson) =>
    person.type === "member" && person.userId === meId
      ? links.filter(({ id, claimed }) => claimed && person.linkIds.includes(id))
      : [];
  /** Taken off, not released: Undo puts the rows back. */
  const remove = async (role: EntryMemberRole, person: EntryPerson, own: EntryPeopleRead["links"]) => {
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
  const giveBack = (role: EntryMemberRole, person: EntryPerson) => {
    const own = ownClaims(person);
    if (!canWrite || own.some((link) => needed.stored.has(link.role))) return release(role);
    act();
    // The × pressed goes with the chip, and nothing takes its place.
    region.current?.focus({ preventScroll: true });
    void remove(role, person, own);
  };
  const chipOf = (role: EntryMemberRole, person: EntryPerson): ListChip => {
    const label = nameOf(person);
    return {
      ...personChip(person, label, members),
      ...(ownClaims(person).length > 0 && {
        removeLabel: t("remove.label", { name: label, role: t(`roles.${role}`) }),
        onRemove: () => giveBack(role, person),
      }),
    };
  };

  return (
    <div
      ref={region}
      tabIndex={-1}
      className="flex max-w-full flex-wrap items-center gap-1.5 outline-none"
      data-entry-people=""
    >
      {roles.map(({ role, people }) => (
        <div key={role} className="flex flex-wrap items-center gap-1.5" data-people-role={role}>
          <span className="text-muted text-sm">{t(`roles.${role}`)}</span>
          <ChipList label={t(`roles.${role}`)} chips={people.map((person) => chipOf(role, person))} />
        </div>
      ))}
      {open.map(({ role, stored }) => (
        <div key={role} className="flex flex-wrap items-center gap-1.5" data-open-need={role}>
          <Badge tone="info">{t("need.open", { role: t(`roles.${role}`) })}</Badge>
          <ClaimControl
            label={t(`roles.${role}`)}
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
