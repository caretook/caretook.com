import type { EntryRole } from "@caretook/data/domain";
import type { useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";
import type { NeedsEntry } from "./useRolesNeeded";

import { isNoRole, takesCustomRoles } from "@caretook/data/domain";
import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { NeedScopeDialog } from "~/components/members/people/NeedScopeDialog";
import { Button, ChipGroup, FormFooter, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { sayRole } from "~/lib/timeline/entryMembersText";
import { NewRole } from "./NewRole";
import { useRoleChanges } from "./useRoleChanges";

/**
 * What one person does on an entry: a pressed chip per role, a line for each
 * needed role nobody fills that they would, then Back and Add (Save once
 * they're on it). Nothing is written before that; it needs a role pressed.
 * Writers also have "New role" where the group's own roles fit (an event),
 * which names one in the step's place. Adding a member to a visit of a
 * repeating event asks which visits first.
 */
export function RoleStep({
  entry,
  who,
  name,
  people,
  ensureStored,
  onDone,
  onUndoRefused,
}: {
  entry: NeedsEntry;
  who: Someone;
  /** Their name, as the lines say it. */
  name: string;
  /** The entry's people, read with its needs where those show. */
  people: Pick<
    ReturnType<typeof useEntryPeople>,
    "roles" | "open" | "needed" | "groupRoles" | "hiddenRoles" | "roleNames" | "members" | "nameOfMember"
  >;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  /** Back, or saved. */
  /** Back to the list; `who` they are now, once saved. */
  onDone: (who?: Someone) => void;
  /** The Undo of saving someone new was refused, this step gone. */
  onUndoRefused?: (error: string) => void;
}) {
  const t = useText(entryMembersText);
  const { canWrite } = useGroup();
  const changes = useRoleChanges({ entry, who, name, people, ensureStored, onSaved: onDone, onUndoRefused });
  const { offered, held, picked, busy, roleWord } = changes;
  const chipsId = useId();
  // What opened it is gone from view, and focus with it.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.focus(), []);
  // Naming a role: the step stays, hidden, and focus comes back to the pill
  // (Back) or the role named.
  const [naming, setNaming] = useState(false);
  const refocus = useRef<string | null>(null);
  useEffect(() => {
    if (naming || !refocus.current) return;
    const to = refocus.current;
    refocus.current = null;
    form.current?.querySelector<HTMLElement>(to)?.focus();
  }, [naming]);
  const fills = (role: EntryRole) =>
    picked.includes(role) && !held.has(role) && people.open.some((need) => need.role === role);

  return (
    <>
      {naming && (
        <NewRole
          onBack={() => {
            refocus.current = "[data-new-role-button]";
            setNaming(false);
          }}
          keepable
          onName={(typed, common) => {
            const role = changes.name(typed, common);
            if (role) {
              refocus.current = `[data-role="${role}"]`;
              setNaming(false);
            }
            return role;
          }}
        />
      )}
      <form
        ref={form}
        tabIndex={-1}
        hidden={naming}
        aria-labelledby={chipsId}
        className="space-y-3 outline-none"
        data-role-step=""
        data-sheet-unsaved={changes.unsaved ? "" : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && picked.length) void changes.save();
        }}
      >
        <p id={chipsId} className="text-muted text-sm">
          {t("sheet.roles.pick")}
        </p>
        <ChipGroup
          label={t("sheet.roles.pick")}
          actions={offered.map((role) => ({
            id: role,
            label: roleWord(role),
            pressed: picked.includes(role),
            onPress: () => changes.toggle(role),
            data: { "data-role": role },
          }))}
        />
        {canWrite && takesCustomRoles(entry.kind) && (
          <Button
            variant="ghost"
            size="sm"
            shape="pill"
            icon={Plus}
            className="border-base-300 border border-dashed"
            onClick={() => !busy && setNaming(true)}
            data-new-role-button=""
          >
            {t("sheet.newRole.button")}
          </Button>
        )}
        {offered.map((role) => (
          <Message key={role} data-role-fills={role}>
            {fills(role) && sayRole(t, "sheet.roles.fills", isNoRole(role) ? null : roleWord(role), { name })}
          </Message>
        ))}
        {changes.error && <Message tone="error">{changes.error}</Message>}
        <FormFooter
          submitLabel={t(held.size ? "sheet.roles.save" : "sheet.roles.add")}
          busy={busy}
          submitDisabled={!picked.length}
          // A save under way ends on the step, so its error has somewhere to show.
          cancel={{ label: t("sheet.roles.back"), onCancel: () => !busy && onDone() }}
        />
      </form>
      <NeedScopeDialog {...changes.fillScope} />
    </>
  );
}
