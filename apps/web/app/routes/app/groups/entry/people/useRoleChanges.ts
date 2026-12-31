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
import { newPersonToast } from "~/components/members/people/newPersonToast";
import { useFillScope } from "~/components/members/people/useFillScope";
import { toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { feltSave } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addAndAssign } from "~/lib/providers/assignees.sync";
import { getSync } from "~/lib/sync";
import { linkMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleNameOf, roleText } from "~/lib/timeline/entryMembersText";
import { addGroupRole, groupRoleFor } from "~/lib/timeline/groupRoles.sync";
import { heldRoles, roleChanges, rolesOffered, press, rolesPicked } from "./roleChanges";

type People = Pick<
  ReturnType<typeof useEntryPeople>,
  "roles" | "needed" | "groupRoles" | "hiddenRoles" | "roleNames" | "members" | "nameOfMember"
>;

/**
 * A role named here and not stored yet: its role as it will be, its name, and
 * its entry when it's this entry's alone (null when it joins the group's roles).
 */
type Pending = { role: CustomRole; id: string; name: string; entry_id: string | null };

/** A save's answer: who they are now, once it went. */
type Saving = { ok: true; who: Someone } | Extract<ActionResult, { ok: false }>;

/** Someone new, saved here: who they are now, and their rows on the entry. */
type Saved = { person: { id: string; name: string }; ids: readonly string[] };

/** A name typed before, no one saved: never on every visit. */
const isTypedName = (who: Someone): who is { name: string } => "name" in who && !("contactId" in who);

/**
 * Picking what someone does on an entry, written only by `save`: the new roles
 * linked, one by one, then the rows of those taken away unlinked in one write,
 * so they are never off the entry halfway. A draft is saved first. A refused
 * write stops there, stays (`error`), and what was written stays: the next
 * save writes what is left. A new person is saved with their first role, with one
 * Undo of all of it. Someone not on the entry yet starts with the first role picked.
 *
 * The group's own roles are offered too, and any held or needed here; one
 * hidden in the group only if held, needed, or pressed or named here. `name`
 * presses the role a typed name is (a hidden one too, or this entry's own), or
 * a new one, stored by `save` (with the group, or for this entry alone when
 * not kept in the common roles) only if it's still pressed then. The group's
 * roles come from `useEntryPeople`, already narrowed to this entry's
 * (`rolesOnEntry`).
 *
 * On a visit of a repeating event, a save that puts someone in built-in roles
 * asks once for all of them which visits (`useFillScope`; `fillScope` is its
 * dialog); Cancel writes nothing. Unpicking a role is this visit alone.
 *
 * Only what was pressed here is kept over the roles as they are now, so a role
 * given or taken elsewhere meanwhile shows, and isn't undone by the save.
 */
export function useRoleChanges({
  entry,
  who: given,
  name: whoName,
  people: { roles: byRole, needed, groupRoles, hiddenRoles, roleNames, members, nameOfMember },
  ensureStored,
  onSaved,
  onUndoRefused,
}: {
  entry: NeedsEntry;
  who: Someone;
  /** Their name, as the question and its toast say it. */
  name: string;
  people: People;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  /** Saved, as who they are now (someone new has their own id). */
  onSaved: (who: Someone) => void;
  onUndoRefused?: (error: string) => void;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { id: groupId } = useGroup();
  const [pending, setPending] = useState<readonly Pending[]>([]);
  // Someone new, once saved with their first role: what is left to save after a refusal is theirs, not another new person's.
  const [saved, setSaved] = useState<Saved | null>(null);
  const who: Someone = saved ? { contactId: saved.person.id, name: saved.person.name } : given;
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
  const scopes = useFillScope({
    entry,
    members,
    ensureStored,
    roleWord: (role) => roleNameOf(role, names, words),
    nameOfMember,
  });

  /** The save: `every` are the roles linked for every visit, the rest for this one. */
  const write = async (every: readonly EntryRole[]): Promise<Saving> => {
    const { link, unlink } = roleChanges(held, picked);
    if (!link.length && !unlink.length) return { ok: true, who };
    if (!(await ensureStored())) return { ok: false, error: t("add.notSaved"), issues: [] };
    const db = getSync();
    let now = saved;
    const put = async (role: EntryRole) => {
      if (now) {
        const res = await linkMember(db, entry.id, role, { contactId: now.person.id });
        if (res.ok) now = { ...now, ids: [...now.ids, res.id] };
        return res;
      }
      if (!("newPerson" in who)) return linkMember(db, entry.id, role, who);
      const res = await addAndAssign(db, groupId, who.newPerson, (newPerson) =>
        linkMember(db, entry.id, role, { newPerson }),
      );
      if (res.ok) now = { person: res.person, ids: [res.id] };
      return res;
    };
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
      const res = await put(role);
      setSaved(now);
      if (!res.ok) return res;
    }
    // Its toast's Undo takes back a new person's roles here too, and them.
    const said = every.length > 0;
    if (said && !isTypedName(who)) {
      const res = await scopes.put({ roles: every, person: who, name: whoName, saved: now });
      now = res.saved ?? now;
      setSaved(now);
      if (!res.ok) return res;
    }
    const res = await unlinkMember(db, unlink);
    if (res.ok && now && !said)
      newPersonToast(db, now.person, { ids: now.ids }, (undone) => {
        if (!undone.ok) (onUndoRefused ?? ((message) => toast({ message })))(undone.error);
      });
    return res.ok ? { ok: true, who: now ? { contactId: now.person.id, name: now.person.name } : who } : res;
  };

  return {
    offered,
    held,
    picked,
    busy,
    error,
    /** Words typed here and stored nowhere yet: someone new's name, or a new role's that is pressed. */
    unsaved: "newPerson" in who || pending.some(({ role }) => picked.includes(role)),
    /** A role's words, a pending one's name too. */
    roleWord,
    /** The question which visits the roles are for. */
    fillScope: scopes.dialog,
    toggle: (role: EntryRole) => {
      if (!busy) setPressed(press(pressed, role, !picked.includes(role), offered));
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
      setPressed(press(pressed, role, true, offered));
      return role;
    },
    save: async () => {
      const every = await scopes.ask(roleChanges(held, picked).link, who, whoName);
      if (!every) return;
      setBusy(true);
      const res = await write(every);
      setBusy(false);
      setError(res.ok ? null : res.error);
      if (!res.ok) return;
      feltSave("form");
      onSaved(res.who);
    },
  };
}
