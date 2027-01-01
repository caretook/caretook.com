import type { CustomRole, EntryPerson, EntryRole } from "@caretook/data/domain";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { EntryOfPeople } from "~/components/members/people/useEntryPeople";
import type { ActionResult } from "~/lib/core/api";
import type { EntryNeedRow } from "~/lib/timeline/entryNeeds.sync";
import type { NeedScope } from "~/components/members/people/NeedScopeDialog";

import { customRole, isNoRole, offeredRoles, readRole, toEntryRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { groupRoleId, hereOnlyRoleId } from "@caretook/data/schema";
import { useState } from "react";
import { useClaimMoves } from "~/components/members/claim";
import { fillWithUndo } from "~/components/members/people/fillRole";
import { isLost } from "~/components/members/people/isLost";
import { useFillScope } from "~/components/members/people/useFillScope";
import { useEntryPeople } from "~/components/members/people/useEntryPeople";
import { toast, holdSheets } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import {
  everyVisitRole,
  needEveryVisit,
  undoEveryVisit,
  unneedEveryVisit,
} from "~/lib/appointments/seriesRoles.sync";
import { pickName } from "~/lib/care-groups/assignOptions";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleNameOf, roleText, sayRole } from "~/lib/timeline/entryMembersText";
import { addNeed, needsQuery, removeNeed } from "~/lib/timeline/entryNeeds.sync";
import { addGroupRole, groupRoleFor } from "~/lib/timeline/groupRoles.sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/**
 * What a change of who's in a role is about: the role and one of their rows,
 * or (`+` first, as the entry page's) a role filled with someone, whose Undo
 * is the same move.
 */
type MoveKey = `${EntryRole}:${string}` | `+${EntryRole}`;

/** An event the roles are needed on: a repeating event's visit has its series. */
export type NeedsEntry = EntryOfPeople & { seriesId?: string | null; seriesDetached?: boolean };

/** A question before someone is taken out of a role for good. */
type Confirming = { role: EntryRole; name: string; person: EntryPerson };

/**
 * A role named here whose row is being written: its role as it will be, its
 * name, and its entry when it's this entry's alone (null when it joins the group's roles).
 */
type Pending = { role: CustomRole; id: string; name: string; entry_id: string | null };

/**
 * The roles an event could need (the built-ins, the group's own, and any
 * needed here whose row isn't on the device; a hidden one only while it's
 * needed or held), each with whether it's needed,
 * whether that is still open, and who holds it, all by the role read (an
 * event's With is no role); and the writes: marking and unmarking one, putting
 * someone in it, and taking them out of it alone, with Undo. Taking a lost
 * person out asks first (`confirming`) and has no Undo: the server wouldn't
 * take them again. `name` marks the role a typed name is, storing a new one
 * with the group (or for this event alone) first. The group's roles are
 * `useEntryPeople`'s, already narrowed to this event's (`rolesOnEntry`).
 *
 * Focus follows each write (`useClaimMoves`): to the chip's × once someone is
 * in, and once they're out to "Fill it", another's ×, or the checkbox.
 *
 * On a visit of a repeating event (not one changed on its own), ticking or
 * unticking a built-in role asks first (`asking`): only this visit, or every
 * visit (the series' row and each upcoming visit's need, `needEveryVisit`),
 * which says so with Undo of the whole write. A group's own role marks this
 * visit alone, as the server takes only built-in roles on every visit. Putting
 * someone in a role there asks the same (`fillScope`, `useFillScope`).
 */
export function useRolesNeeded(
  entry: NeedsEntry,
  ensureStored: () => Promise<boolean>,
  /** An Undo pressed once the panel is gone was refused: nothing here can say so. */
  onUndoRefused?: (error: string) => void,
) {
  const t = useText(entryMembersText);
  const words = useWords();
  const { id: groupId } = useGroup();
  const { rows, roles, needed, open, groupRoles, hiddenRoles, roleNames, members, nameOf, nameOfMember } =
    useEntryPeople(entry, true);
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const names = new Map([...roleNames, ...pending.map(({ id, name }) => [id, name] as const)]);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [asking, setAsking] = useState<{ role: EntryRole; on: boolean } | null>(null);
  const report = <R extends ActionResult>(res: R) => {
    setError(res.ok ? null : res.error);
    return res;
  };

  const isOpen = (role: EntryRole) => open.some((need) => need.role === role);
  const peopleIn = (role: EntryRole) => roles.find((r) => r.role === role)?.people ?? [];
  const partsOf = (key: MoveKey) => {
    if (key.startsWith("+")) return { role: toEntryRole(key.slice(1)), linkId: "" };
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

  const markHere = async (role: EntryRole, on: boolean) => {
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
  const markEvery = async (role: EntryRole, on: boolean) => {
    if (!(await ensureStored())) return setError(t("need.notSaved"));
    const db = getSync();
    const res = await (on ? needEveryVisit : unneedEveryVisit)(db, entry.id, role);
    if (!report(res).ok || !res.ok) return;
    // An unmark that ended another member's standing claim says so: Undo doesn't take it back.
    const [ended] = res.ended ?? [];
    const roleName = roleNameOf(role, names, words);
    toast({
      message:
        ended === undefined
          ? sayRole(t, on ? "need.everyMarked" : "need.everyUnmarked", roleName)
          : sayRole(t, "need.everyUnmarkedHolder", roleName, { name: ended }),
      undo: () =>
        void holdSheets(undoEveryVisit(db, res.change)).then((undone) => {
          if (undone.ok) return;
          if (region.current) report(undone);
          else onUndoRefused?.(undone.error);
        }),
      data: { "data-every-visit": on ? "marked" : "unmarked" },
    });
  };
  const asksEvery = (role: EntryRole) => !!entry.seriesId && !entry.seriesDetached && everyVisitRole(role);
  /** Ticks or unticks a role: on a series visit asks which visits first. */
  const mark = (role: EntryRole, on: boolean) => {
    if (asksEvery(role)) return setAsking({ role, on });
    void holdSheets(markHere(role, on));
  };
  /**
   * Marks the role a typed name is: a built-in offered here, one of the
   * group's, this event's own, or a new one, stored first (a draft before
   * that): with the group when `common`, else for this event alone. A name
   * the group or the event has is that role whatever `common` says. Null,
   * writing nothing, when it names a built-in that doesn't fit an event.
   */
  const name = (typed: string, common = true): EntryRole | null => {
    const found = groupRoleFor(
      entry.kind,
      typed,
      [...groupRoles, ...pending],
      (role) => roleText(role, undefined, words),
      groupId,
      entry.id,
    );
    // "No role" typed is no role to need.
    if (found.type === "unfitting" || (found.type === "builtIn" && isNoRole(found.role))) return null;
    if (found.type !== "new") {
      const role = found.type === "builtIn" ? found.role : customRole(found.row.id);
      void holdSheets(markHere(role, true));
      return role;
    }
    const id = common ? groupRoleId(groupId, found.name) : hereOnlyRoleId(groupId, entry.id, found.name);
    const named: Pending = { role: customRole(id), id, name: found.name, entry_id: common ? null : entry.id };
    setPending((was) => [...was, named]);
    const store = async () => {
      const stored = await ensureStored();
      const res = stored
        ? await addGroupRole(getSync(), {
            groupId,
            name: named.name,
            ...(named.entry_id && { entryId: named.entry_id }),
          })
        : null;
      if (res?.ok) return markHere(named.role, true);
      // Refused, its row goes. Stored, it stays (the group's row too), so the
      // row never blinks out before the group's rows are read again.
      setError(res ? res.error : t("need.notSaved"));
      setPending((was) => was.filter((one) => one !== named));
    };
    void holdSheets(store());
    return named.role;
  };
  const scopes = useFillScope({
    entry,
    members,
    ensureStored,
    roleWord: (role) => roleNameOf(role, names, words),
    nameOfMember,
  });
  const fillMove = (role: EntryRole) => (claimed: boolean, run: () => Promise<ActionResult>) =>
    move(`+${role}`, claimed, async () => {
      const res = report(await run());
      // An Undo once the panel is gone: nothing here can say so.
      if (!res.ok && !region.current) onUndoRefused?.(res.error);
      return res;
    });
  /** Put `person` in `role`, on this visit or every one, with Undo (as the entry page's Needs someone does). */
  const fill = async (role: EntryRole, person: AssignPick) => {
    const name = pickName(person, nameOfMember);
    const every = await scopes.ask([role], person, name);
    if (!every) return;
    if (every.length) return void (await scopes.put({ roles: every, person, name, move: fillMove(role) }));
    await fillWithUndo({
      groupId,
      entryId: entry.id,
      role,
      person,
      ensureStored,
      notSaved: t("add.notSaved"),
      message: sayRole(t, "sheet.needs.filled", roleNameOf(role, names, words), { name }),
      move: fillMove(role),
    });
  };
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
    roles: offeredRoles(
      entry,
      groupRoles,
      // A hidden role stays offered while someone holds it or it's needed.
      [...roles, ...[...needed.stored].map((role) => ({ role }))],
      pending.map(({ role }) => role),
      hiddenRoles,
    )
      .map((role) => ({
        role,
        needed: needed.read.has(role),
        open: isOpen(role),
        people: peopleIn(role),
      }))
      // No role isn't marked as needed any more; one marked before stays, to fill or take away.
      .filter((one) => !isNoRole(one.role) || one.needed),
    /** A role's name, one being named here too; null for no role. */
    roleWord: (role: EntryRole) => roleNameOf(role, names, words),
    members,
    nameOf,
    error,
    mark,
    /** The scope question's role and whether it's being marked, while it asks. */
    asking,
    choose: (scope: NeedScope) => {
      const current = asking;
      setAsking(null);
      if (current) void holdSheets((scope === "every" ? markEvery : markHere)(current.role, current.on));
    },
    stopAsking: () => setAsking(null),
    name,
    fill: (role: EntryRole, person: AssignPick) => void fill(role, person),
    /** The question which visits someone put in a role is for. */
    fillScope: scopes.dialog,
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
