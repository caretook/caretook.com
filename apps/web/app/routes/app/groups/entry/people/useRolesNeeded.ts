import type { EntryPerson, EntryRole } from "@caretook/data/domain";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { ActionResult } from "~/lib/core/api";
import type { EntryNeedRow } from "~/lib/timeline/entryNeeds.sync";

import { offeredRoles, readRole, toEntryRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useState } from "react";
import { useClaimMoves } from "~/components/members/claim";
import { isLost } from "~/components/members/people/isLost";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { toast } from "~/components/ui";
import { refuse } from "~/lib/core/api";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { linkMember, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { addNeed, needsQuery, removeNeed } from "~/lib/timeline/entryNeeds.sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/** What a change of who's in a role is about: the role and one of their rows (none yet for a new person). */
type MoveKey = `${EntryRole}:${string}`;

/** A question before someone is taken out of a role for good. */
type Confirming = { role: EntryRole; name: string; person: EntryPerson };

/**
 * The roles an event could need, each with whether it's needed, whether that
 * is still open, and who holds it, all by the role read (an event's With is
 * Going); and the writes: marking and unmarking one, putting someone in it,
 * and taking them out of it alone, with Undo. Taking a lost person out asks
 * first (`confirming`) and has no Undo: the server wouldn't take them again.
 *
 * Focus follows each write (`useClaimMoves`): to the chip's × once someone is
 * in, and once they're out to "Fill it", another's ×, or the checkbox.
 */
export function useRolesNeeded(
  entry: EntryOfPeople,
  ensureStored: () => Promise<boolean>,
  /** An Undo pressed once the panel is gone was refused: nothing here can say so. */
  onUndoRefused?: (error: string) => void,
) {
  const t = useText(entryMembersText);
  const { rows, roles, needed, open, roleNames, members, meId, nameOf, nameOfMember } = useEntryPeople(
    entry,
    true,
  );
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const report = (res: ActionResult) => {
    setError(res.ok ? null : res.error);
    return res;
  };

  const isOpen = (role: EntryRole) => open.some((need) => need.role === role);
  const peopleIn = (role: EntryRole) => roles.find((r) => r.role === role)?.people ?? [];
  const partsOf = (key: MoveKey) => {
    const at = key.indexOf(":");
    return { role: toEntryRole(key.slice(0, at)), linkId: key.slice(at + 1) };
  };
  const { region, move } = useClaimMoves<MoveKey>({
    shows: (key, there) => {
      const { role, linkId } = partsOf(key);
      if (!role) return true;
      const isIn = linkId ? peopleIn(role).some((p) => p.linkIds.includes(linkId)) : !isOpen(role);
      return isIn === there;
    },
    targets: (key) => {
      const { role, linkId } = partsOf(key);
      if (!role) return [];
      const row = `[data-need-role=${role}]`;
      // Someone new is the last chip.
      const put = linkId ? `[data-chip="${linkId}"]` : "[data-chip]:last-child";
      return [`${put} button`, "[data-fill-need]", "[data-chip] button", "input[type=checkbox]"].map(
        (target) => `${row} ${target}`,
      );
    },
  });

  const mark = async (role: EntryRole, on: boolean) => {
    if (!(await ensureStored())) return setError(t("need.notSaved"));
    const db = getSync();
    if (on) return void report(await addNeed(db, entry.id, role));
    // Read now: a need that reads as this role may have synced in since the render.
    for (const need of await readRows<EntryNeedRow>(db, needsQuery(entry.id))) {
      const stored = toEntryRole(need.role);
      if (!stored || readRole(entry.kind, stored) !== role) continue;
      const res = await removeNeed(db, entry.id, stored);
      if (!res.ok) return void report(res);
    }
    // None left to take away is unmarked too.
    setError(null);
  };
  const fill = (role: EntryRole, person: { userId: string } | { name: string }) =>
    void move(`${role}:`, true, async () => {
      if (!(await ensureStored())) return report(refuse(t("add.notSaved")));
      const res = await linkMember(getSync(), entry.id, role, person);
      return report(res.ok ? { ok: true } : res);
    });
  const takeOut = async ({ role, name, person }: Confirming) => {
    const theirs = rows.filter(({ id }) => person.linkIds.includes(id));
    const key: MoveKey = `${role}:${person.linkIds[0] ?? ""}`;
    const done = await move(key, false, async () => report(await unlinkMember(getSync(), person.linkIds)));
    if (!done) return;
    const putBack = () =>
      move(key, true, async () => {
        const res = report(await restoreMember(getSync(), entry.id, theirs));
        if (!res.ok && !region.current) onUndoRefused?.(res.error);
        return res;
      });
    toast({
      message: t("remove.removed", { name }),
      ...(!isLost(person) && { undo: () => void putBack() }),
      data: { "data-person-removed": "" },
    });
  };
  const remove = (removal: Confirming) => {
    if (!isLost(removal.person)) return void takeOut(removal);
    setConfirming(removal);
    setConfirmOpen(true);
  };

  return {
    region,
    roles: offeredRoles(entry).map((role) => ({
      role,
      needed: needed.read.has(role),
      open: isOpen(role),
      people: peopleIn(role),
    })),
    roleNames,
    members,
    meId,
    nameOf,
    nameOfMember,
    error,
    mark,
    fill,
    remove,
    confirming,
    confirmOpen,
    confirm: () => {
      setConfirmOpen(false);
      if (confirming) void takeOut(confirming);
    },
    cancel: () => setConfirmOpen(false),
  };
}
