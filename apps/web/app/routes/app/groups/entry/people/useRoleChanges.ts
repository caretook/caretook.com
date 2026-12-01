import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { EntryOfPeople, useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";

import { offeredRoles } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { linkMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { heldRoles, roleChanges } from "./roleChanges";

/**
 * Picking what someone does on an entry, written only by `save`: the new roles
 * linked, one by one, then the rows of those taken away unlinked in one write,
 * so they are never off the entry halfway. A draft is saved first. A refused
 * write stops there, stays (`error`), and what was written stays: the next
 * save writes what is left. Someone new starts with the first role picked.
 *
 * Only what was pressed here is kept over the roles as they are now, so a role
 * given or taken elsewhere meanwhile shows, and isn't undone by the save.
 */
export function useRoleChanges({
  entry,
  who,
  roles: byRole,
  ensureStored,
  onSaved,
}: {
  entry: EntryOfPeople;
  who: Someone;
  roles: ReturnType<typeof useEntryPeople>["roles"];
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  onSaved: () => void;
}) {
  const t = useText(entryMembersText);
  const offered: readonly EntryRole[] = offeredRoles(entry);
  const held = heldRoles(byRole, who);
  const [pressed, setPressed] = useState<ReadonlyMap<EntryRole, boolean>>(
    () => new Map(held.size ? [] : offered.slice(0, 1).map((role) => [role, true])),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = offered.filter((role) => pressed.get(role) ?? held.has(role));

  const write = async (): Promise<ActionResult> => {
    const { link, unlink } = roleChanges(held, picked);
    if (!link.length && !unlink.length) return { ok: true };
    if (!(await ensureStored())) return { ok: false, error: t("add.notSaved"), issues: [] };
    const db = getSync();
    for (const role of link) {
      const res = await linkMember(db, entry.id, role, who);
      if (!res.ok) return res;
    }
    return unlinkMember(db, unlink);
  };

  return {
    offered,
    held,
    picked,
    busy,
    error,
    toggle: (role: EntryRole) => {
      if (!busy) setPressed(new Map(pressed).set(role, !picked.includes(role)));
    },
    save: async () => {
      setBusy(true);
      const res = await write();
      setBusy(false);
      setError(res.ok ? null : res.error);
      if (res.ok) onSaved();
    },
  };
}
