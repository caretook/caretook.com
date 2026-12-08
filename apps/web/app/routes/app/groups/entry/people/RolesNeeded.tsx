import type { EntryRole } from "@caretook/data/domain";
import type { NeedsEntry } from "./useRolesNeeded";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { personChip } from "~/components/members/people/personChip";
import { NeedScopeDialog } from "~/components/members/people/NeedScopeDialog";
import { PersonPicker } from "~/components/members/people/PersonPicker";
import { Button, CheckField, ChipList, ConfirmDialog, List, ListRow, Message } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { NewRole } from "./NewRole";
import { useRolesNeeded } from "./useRolesNeeded";

type RolesNeededProps = {
  /** An event still to come. */
  entry: NeedsEntry;
  /** Saves a draft; resolves true once the event is stored. */
  ensureStored: () => Promise<boolean>;
  /** An Undo pressed once this is gone was refused. */
  onUndoRefused?: (error: string) => void;
};

/**
 * The roles an event needs someone in (writers only): a row per role, ticked
 * when it's needed. A ticked row shows at its end who is in the role, each
 * with an × that takes them out of that role alone, and "Fill it" while
 * nobody fills it (a former member doesn't), which opens a picker in its
 * place. Unticking leaves whoever is in the role. Each change saves as it's
 * made, a draft first. "New role" below the list names one in the list's
 * place: Add role stores it with the group, if it's new, and ticks it. On a
 * repeating event's visit, ticking or unticking asks which visits first.
 */
export function RolesNeeded(props: RolesNeededProps) {
  const { canWrite } = useGroup();
  // Unmounted as the role is lost: the role back opens nothing again.
  return canWrite ? <Panel {...props} /> : null;
}

function Panel({ entry, ensureStored, onUndoRefused }: RolesNeededProps) {
  const t = useText(entryMembersText);
  const needs = useRolesNeeded(entry, ensureStored, onUndoRefused);
  const { roleWord } = needs;
  const { region, members, meId, nameOf, nameOfMember, confirming } = needs;
  const [picking, setPicking] = useState<EntryRole | null>(null);
  // Unmarked meanwhile (on another device): marked again, it isn't open.
  if (picking && !needs.roles.some(({ role, needed }) => role === picking && needed)) setPicking(null);
  // Picking or Escape puts focus back on "Fill it" once the picker has gone.
  const refocus = useRef<EntryRole | null>(null);
  useEffect(() => {
    if (picking || !refocus.current) return;
    const row = region.current?.querySelector(`[data-need-role=${refocus.current}]`);
    refocus.current = null;
    const to = row?.querySelector<HTMLElement>("[data-fill-need]") ?? row?.querySelector("input");
    to?.focus();
  }, [picking, region]);
  // Naming a role: the list stays, hidden, and focus comes back to the pill
  // (Back) or the role named, once its row is there.
  const [naming, setNaming] = useState(false);
  const named = useRef<string | null>(null);
  useEffect(() => {
    const to = named.current;
    if (naming || !to) return;
    const el = region.current?.querySelector<HTMLElement>(to);
    if (!el) return;
    named.current = null;
    el.focus();
  });

  return (
    <div ref={region} tabIndex={-1} className="space-y-3 outline-none" data-roles-needed="">
      {naming && (
        <NewRole
          onBack={() => {
            named.current = "[data-new-role-button]";
            setNaming(false);
          }}
          keepable
          onName={(typed, common) => {
            const role = needs.name(typed, common);
            if (role) {
              named.current = `[data-need-role="${role}"] input[type=checkbox]`;
              setNaming(false);
            }
            return role;
          }}
        />
      )}
      {/* Kept under the form, so going back shows it as it was. */}
      <div hidden={naming} className="space-y-3">
        <List label={t("sheet.needs.title")}>
          {needs.roles.map(({ role, needed, open, people }) => {
            const roleName = roleWord(role);
            return (
              <ListRow
                key={role}
                className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
                data-need-role={role}
              >
                <CheckField
                  label={roleName}
                  checked={needed}
                  onChange={(e) => void needs.mark(role, e.target.checked)}
                />
                {needed && people.length > 0 && (
                  <ChipList
                    label={roleName}
                    className="ml-auto justify-end"
                    chips={people.map((person) => {
                      const name = nameOf(person);
                      return {
                        ...personChip(person, name, members),
                        removeLabel: t("remove.label", { name, role: roleName }),
                        onRemove: () => needs.remove({ role, name, person }),
                      };
                    })}
                  />
                )}
                {needed && picking === role ? (
                  <div className="min-w-40 flex-1" data-person-picker={role}>
                    <PersonPicker
                      roleName={roleName}
                      members={members}
                      meId={meId}
                      there={people}
                      nameOfMember={nameOfMember}
                      onPick={(person) => {
                        refocus.current = role;
                        setPicking(null);
                        needs.fill(role, person);
                      }}
                      onClose={(reason) => {
                        refocus.current = reason === "escape" ? role : null;
                        setPicking(null);
                      }}
                    />
                  </div>
                ) : (
                  needed &&
                  open && (
                    <Button
                      variant="ghost"
                      size="sm"
                      shape="pill"
                      className="border-base-300 ml-auto border border-dashed"
                      aria-label={t("sheet.needs.fillLabel", { role: roleName })}
                      onClick={() => setPicking(role)}
                      data-fill-need=""
                    >
                      {t("sheet.needs.fill")}
                    </Button>
                  )
                )}
              </ListRow>
            );
          })}
        </List>
        <Button
          variant="ghost"
          size="sm"
          shape="pill"
          icon={Plus}
          className="border-base-300 border border-dashed"
          onClick={() => setNaming(true)}
          data-new-role-button=""
        >
          {t("sheet.newRole.button")}
        </Button>
      </div>
      {needs.error && <Message tone="error">{needs.error}</Message>}
      <NeedScopeDialog
        open={!!needs.asking}
        asks={needs.asking?.on === false ? "unmark" : "mark"}
        onChoose={needs.choose}
        onClose={needs.stopAsking}
      />
      {confirming && (
        <ConfirmDialog
          open={needs.confirmOpen}
          title={t("remove.confirmTitle", { name: confirming.name, role: roleWord(confirming.role) })}
          message={t("remove.confirmMessage")}
          confirmLabel={t("remove.confirm")}
          onConfirm={needs.confirm}
          onClose={needs.cancel}
        />
      )}
    </div>
  );
}
