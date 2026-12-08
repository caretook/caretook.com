import type { EntryPeopleRead, EntryRole, OpenNeed } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { SyncDb } from "~/lib/sync";
import type { Filler } from "./fillRole";

import { customRoleId, toEntryRole } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { ENTRY_MEMBER_ROLES } from "@caretook/data/schema";
import { useState } from "react";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";
import { unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { useClaimMoves } from "../claim";
import { fillRole } from "./fillRole";

/** Nothing to save first: the entry is stored. */
const isStored = () => Promise.resolve(true);

/** A move's key: a role this user takes or gives back, or (`+` first) a role a writer fills with someone. */
type MoveKey = EntryRole | `+${EntryRole}`;
const filling = (key: MoveKey): EntryRole | null =>
  key.startsWith("+") ? (key.slice(1) as EntryRole) : null;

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
 * `attempt` runs a write the same way but as no move, for one whose rows may
 * never show on this entry (its focus is the caller's).
 * `acted` once either was pressed (or `act` called).
 *
 * `fill` puts someone else in an open role (writers; `fillRole`, a draft
 * saved first with `ensureStored`), with Undo taking out the row it made;
 * focus goes on to the next "Fill it", or back to the role's once Undo opens
 * it again. When they were in it already (another device put them in first),
 * it made nothing, so its toast says it's done with no Undo: the row stays.
 */
export function useClaims({
  entryId,
  read: { roles, links, open, openWithout },
  meId,
  roleWord,
  scope,
  onGone,
  ensureStored = isStored,
}: {
  entryId: string;
  read: Pick<EntryPeopleRead, "roles" | "links" | "open" | "openWithout">;
  meId: string;
  /** A role's words, for what is said of it. */
  roleWord: (role: EntryRole) => string;
  /** Where focus may move to, past the region (`useClaimMoves`). */
  scope?: string;
  /** The region goes with the focus in it (`useClaimMoves`). */
  onGone?: (region: HTMLElement, role: EntryRole) => void;
  /** Saves a draft before a fill; resolves true once the entry is stored. */
  ensureStored?: () => Promise<boolean>;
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
  const isOpen = (role: EntryRole) => open.some((need) => need.role === role);
  const { region, move } = useClaimMoves<MoveKey>({
    shows: (key, claimed) => {
      const filled = filling(key);
      if (filled) return isOpen(filled) !== claimed;
      return claimed ? !!mine(key as EntryRole) : !claimedRows(key as EntryRole).length;
    },
    targets: (key) => {
      const filled = filling(key);
      if (filled) return [`[data-open-need${isOpen(filled) ? `=${filled}` : ""}] [data-fill-need]`];
      const role = key as EntryRole;
      return [
        ...(mine(role)?.linkIds.map((id) => `[data-people-role=${role}] [data-chip="${id}"] button`) ?? []),
        `[data-open-need=${role}] [data-claim]`,
      ];
    },
    scope,
    ...(onGone && {
      onGone: (at: HTMLElement, key: MoveKey) => onGone(at, filling(key) ?? (key as EntryRole)),
    }),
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
  /** Put `person` (named `name`) in the open role read as `role`, with Undo. */
  const fill = async (role: EntryRole, person: Filler, name: string) => {
    const db = getSync();
    setActed(true);
    // Only a row this fill made is Undo's to take away.
    const made: string[] = [];
    const filled = await move(`+${role}`, true, () =>
      attempt(async () => {
        const res = await fillRole(entryId, role, person, ensureStored, t("add.notSaved"));
        if (res.ok && res.created) made.push(res.id);
        return res;
      }),
    );
    if (!filled) return;
    toast({
      message: t("sheet.needs.filled", { name, role: roleWord(role) }),
      ...(made.length > 0 && {
        undo: () => void move(`+${role}`, false, () => attempt(() => unlinkMember(db, made))),
      }),
      data: { "data-need-filled": role },
    });
  };
  return {
    region,
    acted,
    error,
    act: () => setActed(true),
    write,
    attempt,
    claim: (need: OpenNeed) => void claim(need),
    release: (role: EntryRole) => void release(role),
    fill: (role: EntryRole, person: Filler, name: string) => void fill(role, person, name),
  };
}
