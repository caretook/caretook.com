import type { EntryPerson } from "@caretook/data/domain";
import type { EntryMemberRole } from "@caretook/data/schema";
import type { ListChip } from "~/components/ui";
import type { EntryOfPeople } from "./useEntryPeople";

import { ENTRY_DEFAULT_ROLES, rolesForEntry } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { UserPlus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button, ChipGroup, ChipList, ConfirmDialog, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { linkMember, replaceMember, restoreMember, unlinkMember } from "~/lib/timeline/entryMembers.sync";
import { MemberAvatar } from "../MemberAvatar";
import { PersonPicker } from "./PersonPicker";
import { useEntryPeople } from "./useEntryPeople";

/** What the adder shows: nothing, the role choice, or the picker for a role. */
type Adding = null | "roles" | EntryMemberRole;

const STORED = () => Promise.resolve(true);

/**
 * The one control for the people on an entry (its page's With row, the edit
 * sheets): chips grouped by role, each with the person's avatar. Writers also
 * get an × on each chip, which takes the person off at once ("Removed <name>"
 * with Undo), and an icon-only "Add a person": a role choice (skipped when
 * the entry has one role), then a picker over the group's members that also
 * takes a typed name. Gave and Measured hold one person, so choosing replaces
 * theirs; the logger they default to has no ×. A draft is saved first
 * (`ensureStored`). Every tap is its own local write. Viewers and the easy
 * roles see the chips alone, and nothing when there are none.
 *
 * Removing a former member or a blank name asks first, the exception to
 * "undone, not confirmed": the server only takes current members and real
 * names, so it couldn't be undone.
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
  const { rows, roles, members, meId, nameOf, nameOfMember } = useEntryPeople(entry);
  const [adding, setAdding] = useState<Adding>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ role: EntryMemberRole; person: EntryPerson } | null>(null);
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
  const [first] = fitting;
  if (!first || (!canWrite && !roles.length)) return null;

  const report = (res: { ok: boolean; error?: string }) => setError(res.ok ? null : (res.error ?? null));
  const close = (focusAdd: boolean) => {
    refocus.current = focusAdd;
    setAdding(null);
  };
  const add = async (role: EntryMemberRole, person: { userId: string } | { name: string }) => {
    close(true);
    if (!(await ensureStored())) return setError(t("add.notSaved"));
    const write = ENTRY_DEFAULT_ROLES.includes(role) ? replaceMember : linkMember;
    report(await write(getSync(), entry.id, role, person));
  };
  const remove = async (person: EntryPerson, undoable: boolean) => {
    const db = getSync();
    const theirs = rows.filter((row) => person.linkIds.includes(row.id));
    const res = await unlinkMember(db, person.linkIds);
    report(res);
    if (!res.ok) return;
    toast({
      message: t("remove.removed", { name: nameOf(person) }),
      ...(undoable && { undo: () => void restoreMember(db, entry.id, theirs).then(report) }),
      data: { "data-person-removed": "" },
    });
  };
  const askRemove = (role: EntryMemberRole, person: EntryPerson) => {
    if (person.type === "member" || person.type === "name") return void remove(person, true);
    setConfirming({ role, person });
    setConfirmOpen(true);
  };

  const chipOf = (role: EntryMemberRole, person: EntryPerson): ListChip => {
    const userId = "userId" in person ? person.userId : null;
    const member = members.find((m) => m.user_id === userId);
    const label = nameOf(person);
    return {
      id: person.linkIds[0] ?? role,
      label,
      to: null,
      muted: person.type === "former" || person.type === "someone",
      leading: <MemberAvatar userId={userId} name={member?.name ?? label} image={member?.image} size="xs" />,
      ...(canWrite &&
        person.linkIds.length > 0 && {
          removeLabel: t("remove.label", { name: label, role: t(`roles.${role}`) }),
          onRemove: () => askRemove(role, person),
        }),
    };
  };
  const pickingRole = adding === "roles" ? null : adding;

  return (
    <div className="flex max-w-full flex-wrap items-center gap-1.5" data-entry-people="">
      {roles.map(({ role, people }) => (
        <div key={role} className="flex flex-wrap items-center gap-1.5" data-people-role={role}>
          <span className="text-muted text-sm">{t(`roles.${role}`)}</span>
          <ChipList label={t(`roles.${role}`)} chips={people.map((person) => chipOf(role, person))} />
        </div>
      ))}
      {canWrite && !pickingRole && (
        <Button
          ref={addButton}
          variant="ghost"
          size="sm"
          shape="round"
          icon={UserPlus}
          label={t("add.label")}
          expanded={fitting.length > 1 ? adding === "roles" : undefined}
          controls={adding === "roles" ? choiceId : undefined}
          onClick={() => setAdding(adding ? null : fitting.length > 1 ? "roles" : first)}
          data-add-person=""
        />
      )}
      {canWrite && adding === "roles" && (
        <div id={choiceId}>
          <ChipGroup
            label={t("add.roles")}
            actions={fitting.map((role) => ({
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
            onPick={(person) => void add(pickingRole, person)}
            onClose={(reason) => close(reason === "escape")}
          />
        </div>
      )}
      {error && <Message tone="error">{error}</Message>}
      {confirming && (
        <ConfirmDialog
          open={confirmOpen}
          title={t("remove.confirmTitle", {
            name: nameOf(confirming.person),
            role: t(`roles.${confirming.role}`),
          })}
          message={t("remove.confirmMessage")}
          confirmLabel={t("remove.confirm")}
          onConfirm={() => {
            setConfirmOpen(false);
            void remove(confirming.person, false);
          }}
          onClose={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}
