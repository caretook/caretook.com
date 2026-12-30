import type { EntryPerson } from "@caretook/data/domain";
import type { PassLogDose } from "./PassLogForm";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { EntryMemberRow, EntryPick } from "~/lib/timeline/entryMembers.sync";

import { peopleOf } from "@caretook/data/domain";
import { entryMembers as entryMembersText, listWords } from "@caretook/data/i18n";
import { useState } from "react";
import { isLost } from "~/components/members/people/isLost";
import { newPersonToast } from "~/components/members/people/newPersonToast";
import { SoleRole } from "~/components/members/people/SoleRole";
import { useGroupPeople } from "~/components/members/people/useEntryPeople";
import { ConfirmDialog, Message, toast, holdSheets } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addAndAssign } from "~/lib/providers/assignees.sync";
import { getSync } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import {
  replaceMembers,
  restoreMember,
  roundMembersQuery,
  toEntryMemberLink,
  unlinkMember,
} from "~/lib/timeline/entryMembers.sync";
import { distinctPeople } from "~/lib/timeline/entryMembersText";

const GAVE = "gave";
const NO_ROWS: EntryMemberRow[] = [];

/** A dose of the round: `createdBy` is who logged it. */
export type RoundDose = Pick<PassLogDose, "id" | "details"> & { createdBy: string | null };

/** A question before someone is taken off for good: who, and what a yes does. */
type Confirming = { people: readonly EntryPerson[]; onConfirm: () => void };

/**
 * Who gave a round: one Gave over its given doses (`SoleRole`), showing
 * everyone who gave one. Change puts one person on every given dose, all or
 * none (a new one saved with it, with one Undo of all of it); Reset gives the doses back to their logger, with Undo. Both leave
 * alone a Gave that isn't shown (on a dose now skipped or refused). Taking off
 * a former member, a deleted person or a blank name asks first, as `EntryPeople` does, and can't
 * be undone. Each tap is its own local write, no part of the sheet's form.
 * Nothing shows when no dose was given; those who can't write see names alone.
 */
export function RoundGave({ passLogId, doses }: { passLogId: string; doses: readonly RoundDose[] }) {
  const { id: groupId, canWrite } = useGroup();
  const t = useText(entryMembersText);
  const words = useWords();
  const { members, fresh: membersKnown, meId, nameOf } = useGroupPeople();
  const query = roundMembersQuery(groupId, passLogId);
  const { rows, fresh } = useLiveRows<EntryMemberRow>(query.sql, query.params, NO_ROWS);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const memberIds = new Set(members.map((m) => m.user_id));
  const given = (membersKnown && fresh ? doses : []).flatMap(({ id, details, createdBy }) => {
    const links = rows.filter((row) => row.entry_id === id).map(toEntryMemberLink);
    const entry = { kind: "dose", details, createdBy: createdBy ?? meId };
    const gave = peopleOf(entry, links, memberIds).find(({ role }) => role === GAVE);
    return gave ? [{ id, people: gave.people }] : [];
  });
  const hidden = !given.length;
  // Hidden as the role or the doses change, the question closes for good.
  if ((!canWrite || hidden) && confirmOpen) setConfirmOpen(false);
  if (hidden) return null;

  const people = distinctPeople(given.flatMap((dose) => dose.people));
  const stored = people.filter((person) => person.linkIds.length > 0);
  // Only someone stored on every given dose, and alone, has nothing to be set to.
  const alone = given.every((dose) => dose.people.some((p) => p.linkIds.length > 0)) && people.length === 1;
  const namesOf = (those: readonly EntryPerson[]) => listWords(those.map(nameOf), words);

  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const ask = (question: Confirming) => {
    setConfirming(question);
    setConfirmOpen(true);
  };
  const change = (person: AssignPick) => {
    const ids = given.map((dose) => dose.id);
    const put = (pick: EntryPick) => replaceMembers(getSync(), ids, GAVE, pick);
    const lostIds = people.filter(isLost).flatMap((one) => one.linkIds);
    const write = async () => {
      if (!("newPerson" in person)) return report(await holdSheets(put(person)));
      const db = getSync();
      const res = await holdSheets(
        addAndAssign(db, groupId, person.newPerson, (newPerson) => put({ newPerson })),
      );
      report(res);
      if (!res.ok) return;
      const replaced = res.replaced.filter((row) => !lostIds.includes(row.id));
      newPersonToast(db, res.person, { ids: res.ids, replaced }, report);
    };
    const lost = people.filter(isLost);
    if (lost.length) ask({ people: lost, onConfirm: () => void write() });
    else void write();
  };
  const reset = async (undoable: boolean) => {
    const db = getSync();
    const linkIds = stored.flatMap((person) => person.linkIds);
    const theirs = rows.filter((row) => linkIds.includes(row.id));
    const res = await holdSheets(unlinkMember(db, linkIds));
    report(res);
    if (!res.ok) return;
    const undo = async () => {
      const results = [];
      for (const { id } of given) {
        const back = theirs.filter((row) => row.entry_id === id);
        if (back.length) results.push(await restoreMember(db, id, back));
      }
      report(results.find((r) => !r.ok) ?? { ok: true });
    };
    toast({
      message: t("remove.removed", { name: namesOf(stored) }),
      ...(undoable && { undo: () => void holdSheets(undo()) }),
      data: { "data-person-removed": "" },
    });
  };
  const askReset = () => {
    if (!stored.some(isLost)) return void reset(true);
    ask({ people: stored, onConfirm: () => void reset(false) });
  };

  return (
    <div className="mt-4 space-y-2" data-round-gave="" data-sheet-aside="">
      <SoleRole
        role={GAVE}
        people={people}
        there={alone ? people : []}
        members={members}
        canChange={canWrite}
        nameOf={nameOf}
        onPick={change}
        onReset={askReset}
      />
      {error && <Message tone="error">{error}</Message>}
      {confirming && (
        <ConfirmDialog
          open={confirmOpen}
          title={t("remove.confirmTitle", { name: namesOf(confirming.people), role: t(`roles.${GAVE}`) })}
          message={t("remove.confirmMessage")}
          confirmLabel={t("remove.confirm")}
          onConfirm={() => {
            setConfirmOpen(false);
            confirming.onConfirm();
          }}
          onClose={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}
