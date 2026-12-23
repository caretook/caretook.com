import type { EntryRole } from "@caretook/data/domain";
import type { ActionResult } from "~/lib/core/api";
import type { EveryVisitChange, SeriesRoleRow } from "~/lib/appointments/seriesRoles.sync";
import type { MemberRow } from "~/lib/timeline/timeline.sync";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { FillQuestion, NeedScope } from "./NeedScopeDialog";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { toast } from "~/components/ui";
import { refuse } from "~/lib/core/api";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { readRows } from "~/lib/timeline/timeline.sync";

/** A visit's place in a repeating event, as the entry has it. */
export type VisitOfSeries = { id: string; seriesId?: string | null; seriesDetached?: boolean };

/** The every-visit reads and writes, loaded with the first pick: they stay out of the app's first load. */
const everyVisit = () => import("~/lib/appointments/seriesRoles.sync");

/** Runs a write as the caller's move of focus: `on` when it puts someone in, else its Undo. Whether it was stored. */
type Move = (on: boolean, write: () => Promise<ActionResult>) => Promise<boolean>;

/** An every-visit write's answer: a refusal naming who holds the role says so, in words. */
export const sayHolder = (res: ActionResult): ActionResult => {
  const holder = !res.ok && res.issues.find(({ path }) => path === "holder");
  return holder ? refuse(textOf(entryMembersText)("claim.every.holder", { name: holder.message })) : res;
};

/** Someone picked for roles on every visit. */
type Put = { roles: readonly EntryRole[]; userId: string; name: string; move?: Move };

/**
 * Putting someone in a role on a visit of a repeating event, wherever a
 * person is picked (the entry page's Needs someone, the People sheet's Roles
 * needed and a person's roles).
 *
 * `ask` asks which visits (`NeedScopeDialog`, given `dialog`) and answers the
 * roles for every visit (none: this visit alone), or null when it was
 * cancelled. It doesn't ask for a saved person, a group's own role, or an event
 * not on a series: those are this visit alone. A role another member has on
 * every visit is too, and the question says who.
 *
 * `put` writes them (`putOnEveryVisit`, a draft saved first), with one toast
 * and an Undo of the whole. What was written before a refusal stays, with its
 * toast; the refusal is the answer.
 */
export function useFillScope({
  entry,
  members,
  ensureStored,
  roleWord,
  nameOfMember,
}: {
  entry: VisitOfSeries;
  members: readonly MemberRow[];
  ensureStored: () => Promise<boolean>;
  /** A role's name in a sentence (`roleNameOf`). */
  roleWord: (role: EntryRole) => string | null;
  nameOfMember: (userId: string) => string;
}) {
  const t = useText(entryMembersText);
  const [question, setQuestion] = useState<FillQuestion | null>(null);
  const answer = useRef<((scope: NeedScope | null) => void) | null>(null);
  const reply = (scope: NeedScope | null) => {
    setQuestion(null);
    answer.current?.(scope);
    answer.current = null;
  };

  /** Which of `roles` can be for every visit, and who has each now; null, said in a toast, when it can't be read. */
  const readHolders = async (seriesId: string, roles: readonly EntryRole[]) => {
    try {
      const { everyVisitRole, seriesRolesQuery, standingHolders } = await everyVisit();
      const rows = await readRows<SeriesRoleRow>(getSync(), seriesRolesQuery(seriesId));
      return { asked: roles.filter(everyVisitRole), holders: standingHolders(rows, members) };
    } catch (e) {
      console.error("Couldn't read who has the role on every visit", e);
      toast({ message: t("claim.failed") });
      return null;
    }
  };
  const ask = async (
    roles: readonly EntryRole[],
    person: AssignPick | { name: string },
    name: string,
  ): Promise<readonly EntryRole[] | null> => {
    const { seriesId, seriesDetached } = entry;
    if (!seriesId || seriesDetached || !("userId" in person)) return [];
    const read = await readHolders(seriesId, roles);
    if (!read) return null;
    const { asked, holders } = read;
    if (!asked.length) return [];
    const other = (role: EntryRole) => {
      const holder = holders.get(role);
      return holder && holder !== person.userId.toLowerCase() ? holder : null;
    };
    const free = asked.filter((role) => !other(role));
    const held = asked.flatMap((role) => {
      const holder = other(role);
      return holder ? [{ role: roleWord(role), holder: nameOfMember(holder) }] : [];
    });
    const scope = await new Promise<NeedScope | null>((resolve) => {
      answer.current?.(null);
      answer.current = resolve;
      setQuestion({ name, held, every: free.length > 0 });
    });
    return scope === null ? null : scope === "every" ? free : [];
  };

  /** Without a move, an Undo's refusal has nowhere to show but a toast. */
  const plain: Move = async (on, write) => {
    const res = await write();
    if (!res.ok && !on) toast({ message: res.error });
    return res.ok;
  };
  const put = async ({ roles, userId, name, move = plain }: Put): Promise<ActionResult> => {
    const { putOnEveryVisit, undoEveryVisit } = await everyVisit();
    const db = getSync();
    const done: { role: EntryRole; change: EveryVisitChange }[] = [];
    let count = 0;
    let kept = 0;
    const holders = new Set<string>();
    let result: ActionResult = { ok: true };
    await move(true, async () => {
      if (!(await ensureStored())) return (result = refuse(t("add.notSaved")));
      for (const role of roles) {
        const res = await putOnEveryVisit(db, entry.id, role, userId);
        if (!res.ok) return (result = sayHolder(res));
        done.push({ role, change: res.change });
        count = Math.max(count, res.taken);
        kept += res.held.count;
        for (const holder of res.held.names) holders.add(holder);
      }
      return result;
    });
    if (!done.length) return result;
    const [holder, ...more] = holders;
    const named = done.flatMap(({ role }) => roleWord(role) ?? []);
    const said = { count, name, roles: named.join(", ") };
    const on = named.length ? "fill.every" : "noRole";
    toast({
      message: !kept
        ? t(`${on}.put`, said)
        : holder && !more.length
          ? t(`${on}.putHeld`, { ...said, holder, held: String(kept) })
          : t(`${on}.putHeldOthers`, { ...said, held: String(kept) }),
      undo: () =>
        void move(false, async () => {
          for (const { change } of [...done].reverse()) {
            const res = sayHolder(await undoEveryVisit(db, change));
            if (!res.ok) return res;
          }
          return { ok: true };
        }),
      data: { "data-every-visit": "put" },
    });
    return result;
  };

  return {
    ask,
    put,
    /** The question's `NeedScopeDialog`. */
    dialog: {
      open: !!question,
      asks: "fill" as const,
      ...(question && { fill: question }),
      onChoose: (scope: NeedScope) => reply(scope),
      onClose: () => reply(null),
    },
  };
}
