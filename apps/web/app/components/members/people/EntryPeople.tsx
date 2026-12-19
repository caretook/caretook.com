import type { EntryPerson, EntryRole } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { ListChip } from "~/components/ui";
import type { EntryOfPeople } from "./useEntryPeople";

import { isDefaultRole, offeredRoles } from "@caretook/data/domain";
import { entryMembers as entryMembersText, listWords } from "@caretook/data/i18n";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Button, ChipList, ConfirmDialog, FormRow, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { linkMember, replaceMember, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { roleText } from "~/lib/timeline/entryMembersText";
import { isLost } from "./isLost";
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
 * (`readRole`): an event's With shows as Going. Nothing when there are none.
 *
 * The inline control of the dose and vital sheets (a note's or event's page
 * shows them with `PeopleSummary`, and changes them in its People sheet). It
 * is the exception to "one control per job": those sheets hold Gave, Measured
 * and Assisted, which the People sheet doesn't, and are already a sheet. Writers
 * get an × on each chip, which takes the person off at once ("Removed <name>"
 * with Undo), and "Add a person", at the right of the Gave or Measured row, or
 * of a People row of its own when there is none: a role choice (skipped when
 * the entry has one role), then a picker over the group's members that also
 * takes a typed name, both under that row. Gave and Measured hold one person: they are `SoleRole`s, with
 * Change and Reset in place of the × and of their place in the role choice.
 * Every tap is its own local write. Others see the chips alone. Taking off a
 * former member or a blank name (by ×, Change or Reset) asks first, the
 * exception to "undone, not confirmed": the server only takes current members
 * and real names, so it couldn't be undone.
 */
export function EntryPeople({ entry }: { entry: EntryOfPeople }) {
  const { canWrite } = useGroup();
  const t = useText(entryMembersText);
  const words = useWords();
  const { rows, roles, roleNames, members, meId, nameOf, nameOfMember } = useEntryPeople(entry);
  const roleWord = (role: EntryRole) => roleText(role, roleNames, words);
  const [adding, setAdding] = useState<Adding>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Hidden as the role changes, what was open closes: the role back doesn't open it again.
  if (!canWrite && adding) setAdding(null);
  if (!canWrite && confirmOpen) setConfirmOpen(false);
  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const choiceId = useId();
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
  const add = async (role: EntryMemberRole, person: { userId: string } | { name: string }) => {
    const write = isDefaultRole(role) ? replaceMember : linkMember;
    report(await write(getSync(), entry.id, role, person));
  };
  const namesOf = (people: readonly EntryPerson[]) => listWords(people.map(nameOf), words);
  const remove = async (people: readonly EntryPerson[], undoable: boolean) => {
    const db = getSync();
    const linkIds = people.flatMap((person) => person.linkIds);
    const theirs = rows.filter((row) => linkIds.includes(row.id));
    const res = await unlinkMember(db, linkIds);
    report(res);
    if (!res.ok) return;
    toast({
      message: t("remove.removed", { name: namesOf(people) }),
      ...(undoable && { undo: () => void restoreMember(db, entry.id, theirs).then(report) }),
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
  const change = (
    role: EntryMemberRole,
    people: readonly EntryPerson[],
    person: { userId: string } | { name: string },
  ) => {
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

  const addPerson = canWrite && first && (
    <Button
      ref={addButton}
      variant="outlined"
      size="sm"
      expanded={addable.length > 1 ? adding === "roles" : undefined}
      controls={adding === "roles" ? choiceId : undefined}
      onClick={() => setAdding(adding ? null : addable.length > 1 ? "roles" : first)}
      data-add-person=""
    >
      {t("add.label")}
    </Button>
  );
  // The row that holds "Add a person": Gave's or Measured's, else the People row.
  const host = roles.find(({ role }) => isDefaultRole(role))?.role;
  const adder = canWrite && adding && (
    <>
      {adding === "roles" && <RoleChoice id={choiceId} roles={addable} onPick={setAdding} />}
      {pickingRole && (
        <div className="w-80 max-w-full" data-person-picker={pickingRole}>
          <PersonPicker
            roleName={roleWord(pickingRole)}
            members={members}
            meId={meId}
            there={roles.find(({ role }) => role === pickingRole)?.people ?? []}
            nameOfMember={nameOfMember}
            onPick={(person) => {
              close(true);
              void add(pickingRole, person);
            }}
            onClose={(reason) => close(reason === "escape")}
          />
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4" data-entry-people="">
      {roles.map(({ role, people }) =>
        isDefaultRole(role) ? (
          <Fragment key={role}>
            <SoleRole
              role={role}
              people={people}
              there={people.length === 1 ? people : []}
              members={members}
              meId={meId}
              canChange={canWrite}
              nameOf={nameOf}
              nameOfMember={nameOfMember}
              onPick={(person) => change(role, people, person)}
              onReset={() => askRemove(role, people)}
              extra={role === host && addPerson}
            />
            {role === host && adder}
          </Fragment>
        ) : (
          <div key={role} data-people-role={role}>
            <FormRow title={roleWord(role)}>
              <ChipList label={roleWord(role)} chips={people.map((person) => chipOf(role, person))} />
            </FormRow>
          </div>
        ),
      )}
      {!host && addPerson && (
        <>
          <FormRow title={t("people.title")} none={!roles.length && t("people.none")} control={addPerson} />
          {adder}
        </>
      )}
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
