import type { EntryRole } from "@caretook/data/domain";
import type { EntryOfPeople, useEntryPeople } from "~/components/members/people/useEntryPeople";
import type { Someone } from "./peopleList";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useEffect, useId, useRef } from "react";
import { ChipGroup, FormFooter, Message } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { roleText } from "~/lib/timeline/entryMembersText";
import { useRoleChanges } from "./useRoleChanges";

/**
 * What one person does on an entry: a pressed chip per role, a line for each
 * needed role nobody fills that they would, then Back and Add (Save once
 * they're on it). Nothing is written before that; it needs a role pressed.
 */
export function RoleStep({
  entry,
  who,
  name,
  people: { roles, open, roleNames },
  ensureStored,
  onDone,
}: {
  entry: EntryOfPeople;
  who: Someone;
  /** Their name, as the lines say it. */
  name: string;
  /** The entry's people, read with its needs where those show. */
  people: Pick<ReturnType<typeof useEntryPeople>, "roles" | "open" | "roleNames">;
  /** Saves a draft; resolves true once the entry is stored. */
  ensureStored: () => Promise<boolean>;
  /** Back, or saved. */
  onDone: () => void;
}) {
  const t = useText(entryMembersText);
  const words = useWords();
  const roleWord = (role: EntryRole) => roleText(role, roleNames, words);
  const changes = useRoleChanges({ entry, who, roles, ensureStored, onSaved: onDone });
  const { offered, held, picked, busy } = changes;
  const chipsId = useId();
  // What opened it is gone from view, and focus with it.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => form.current?.focus(), []);
  const fills = (role: EntryRole) =>
    picked.includes(role) && !held.has(role) && open.some((need) => need.role === role);

  return (
    <form
      ref={form}
      tabIndex={-1}
      aria-labelledby={chipsId}
      className="space-y-3 outline-none"
      data-role-step=""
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
      {offered.map((role) => (
        <Message key={role} data-role-fills={role}>
          {fills(role) && t("sheet.roles.fills", { role: roleWord(role), name })}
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
  );
}
