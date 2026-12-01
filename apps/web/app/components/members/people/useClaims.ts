import type { EntryPeople } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { SyncDb } from "~/lib/sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect, useRef } from "react";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";

/** Where focus is to go once the write shows: the role's chip (claimed), or its "I'll take it" (released). */
type Pending = { role: EntryMemberRole; claimed: boolean };

/**
 * Taking an open role on an entry, and giving it back: each acts at once, with
 * a toast whose Undo does the other. The control that was pressed goes with
 * the write, so focus moves to the one that takes its place: the chip's ×, or
 * "I'll take it", else Add, else the `region` itself (a need unmarked
 * meanwhile). Focus the user has since moved elsewhere stays there.
 */
export function useClaims({
  entryId,
  roles,
  meId,
  report,
}: {
  entryId: string;
  roles: readonly EntryPeople[];
  meId: string;
  report: (res: { ok: boolean; error?: string }) => void;
}) {
  const t = useText(entryMembersText);
  const region = useRef<HTMLDivElement>(null);
  const pending = useRef<Pending | null>(null);

  // The write shows in a later render, so each one looks.
  useEffect(() => {
    const to = pending.current;
    if (!to) return;
    const people = roles.find(({ role }) => role === to.role)?.people ?? [];
    const me = people.find((person) => person.type === "member" && person.userId === meId);
    if (!!me !== to.claimed) return;
    pending.current = null;
    const within = region.current;
    const at = document.activeElement;
    const free = !at || at === document.body || within?.contains(at) || at.closest("[data-toast-region]");
    if (!within || !free) return;
    const chip = me?.linkIds.map((id) => `[data-people-role=${to.role}] [data-chip="${id}"] button`) ?? [];
    const next = [...chip, `[data-open-need=${to.role}] [data-claim]`, "[data-add-person]"]
      .map((selector) => within.querySelector<HTMLElement>(selector))
      .find((el) => el !== null);
    (next ?? within).focus({ preventScroll: true });
  });

  const write = async (db: SyncDb, role: EntryMemberRole, claimed: boolean) => {
    pending.current = { role, claimed };
    const res = await (claimed ? claimRole : releaseRole)(db, entryId, role);
    report(res);
    if (!res.ok) pending.current = null;
    return res.ok;
  };
  const run = async (role: EntryMemberRole, claimed: boolean) => {
    const db = getSync();
    if (!(await write(db, role, claimed))) return;
    toast({
      message: t(claimed ? "claim.claimed" : "claim.released", { role: t(`roles.${role}`) }),
      undo: () => void write(db, role, !claimed),
      data: { [claimed ? "data-role-claimed" : "data-role-released"]: role },
    });
  };
  return {
    region,
    claim: (role: EntryMemberRole) => void run(role, true),
    release: (role: EntryMemberRole) => void run(role, false),
  };
}
