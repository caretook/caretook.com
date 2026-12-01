import type { EntryPeople } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { SyncDb } from "~/lib/sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect, useRef } from "react";
import { toast } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { claimRole, releaseRole } from "~/lib/timeline/entryClaims.sync";

/** A write of this device's user taking a role (`claimed`) or giving it back. */
type Move = { role: EntryMemberRole; claimed: boolean };

/**
 * Taking an open role on an entry, and giving it back: each acts at once, with
 * a toast whose Undo does the other. The control that was pressed goes with
 * the write, so focus moves to the one that takes its place: the chip's ×, or
 * "I'll take it", else Add, else the `region` itself (a need unmarked
 * meanwhile). Focus the user has since moved elsewhere stays there.
 *
 * A write shows in a later render, and Undo may be pressed before that. The
 * rows then already look as Undo leaves them, yet are from before either
 * write. So each write waits in `moves` until rows show it, in order: a role's
 * second is shown only once its first has been.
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
  const moves = useRef<Move[]>([]);

  /** Whether the rendered rows have this user in the role, and by which links. */
  const mine = (role: EntryMemberRole) =>
    roles
      .find((r) => r.role === role)
      ?.people.find((person) => person.type === "member" && person.userId === meId);
  const shows = ({ role, claimed }: Move) => !!mine(role) === claimed;

  /** Drop the writes the rows show; whether there were any. A write shown shows every one before it. */
  const settle = () => {
    let any = false;
    for (;;) {
      const left = moves.current;
      const isNext = ({ role }: Move, i: number) => left.findIndex((move) => move.role === role) === i;
      const last = left.reduce((at, move, i) => (shows(move) && isNext(move, i) ? i : at), -1);
      if (last < 0) return any;
      moves.current = left.slice(last + 1);
      any = true;
    }
  };

  /** Focus what stands for the move now, unless the user has moved focus elsewhere. */
  const focus = ({ role }: Move) => {
    const within = region.current;
    const at = document.activeElement;
    const free = !at || at === document.body || within?.contains(at) || at.closest("[data-toast-region]");
    if (!within || !free) {
      moves.current = [];
      return;
    }
    const chip =
      mine(role)?.linkIds.map((id) => `[data-people-role=${role}] [data-chip="${id}"] button`) ?? [];
    const next = [...chip, `[data-open-need=${role}] [data-claim]`, "[data-add-person]"]
      .map((selector) => within.querySelector<HTMLElement>(selector))
      .find((el) => el !== null);
    const to = next ?? within;
    to.focus({ preventScroll: true });
    if (!moves.current.length) return;
    // Rows still to come may take `to` away (focus then goes to nothing). To another control, it's the user's.
    const left = ({ relatedTarget }: FocusEvent) => {
      if (relatedTarget) moves.current = [];
    };
    to.addEventListener("focusout", left, { once: true });
  };

  // The write shows in a later render, so each one looks.
  const look = useRef<(stored?: Move) => void>(() => undefined);
  useEffect(() => {
    look.current = (stored) => {
      const last = moves.current.at(-1);
      const shown = settle();
      // `stored` on rows that show no write yet, and may never (both in one render): they look right already.
      if (last && shows(last) && (shown || last === stored)) focus(last);
    };
    look.current();
  });

  const write = async (db: SyncDb, role: EntryMemberRole, claimed: boolean) => {
    const move: Move = { role, claimed };
    moves.current.push(move);
    const res = await (claimed ? claimRole : releaseRole)(db, entryId, role);
    report(res);
    if (res.ok) look.current(move);
    else moves.current = moves.current.filter((m) => m !== move);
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
