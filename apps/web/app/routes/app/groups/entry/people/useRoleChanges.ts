import type { CustomRole, EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";
import type { Pressed } from "./roleChanges";
import type { NeedsEntry } from "./useRolesNeeded";

import { customRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { groupRoleId, hereOnlyRoleId } from "@caretook/data/schema";
import { useState } from "react";
import { useFillScope } from "~/components/members/people/useFillScope";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { linkMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { addGroupRole, groupRoleFor } from "~/lib/timeline/groupRoles.sync";
import { heldRoles, roleChanges, rolesOffered, rolesPicked } from "./roleChanges";

type People = Pick<
  ReturnType<typeof useEntryPeople>,
  "roles" | "needed" | "groupRoles" | "hiddenRoles" | "roleNames" | "members" | "nameOfMember"
>;

/**
 * A role named here and not stored yet: its role as it will be, its name, and
 * its entry when it's this entry's alone (null when it joins the group's roles).
 */
type Pending = { role: CustomRole; id: string; name: string; entry_id: string | null };

/**
 * Picking what someone does on an entry, written only by `save`: the new roles
 * linked, one by one, then the rows of those taken away unlinked in one write,
 * so they are never off the entry halfway. A draft is saved first. A refused
 * write stops there, stays (`error`), and what was written stays: the next
 * save writes what is left. Someone new starts with the first role picked.
 *
 * The group's own roles are offered too, and any held or needed here; one
 * hidden in the group only if held, needed, or pressed or named here. `name`
 * presses the role a typed name is (a hidden one too, or this entry's own), or
 * a new one, stored by `save` (with the group, or for this entry alone when
 * not kept in the common roles) only if it's still pressed then. The group's
 * roles come from `useEntryPeople`, already narrowed to this entry's
 * (`rolesOnEntry`).
 *
 * On a visit of a repeating event, a save that puts a member in built-in roles
 * asks once for all of them which visits (`useFillScope`; `fillScope` is its
 * dialog); Cancel writes nothing. Unpicking a role is this visit alone.
 *
 * Only what was pressed here is kept over the roles as they are now, so a role
 * given or taken elsewhere meanwhile shows, and isn't undone by the save.
 */
export function useRoleChanges({
  entry,
  who,
  name: whoName,
  people: { roles: byRole, needed, groupRoles, hiddenRoles, roleNames, members, nameOfMember },
  ensureStored,
  onSaved,
}: {
  entry: NeedsEntry;
  who: Someone;
  /** Their name, as the question and its toast say it. */
  name: string;
  people: People;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  onSaved: () => void;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { id: groupId } = useGroup();
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const onEntry = [...byRole, ...[...needed.stored].map((role) => ({ role }))];
  const offeredWith = (pressed: Pressed) =>
    rolesOffered(
      entry,
      { groupRoles, onEntry, hiddenRoles },
      pending.map(({ role }) => role),
      pressed,
    );
  const held = heldRoles(byRole, who);
  const [pressed, setPressed] = useState<Pressed>(
    () =>
      new Map(
        held.size
          ? []
          : offeredWith(new Map())
              .slice(0, 1)
              .map((role) => [role, true]),
      ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offered = offeredWith(pressed);
  const picked = rolesPicked(offered, pressed, held);
  const names = new Map([...roleNames, ...pending.map(({ id, name }) => [id, name] as const)]);

  const roleWord = (role: EntryRole) => roleText(role, names, words);
  const scopes = useFillScope({ entry, members, ensureStored, roleWord, nameOfMember });

  /** The save: `every` are the roles linked for every visit, the rest for this one. */
  const write = async (every: readonly EntryRole[]): Promise<ActionResult> => {
    const { link, unlink } = roleChanges(held, picked);
    if (!link.length && !unlink.length) return { ok: true };
    if (!(await ensureStored())) return { ok: false, error: t("add.notSaved"), issues: [] };
    const db = getSync();
    for (const role of link.filter((one) => !every.includes(one))) {
      const named = pending.find((one) => one.role === role);
      if (named && !groupRoles.some(({ id }) => id === named.id)) {
        const res = await addGroupRole(db, {
          groupId,
          name: named.name,
          ...(named.entry_id && { entryId: named.entry_id }),
        });
        if (!res.ok) return res;
      }
      const res = await linkMember(db, entry.id, role, who);
      if (!res.ok) return res;
    }
    if (every.length && "userId" in who) {
      const res = await scopes.put({ roles: every, userId: who.userId, name: whoName });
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
    /** A role's words, a pending one's name too. */
    roleWord,
    /** The question which visits the roles are for. */
    fillScope: scopes.dialog,
    toggle: (role: EntryRole) => {
      if (!busy) setPressed(new Map(pressed).set(role, !picked.includes(role)));
    },
    /**
     * Presses the role a typed name is: a built-in offered here, one of the
     * group's, this entry's own, or a new one (nothing written): the group's
     * when `common`, else this entry's alone. A name the group or the entry
     * has is that role whatever `common` says. Null when it names a built-in
     * that doesn't fit the entry. A blank name is the caller's to refuse.
     */
    name: (typed: string, common = true): EntryRole | null => {
      const rows = [...groupRoles, ...pending];
      const found = groupRoleFor(
        entry.kind,
        typed,
        rows,
        (role) => roleText(role, undefined, words),
        groupId,
        entry.id,
      );
      if (found.type === "unfitting") return null;
      let role: EntryRole;
      if (found.type === "builtIn") role = found.role;
      else if (found.type === "group") role = customRole(found.row.id);
      else {
        const id = common ? groupRoleId(groupId, found.name) : hereOnlyRoleId(groupId, entry.id, found.name);
        role = customRole(id);
        setPending([...pending, { role, id, name: found.name, entry_id: common ? null : entry.id }]);
      }
      setPressed(new Map(pressed).set(role, true));
      return role;
    },
    save: async () => {
      const every = await scopes.ask(roleChanges(held, picked).link, who, whoName);
      if (!every) return;
      setBusy(true);
      const res = await write(every);
      setBusy(false);
      setError(res.ok ? null : res.error);
      if (res.ok) onSaved();
    },
  };
}
