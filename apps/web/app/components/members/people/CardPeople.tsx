import type { EntryPeopleRead, EntryRole } from "@caretook/data/domain";
import type { RoleNames } from "~/lib/timeline/entryMembersText";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { isNoRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Menu, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleNameOf, sayRole } from "~/lib/timeline/entryMembersText";
import { PeopleStack } from "./PeopleStack";
import { useClaims } from "./useClaims";
import { usePeopleNames } from "./usePeopleNames";
import { ClaimControl, useClaimLook } from "../claim";

/**
 * A card's people, on one line: everyone on an event once, by avatar or mark
 * whatever their role (a note's "With 1" counts them), then the one control
 * for the open roles. With one
 * open, it is "<Role> needed · I'll take it" (`ClaimControl`), taking it in
 * one tap; with more, "N needed" opens a menu of them, each with I'll take
 * it. Taken, they show among the people: giving it back is on the
 * entry's page, so the card has no chips or ×. It is right-aligned (the
 * card's end, `RowEnd`): on a narrow card the line wraps between its parts
 * (the stack, the control), still to the right, and never inside one but an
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
  /** Whose people show with no count; a note's say how many. */
  event: boolean;
  /** It goes with the focus in it, after a claim: a list whose filter drops the row moves focus on. */
  onGone?: (region: HTMLElement) => void;
}) {
  const t = useText(entryMembersText);
  const { meId } = usePeopleNames(members);
  const menuLook = useClaimLook(true);
  const words = useWords();
  const roleWord = (role: EntryRole) => roleNameOf(role, roleNames, words);
  const { region, acted, error, claim, release } = useClaims({ entryId, read, meId, roleWord, onGone });
  const { open } = read;
  if (!read.roles.length && !open.length && !acted && !error) return null;

  const summary = read.roles.length > 0 && (
    <PeopleStack
      read={read}
      members={members}
      compact
      avatarsLast
      {...(event ? { count: "roles", needed: false } : { label: t("roles.with") })}
    />
  );
  const [only] = open;

  return (
    <div ref={region} tabIndex={-1} className="min-w-0 outline-none" data-entry-people="">
      <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1 whitespace-nowrap">
        {summary}
        {open.length === 1 && only && (
          <span className="max-w-full shrink-0" data-open-need={only.role}>
            <ClaimControl
              label={roleWord(only.role)}
              open
              mine={null}
              compact
              text={sayRole(t, "claim.one", roleWord(only.role))}
              onClaim={() => claim(only)}
              onRelease={() => release(only.role)}
            />
          </span>
        )}
        {open.length > 1 && (
          <Menu
            variant="outlined"
            size={menuLook.size}
            className={`shrink-0 ${menuLook.className ?? ""}`.trim()}
            placement="bottom start"
            width="md"
            items={open.map((need) => ({
              id: need.role,
              label: isNoRole(need.role) ? t("noRole.one") : sayRole(t, "claim.label", roleWord(need.role)),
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
