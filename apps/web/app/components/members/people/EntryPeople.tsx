import type { EntryPerson, EntryRole } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { ListChip } from "~/components/ui";
import type { AssignPick } from "~/lib/care-groups/assignOptions";
import type { EntryPick } from "~/lib/timeline/entryMembers.sync";
import type { EntryOfPeople } from "./useEntryPeople";

import { isDefaultRole, offeredRoles } from "@caretook/data/domain";
import { entryMembers as entryMembersText, listWords } from "@caretook/data/i18n";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Button, ChipList, ConfirmDialog, FormRow, Message, toast, holdSheets } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { addAndAssign } from "~/lib/providers/assignees.sync";
import { getSync } from "~/lib/sync";
import { linkMember, replaceMember, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { isLost } from "./isLost";
import { newPersonToast } from "./newPersonToast";
import { personChip } from "./personChip";
import { PersonPicker } from "./PersonPicker";
import { RoleChoice } from "./RoleChoice";
import { SoleRole } from "./SoleRole";
import { useEntryPeople } from "./useEntryPeople";

/** What the adder shows: nothing, the role choice, or the picker for a role. */
type Adding = null | "roles" | EntryMemberRole;

/** A question before someone is taken off for good: who, from which role, and what a yes does. */
type Confirming = { role: EntryRole; people: readonly EntryPerson[]; onConfirm: () => void };

/**
 * The people on an entry: a `FormRow` per role with someone in it, titled with
 * the role (a person in two roles is in both), its chips each with the person's avatar. Every role here is the role read
 * (`readRole`): an event's With is no role, a name alone. Nothing when there are none.
 *
 * The inline control of the dose and vital sheets (a note's or event's page
 * shows them with `PeopleSummary`, and changes them in its People sheet). It
 * is the exception to "one control per job": those sheets hold Gave, Measured
 * and Assisted, which the People sheet doesn't, and are already a sheet. Writers
 * get an × on each chip, which takes the person off at once ("Removed <name>"
 * with Undo), and "Add a person", at the right of the Gave or Measured row, or
 * of a People row of its own when there is none: a role choice (skipped when
 * the entry has one role), then the shared assign box, both under that row; pressed again, it closes them.
 * While one is open its row keeps its place among the others, even as the
 * entry gains or loses its Gave or Measured (another device's change), so
 * nothing typed is lost. The People row waits until the people are read, so
 * "None" never flashes. Gave and Measured hold one person: they are
 * `SoleRole`s, with Change and Reset in place of the × and of their place in
 * the role choice.
 * Every tap is its own local write. Others see the chips alone. Taking off a
 * former member, a deleted person or a blank name (by ×, Change or Reset) asks first, the
 * exception to "undone, not confirmed": the server only takes current members
 * and real names, so it couldn't be undone.
 */
export function EntryPeople({ entry }: { entry: EntryOfPeople }) {
  const { id: groupId, canWrite } = useGroup();
  const t = useText(entryMembersText);
  const words = useWords();
  const { ready, rows, roles, roleNames, members, nameOf } = useEntryPeople(entry);
  const roleWord = (role: EntryRole) => roleText(role, roleNames, words);
  const [adding, setAdding] = useState<Adding>(null);
  // Whether the adder's row came before the other roles as it opened: it stays there until it closes.
  const [openedFirst, setOpenedFirst] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Hidden as the role changes, what was open closes: the role back doesn't open it again.
  if (!canWrite && adding) setAdding(null);
  if (!canWrite && confirmOpen) setConfirmOpen(false);
  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const adderId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  // Picking or Escape puts focus back on Add once the picker has gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (adding || !refocus.current) return;
    refocus.current = false;
    addButton.current?.focus();
  }, [adding]);

  const fitting = offeredRoles(entry);
  const addable = fitting.filter((role) => !isDefaultRole(role));
  const [first] = addable;
  if (!fitting.length || (!canWrite && !roles.length && !error)) return null;

  const close = (focusAdd: boolean) => {
    refocus.current = focusAdd;
    setAdding(null);
  };
  /** Puts them in: Gave and Measured hold one person, so whoever was there is `replaced`. */
  const put = async (person: EntryPick, role: EntryMemberRole) => {
    if (isDefaultRole(role)) return replaceMember(getSync(), entry.id, role, person);
    const res = await linkMember(getSync(), entry.id, role, person);
    return res.ok ? { ...res, replaced: [] } : res;
  };
  const add = async (role: EntryMemberRole, person: AssignPick) => {
    if (!("newPerson" in person)) return report(await holdSheets(put(person, role)));
    const db = getSync();
    const res = await holdSheets(
      addAndAssign(db, groupId, person.newPerson, (newPerson) => put({ newPerson }, role)),
    );
    report(res);
    if (!res.ok) return;
    // Those lost already can't come back.
    const lostIds = roles.flatMap((held) => held.people.filter(isLost).flatMap((one) => one.linkIds));
    const replaced = res.replaced.filter((row) => !lostIds.includes(row.id));
    newPersonToast(db, res.person, { ids: [res.id], replaced }, report);
  };
  const namesOf = (people: readonly EntryPerson[]) => listWords(people.map(nameOf), words);
  const remove = async (people: readonly EntryPerson[], undoable: boolean) => {
    const db = getSync();
    const linkIds = people.flatMap((person) => person.linkIds);
    const theirs = rows.filter((row) => linkIds.includes(row.id));
    const res = await holdSheets(unlinkMember(db, linkIds));
    report(res);
    if (!res.ok) return;
    toast({
      message: t("remove.removed", { name: namesOf(people) }),
      ...(undoable && { undo: () => void holdSheets(restoreMember(db, entry.id, theirs)).then(report) }),
      data: { "data-person-removed": "" },
    });
  };
  const ask = (question: Confirming) => {
    setConfirming(question);
    setConfirmOpen(true);
  };
  const askRemove = (role: EntryRole, people: readonly EntryPerson[]) => {
    if (!people.some(isLost)) return void remove(people, true);
    ask({ role, people, onConfirm: () => void remove(people, false) });
  };
  const change = (role: EntryMemberRole, people: readonly EntryPerson[], person: AssignPick) => {
    const lost = people.filter(isLost);
    if (!lost.length) return void add(role, person);
    ask({ role, people: lost, onConfirm: () => void add(role, person) });
  };

  const chipOf = (role: EntryRole, person: EntryPerson): ListChip => {
    const label = nameOf(person);
    const removable = canWrite && person.linkIds.length > 0;
    return {
      ...personChip(person, label, members),
      ...(removable && {
        removeLabel: t("remove.label", { name: label, role: roleWord(role) }),
        onRemove: () => askRemove(role, [person]),
      }),
    };
  };
  const pickingRole = adding === "roles" ? null : adding;
  // The row that holds "Add a person": Gave's or Measured's, first of the roles, else the People row, last.
  const host = roles.find(({ role }) => isDefaultRole(role));
  const toggleAdder = () => {
    if (adding) return close(true);
    setOpenedFirst(host !== undefined);
    setAdding(addable.length > 1 ? "roles" : (first ?? null));
  };

  const addPerson = canWrite && first && (
    <Button
      ref={addButton}
      variant="outlined"
      size="sm"
      expanded={adding !== null}
      controls={adding ? adderId : undefined}
      // Keeps focus in the open picker, whose blur would close it before the click, which would open it again.
      onMouseDown={(e) => pickingRole && e.preventDefault()}
      onClick={toggleAdder}
      data-add-person=""
    >
      {t("add.label")}
    </Button>
  );
  const soleRow = (role: "gave" | "measured", people: readonly EntryPerson[]) => (
    <SoleRole
      key={role}
      role={role}
      people={people}
      there={people.length === 1 ? people : []}
      members={members}
      canChange={canWrite}
      nameOf={nameOf}
      onPick={(person) => change(role, people, person)}
      onReset={() => askRemove(role, people)}
      extra={addPerson}
    />
  );
  const adder = canWrite && adding && (
    <Fragment key="adder">
      {adding === "roles" && <RoleChoice id={adderId} roles={addable} onPick={setAdding} />}
      {pickingRole && (
        <div id={adderId} className="w-80 max-w-full" data-person-picker={pickingRole}>
          <PersonPicker
            roleName={roleWord(pickingRole)}
            members={members}
            there={roles.find(({ role }) => role === pickingRole)?.people ?? []}
            onPick={(person) => {
              close(true);
              void add(pickingRole, person);
            }}
            onClose={(reason) => close(reason === "escape")}
          />
        </div>
      )}
    </Fragment>
  );
  const hostRow =
    host && isDefaultRole(host.role)
      ? soleRow(host.role, host.people)
      : ready &&
        addPerson && (
          <FormRow
            key="people"
            title={t("people.title")}
            none={!roles.length && t("people.none")}
            control={addPerson}
          />
        );
  const otherRows = roles
    .filter((read) => read !== host)
    .map(({ role, people }) => (
      <div key={role} data-people-role={role}>
        <FormRow title={roleWord(role)}>
          <ChipList label={roleWord(role)} chips={people.map((person) => chipOf(role, person))} />
        </FormRow>
      </div>
    ));
  const hostFirst = adding ? openedFirst : host !== undefined;

  return (
    <div className="space-y-4" data-entry-people="">
      {/* One keyed list: the open adder is never moved in the page, which would blur its field and close it. */}
      {hostFirst ? [hostRow, adder, ...otherRows] : [...otherRows, hostRow, adder]}
      {error && <Message tone="error">{error}</Message>}
      {confirming && (
        <ConfirmDialog
          open={confirmOpen}
          title={t("remove.confirmTitle", {
            name: namesOf(confirming.people),
            role: roleWord(confirming.role),
          })}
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
