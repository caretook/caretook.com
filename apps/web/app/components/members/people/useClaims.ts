import type { EntryPeople } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";
import type { EntryMemberRow } from "~/lib/timeline/entryMembers.sync";
import type { OpenNeed } from "./useEntryPeople";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ENTRY_MEMBER_ROLES } from "@caretook/data/schema";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";
import { useClaimMoves } from "../claim";

/**
 * Taking an open role on an entry, and giving it back: each acts at once, with
 * a toast whose Undo does the other. Focus goes to what takes the pressed
 * control's place (`useClaimMoves`): the chip's ×, or "I'll take it", else
 * Add, else the `region` itself (a need unmarked meanwhile).
 *
 * What's on screen (the holder, the words, focus) goes by the role read, and
 * each write by a stored one. Giving back a role read releases every row this
 * user claimed in it; a row a writer put them on with stays, and so do they.
 * It has Undo only when that leaves a stored role they released open again.
 */
export function useClaims({
  entryId,
  roles,
  rows,
  openWithout,
  meId,
  report,
}: {
  entryId: string;
  roles: readonly EntryPeople[];
  rows: readonly EntryMemberRow[];
  /** The stored needs nobody would fill, less these rows. */
  openWithout: (linkIds: readonly string[]) => readonly EntryMemberRole[];
  meId: string;
  report: (res: { ok: boolean; error?: string }) => void;
}) {
  const t = useText(entryMembersText);

  /** This user in the role read, as rendered. */
  const mine = (role: EntryMemberRole) =>
    roles
      .find((r) => r.role === role)
      ?.people.find((person) => person.type === "member" && person.userId === meId);
  /** Their rows in it that they claimed themselves. */
  const claimedRows = (role: EntryMemberRole) => {
    const linkIds = mine(role)?.linkIds ?? [];
    return rows.filter((row) => row.claimed === 1 && linkIds.includes(row.id));
  };
  const { region, move } = useClaimMoves<EntryMemberRole>({
    shows: (role, claimed) => (claimed ? !!mine(role) : !claimedRows(role).length),
    targets: (role) => [
      ...(mine(role)?.linkIds.map((id) => `[data-people-role=${role}] [data-chip="${id}"] button`) ?? []),
      `[data-open-need=${role}] [data-claim]`,
      "[data-add-person]",
    ],
  });

  /** Claim `stored` (one) or release them, as one move of the role they read as. */
  const write = (db: SyncDb, role: EntryMemberRole, stored: readonly EntryMemberRole[], claimed: boolean) =>
    move(role, claimed, async () => {
      let res: ActionResult = { ok: true };
      for (const one of stored) {
        res = await (claimed ? claimRole : releaseRole)(db, entryId, one);
        if (!res.ok) break;
      }
      report(res);
      return res;
    });
  const claim = async ({ role, stored }: OpenNeed) => {
    const db = getSync();
    if (!(await write(db, role, [stored], true))) return;
    toast({
      message: t("claim.claimed", { role: t(`roles.${role}`) }),
      undo: () => void write(db, role, [stored], false),
      data: { "data-role-claimed": role },
    });
  };
  const release = async (role: EntryMemberRole) => {
    const db = getSync();
    const theirs = claimedRows(role);
    const released = ENTRY_MEMBER_ROLES.filter((one) => theirs.some((row) => row.role === one));
    // Worked out from these rows: the rendered ones lag the write.
    const again = openWithout(theirs.map(({ id }) => id)).find((one) => released.includes(one));
    if (!(await write(db, role, released, false))) return;
    toast({
      message: t("claim.released", { role: t(`roles.${role}`) }),
      ...(again && { undo: () => void write(db, role, [again], true) }),
      data: { "data-role-released": role },
    });
  };
  return {
    region,
    claim: (need: OpenNeed) => void claim(need),
    release: (role: EntryMemberRole) => void release(role),
  };
}
