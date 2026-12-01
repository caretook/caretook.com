import type { EntryPerson } from "@caretook/data/domain";
import type { MemberRow } from "~/lib/timeline/timeline.sync";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { Button, ChipList } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { personChip } from "./personChip";
import { PersonPicker } from "./PersonPicker";

/**
 * A role that one person holds (Gave, Measured): their chip, with no ×, then
 * for those who may change it a Change button, which opens the picker at
 * once, and Reset, only when a row is stored (it gives the role back to the
 * one who holds it by default). The caller writes, and asks first when it
 * must. Focus goes back to Change when the picker closes, and after Reset.
 */
export function SoleRole({
  role,
  people,
  there,
  members,
  meId,
  canChange,
  nameOf,
  nameOfMember,
  onPick,
  onReset,
}: {
  role: "gave" | "measured";
  /** Who to show: more than one when devices chose apart, or over several records. */
  people: readonly EntryPerson[];
  /** Who the picker leaves out: whoever already holds the role alone. */
  there: readonly EntryPerson[];
  members: readonly MemberRow[];
  meId: string;
  canChange: boolean;
  nameOf: (person: EntryPerson) => string;
  nameOfMember: (userId: string) => string;
  onPick: (person: { userId: string } | { name: string }) => void;
  onReset: () => void;
}) {
  const t = useText(entryMembersText);
  const [picking, setPicking] = useState(false);
  // Closed as the role changes: the role back doesn't open it again.
  if (!canChange && picking) setPicking(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  // Picking or Escape puts focus back on Change once the picker has gone.
  const refocus = useRef(false);
  useEffect(() => {
    if (picking || !refocus.current) return;
    refocus.current = false;
    changeButton.current?.focus();
  }, [picking]);
  const close = (focusChange: boolean) => {
    refocus.current = focusChange;
    setPicking(false);
  };
  const roleName = t(`roles.${role}`);

  return (
    <div className="flex max-w-full flex-wrap items-center gap-1.5" data-people-role={role}>
      <span className="text-muted text-sm">{roleName}</span>
      <ChipList label={roleName} chips={people.map((p) => personChip(p, nameOf(p), members))} />
      {canChange && !picking && (
        <Button
          ref={changeButton}
          variant="ghost"
          size="sm"
          aria-label={t("change.label", { role: roleName })}
          onClick={() => setPicking(true)}
          data-change-person=""
        >
          {t("change.button")}
        </Button>
      )}
      {canChange && !picking && people.some((p) => p.linkIds.length > 0) && (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t("reset.label", { role: roleName })}
          onClick={() => {
            changeButton.current?.focus();
            onReset();
          }}
          data-reset-person=""
        >
          {t("reset.button")}
        </Button>
      )}
      {canChange && picking && (
        <div className="w-80 max-w-full" data-person-picker={role}>
          <PersonPicker
            roleName={roleName}
            members={members}
            meId={meId}
            there={there}
            nameOfMember={nameOfMember}
            onPick={(person) => {
              close(true);
              onPick(person);
            }}
            onClose={(reason) => close(reason === "escape")}
          />
        </div>
      )}
    </div>
  );
}
