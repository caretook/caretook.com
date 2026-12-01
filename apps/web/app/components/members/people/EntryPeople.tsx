import type { EntryPerson } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { ListChip } from "~/components/ui";
import type { EntryOfPeople } from "./useEntryPeople";

import { ENTRY_DEFAULT_ROLES, rolesForEntry } from "@caretook/data/domain";
import { entryMembers as entryMembersText, listWords } from "@caretook/data/i18n";
import { UserPlus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, ChipGroup, ChipList, ConfirmDialog, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { linkMember, replaceMember, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { personChip } from "./personChip";
import { PersonPicker } from "./PersonPicker";
import { SoleRole } from "./SoleRole";
import { useEntryPeople } from "./useEntryPeople";

/** What the adder shows: nothing, the role choice, or the picker for a role. */
type Adding = null | "roles" | EntryMemberRole;

/** A question before someone is taken off for good: who, from which role, and what a yes does. */
type Confirming = { role: EntryMemberRole; people: readonly EntryPerson[]; onConfirm: () => void };

/** A role that holds one person, whom the logger stands in for until someone is chosen. */
const isSole = (role: EntryMemberRole): role is "gave" | "measured" => ENTRY_DEFAULT_ROLES.includes(role);
/** Stored, but the server wouldn't take them again. */
const isLost = ({ type, linkIds }: EntryPerson) =>
  linkIds.length > 0 && (type === "former" || type === "someone");

const STORED = () => Promise.resolve(true);

/**
 * The one control for the people on an entry (its page's With row, the edit
 * sheets): chips grouped by role, each with the person's avatar. Writers also
 * get an × on each chip, which takes the person off at once ("Removed <name>"
 * with Undo), and an icon-only "Add a person": a role choice (skipped when
 * the entry has one role), then a picker over the group's members that also
 * takes a typed name. Gave and Measured hold one person: they are `SoleRole`s,
 * with Change and Reset in place of the × and of their place in the role
 * choice. A draft is saved first (`ensureStored`). Every tap is its own local
 * write. Viewers and the easy roles see the chips alone, and nothing when
 * there are none.
 *
 * Taking off a former member or a blank name (by ×, Change or Reset) asks
 * first, the exception to "undone, not confirmed": the server only takes
 * current members and real names, so it couldn't be undone.
 */
export function EntryPeople({
  entry,
  ensureStored = STORED,
}: {
  entry: EntryOfPeople;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored?: () => Promise<boolean>;
}) {
  const { canWrite } = useGroup();
  const t = useText(entryMembersText);
  const words = useWords();
  const { rows, roles, members, meId, nameOf, nameOfMember } = useEntryPeople(entry);
  const [adding, setAdding] = useState<Adding>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<Confirming | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Hidden as the role changes, what was open closes: the role back doesn't open it again.
  if (!canWrite && adding) setAdding(null);
  if (!canWrite && confirmOpen) setConfirmOpen(false);
  const choiceId = useId();
  const addButton = useRef<HTMLButtonElement>(null);
  // Picking or Escape puts focus back on Add once the picker has gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (adding || !refocus.current) return;
    refocus.current = false;
    addButton.current?.focus();
  }, [adding]);

  const fitting = rolesForEntry(entry);
  const addable = fitting.filter((role) => !isSole(role));
  const [first] = addable;
  if (!fitting.length || (!canWrite && !roles.length)) return null;

  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const close = (focusAdd: boolean) => {
    refocus.current = focusAdd;
    setAdding(null);
  };
  const add = async (role: EntryMemberRole, person: { userId: string } | { name: string }) => {
    if (!(await ensureStored())) return setError(t("add.notSaved"));
    const write = isSole(role) ? replaceMember : linkMember;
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
  const askRemove = (role: EntryMemberRole, people: readonly EntryPerson[]) => {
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

  const chipOf = (role: EntryMemberRole, person: EntryPerson): ListChip => {
    const label = nameOf(person);
    return {
      ...personChip(person, label, members),
      ...(canWrite &&
        person.linkIds.length > 0 && {
          removeLabel: t("remove.label", { name: label, role: t(`roles.${role}`) }),
          onRemove: () => askRemove(role, [person]),
        }),
    };
  };
  const pickingRole = adding === "roles" ? null : adding;

  return (
    <div className="flex max-w-full flex-wrap items-center gap-1.5" data-entry-people="">
      {roles.map(({ role, people }) =>
        isSole(role) ? (
          <SoleRole
            key={role}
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
          />
        ) : (
          <div key={role} className="flex flex-wrap items-center gap-1.5" data-people-role={role}>
            <span className="text-muted text-sm">{t(`roles.${role}`)}</span>
            <ChipList label={t(`roles.${role}`)} chips={people.map((person) => chipOf(role, person))} />
          </div>
        ),
      )}
      {canWrite && first && !pickingRole && (
        <Button
          ref={addButton}
          variant="ghost"
          size="sm"
          shape="round"
          icon={UserPlus}
          label={t("add.label")}
          expanded={addable.length > 1 ? adding === "roles" : undefined}
          controls={adding === "roles" ? choiceId : undefined}
          onClick={() => setAdding(adding ? null : addable.length > 1 ? "roles" : first)}
          data-add-person=""
        />
      )}
      {canWrite && adding === "roles" && (
        <div id={choiceId}>
          <ChipGroup
            label={t("add.roles")}
            actions={addable.map((role) => ({
              id: role,
              label: t(`roles.${role}`),
              onPress: () => setAdding(role),
            }))}
          />
        </div>
      )}
      {canWrite && pickingRole && (
        <div className="w-80 max-w-full" data-person-picker={pickingRole}>
          <PersonPicker
            roleName={t(`roles.${pickingRole}`)}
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
      {error && <Message tone="error">{error}</Message>}
      {confirming && (
        <ConfirmDialog
          open={confirmOpen}
          title={t("remove.confirmTitle", {
            name: namesOf(confirming.people),
            role: t(`roles.${confirming.role}`),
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
