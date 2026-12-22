import type { EntryPeopleRead, EntryRole } from "@caretook/data/domain";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Menu, Message } from "~/components/ui";
import { useGroupIfAny } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleText } from "~/lib/timeline/entryMembersText";
import { PeopleStack } from "./PeopleStack";
import { useClaims } from "./useClaims";
import { usePeopleNames } from "./usePeopleNames";
import { ClaimControl, useClaimLook } from "../claim";

/** An event's Going and a note's With: the caretakers, apart from the roles. */
const CARETAKER_ROLES: readonly EntryRole[] = ["going", "with"];
const isCaretaker = (role: EntryRole) => CARETAKER_ROLES.includes(role);

/** The people read, keeping only the roles held and open that `keep` takes. */
const partOf = (read: EntryPeopleRead, keep: (role: EntryRole) => boolean): EntryPeopleRead => ({
  ...read,
  roles: read.roles.filter(({ role }) => keep(role)),
  open: read.open.filter(({ role }) => keep(role)),
});

/**
 * A card's people, on one line: the caretakers' count and avatars ("Going 2
 * [avatars]", a note's "With 1"), then on an event the
 * roles' holders' avatars, no words (`PeopleStack`, compact, avatars last as the line is
 * right-aligned), then the one control for the open roles. With one
 * open, it is "<Role> needed · I'll take it" (`ClaimControl`), taking it in
 * one tap; with more, "N needed" opens a menu of them, each with I'll take
 * it. Taken, the role shows only in the counts: giving it back is on the
 * entry's page, so the card has no chips or ×. It is right-aligned (the
 * card's end, `RowEnd`): on a narrow card the line wraps between its parts
 * (each stack, the control), still to the right, and never inside one but an
 * easy role's long button (`useClaimLook`).
 *
 * It runs no query: the caller reads the people (`readEntryPeople`) and the
 * group's members. Nothing when there's no one and nothing open; once a
 * claim was pressed it stays though empty, to hold focus and an error.
 */
export function CardPeople({
  entryId,
  read,
  members,
  roleNames,
  event,
  onGone,
}: {
  entryId: string;
  read: EntryPeopleRead;
  members: readonly MemberRow[];
  /** The names of the group's own roles, for those on the entry. */
  roleNames?: RoleNames;
  /** An event's roles count apart from Going; a note's people are one count. */
  event: boolean;
  /** It goes with the focus in it, after a claim: a list whose filter drops the row moves focus on. */
  onGone?: (region: HTMLElement) => void;
}) {
  const t = useText(entryMembersText);
  const { meId } = usePeopleNames(members);
  const menuLook = useClaimLook(true);
  const easyRole = useGroupIfAny()?.easyRole ?? false;
  const words = useWords();
  const roleWord = (role: EntryRole) => roleText(role, roleNames, words);
  const { region, acted, error, claim, release } = useClaims({ entryId, read, meId, roleWord, onGone });
  const { open } = read;
  if (!read.roles.length && !open.length && !acted && !error) return null;

  const caretakers = partOf(read, (role) => !event || isCaretaker(role));
  const roles = partOf(read, (role) => !isCaretaker(role));
  const summaries = [
    caretakers.roles.length > 0 && (
      <PeopleStack
        key="caretakers"
        read={caretakers}
        members={members}
        compact
        avatarsLast
        label={roleWord(event ? "going" : "with")}
      />
    ),
    // An easy role's big button wraps to a line of its own, so with no holders there's nothing for a dot to lead to.
    event && (roles.roles.length > 0 || (roles.open.length > 0 && !easyRole)) && (
      <PeopleStack
        key="roles"
        read={roles}
        members={members}
        count="roles"
        compact
        avatarsLast
        needed={false}
      />
    ),
  ].filter(Boolean);
  const [only] = open;

  return (
    <div ref={region} tabIndex={-1} className="min-w-0 outline-none" data-entry-people="">
      <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 whitespace-nowrap">
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-x-1.5 gap-y-1">
          {summaries.map((summary, i) => (
            <span key={i} className="inline-flex items-center gap-1.5">
              {i > 0 && (
                <span aria-hidden="true" className="text-faint text-xs">
                  ·
                </span>
              )}
              {summary}
            </span>
          ))}
        </div>
        {open.length === 1 && only && (
          <span className="max-w-full shrink-0" data-open-need={only.role}>
            <ClaimControl
              label={roleWord(only.role)}
              open
              mine={null}
              compact
              text={t("claim.one", { role: roleWord(only.role) })}
              onClaim={() => claim(only)}
              onRelease={() => release(only.role)}
            />
          </span>
        )}
        {open.length > 1 && (
          <Menu
            variant="primary"
            size={menuLook.size}
            className={`shrink-0 ${menuLook.className ?? ""}`.trim()}
            placement="bottom start"
            width="md"
            items={open.map((need) => ({
              id: need.role,
              label: t("claim.label", { role: roleWord(need.role) }),
              onAction: () => claim(need),
            }))}
            data-claim-menu=""
          >
            {t("stack.needed", { count: open.length })}
          </Menu>
        )}
      </div>
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
