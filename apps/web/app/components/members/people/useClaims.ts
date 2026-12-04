import type { EntryPeopleRead, EntryRole, OpenNeed } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";

import { customRoleId, toEntryRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ENTRY_MEMBER_ROLES } from "@caretook/data/schema";
import { useState } from "react";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";
import { useClaimMoves } from "../claim";

/**
 * Taking an open role on an entry, and giving it back: each acts at once, with
 * a toast whose Undo does the other. Focus goes to what takes the pressed
 * control's place (`useClaimMoves`): the chip's ×, or "I'll take it", else
 * the `region` itself (a need unmarked meanwhile).
 *
 * What's on screen (the holder, the words, focus) goes by the role read, and
 * each write by a stored one. Giving back a role read releases every row this
 * user claimed in it; a row a writer put them on with stays, and so do they.
 * It has Undo only when that leaves a stored role they released open again.
 *
 * `write` runs a write of this user's place in a role read (taken, or given
 * back) as one move: what it refuses, or a throw, is the `error`.
 * `acted` once either was pressed (or `act` called).
 */
export function useClaims({
  entryId,
  read: { roles, links, openWithout },
  meId,
  roleWord,
  scope,
  onGone,
}: {
  entryId: string;
  read: Pick<EntryPeopleRead, "roles" | "links" | "openWithout">;
  meId: string;
  /** A role's words, for what is said of it. */
  roleWord: (role: EntryRole) => string;
  /** Where focus may move to, past the region (`useClaimMoves`). */
  scope?: string;
  /** The region goes with the focus in it (`useClaimMoves`). */
  onGone?: (region: HTMLElement, role: EntryRole) => void;
}) {
  const t = useText(entryMembersText);
  const [acted, setActed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** This user in the role read, as rendered. */
  const mine = (role: EntryRole) =>
    roles
      .find((r) => r.role === role)
      ?.people.find((person) => person.type === "member" && person.userId === meId);
  /** Their rows in it that they claimed themselves. */
  const claimedRows = (role: EntryRole) => {
    const linkIds = mine(role)?.linkIds ?? [];
    return links.filter(({ id, claimed }) => claimed && linkIds.includes(id));
  };
  const { region, move } = useClaimMoves<EntryRole>({
    shows: (role, claimed) => (claimed ? !!mine(role) : !claimedRows(role).length),
    targets: (role) => [
      ...(mine(role)?.linkIds.map((id) => `[data-people-role=${role}] [data-chip="${id}"] button`) ?? []),
      `[data-open-need=${role}] [data-claim]`,
    ],
    scope,
    onGone,
  });

  /** A refusal shows in the region. An Undo may outlive it (a list dropped the row): then in a toast. */
  const report = (refusal: string | null) => {
    setError(refusal);
    if (refusal && !region.current) toast({ message: refusal });
  };
  const attempt = async (run: () => Promise<ActionResult>): Promise<{ ok: boolean }> => {
    try {
      const res = await run();
      report(res.ok ? null : res.error);
      return res;
    } catch (e) {
      console.error("Couldn't save the change of who's on the entry", e);
      report(t("claim.failed"));
      return { ok: false };
    }
  };
  const write = (role: EntryRole, claimed: boolean, run: () => Promise<ActionResult>) =>
    move(role, claimed, () => attempt(run));
  /** Claim `stored` (one) or release them, as one move of the role they read as. */
  const writeStored = (db: SyncDb, role: EntryRole, stored: readonly EntryRole[], claimed: boolean) =>
    write(role, claimed, async () => {
      for (const one of stored) {
        const res = await (claimed ? claimRole : releaseRole)(db, entryId, one);
        if (!res.ok) return res;
      }
      return { ok: true };
    });
  const claim = async ({ role, stored }: OpenNeed) => {
    const db = getSync();
    setActed(true);
    if (!(await writeStored(db, role, [stored], true))) return;
    toast({
      message: t("claim.claimed", { role: roleWord(role) }),
      undo: () => void writeStored(db, role, [stored], false),
      data: { "data-role-claimed": role },
    });
  };
  const release = async (role: EntryRole) => {
    const db = getSync();
    setActed(true);
    const theirs = claimedRows(role);
    const claimed = new Set(theirs.flatMap((row) => toEntryRole(row.role) ?? []));
    // The built-ins first, in their order, then the group's own.
    const released: EntryRole[] = [
      ...ENTRY_MEMBER_ROLES.filter((one) => claimed.has(one)),
      ...[...claimed].filter((one) => customRoleId(one) !== null),
    ];
    // Worked out from these rows: the rendered ones lag the write.
    const again = openWithout(theirs.map(({ id }) => id)).find((one) => released.includes(one));
    if (!(await writeStored(db, role, released, false))) return;
    toast({
      message: t("claim.released", { role: roleWord(role) }),
      ...(again && { undo: () => void writeStored(db, role, [again], true) }),
      data: { "data-role-released": role },
    });
  };
  return {
    region,
    acted,
    error,
    act: () => setActed(true),
    write,
    claim: (need: OpenNeed) => void claim(need),
    release: (role: EntryRole) => void release(role),
  };
}
