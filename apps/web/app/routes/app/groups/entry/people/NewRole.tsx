import type { EntryRole } from "@caretook/data/domain";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { GROUP_ROLE_LIMITS, roleName } from "@caretook/data/schema";
import { useEffect, useId, useRef, useState } from "react";
import { CheckField, Field, FormFooter } from "~/components/ui";
import { feltSave } from "~/lib/core/savedTap";
import { useText } from "~/lib/i18n/useText";

/** What a name comes to: the role it is, null when it doesn't fit the entry, or why it was refused. */
export type Named = EntryRole | null | { refused: string };

/**
 * Naming a role, in a step's place: a name and "Add role", which hands the
 * name to `onName` (someone's step presses the role it is; Roles needed
 * stores and ticks it; the Roles page adds it, or renames one, given its
 * name, a title and "Save").
 * A blank name can't be added; one too long, a built-in that doesn't fit
 * the entry, or one `onName` refuses says so and adds nothing. Back leaves
 * everything as it was.
 *
 * On an entry (`keepable`), "Keep in our common roles", checked to begin
 * with, says whether a new role joins the group's roles or belongs to that
 * entry alone; `onName` gets it beside the name. The Roles page leaves it
 * out: what it adds is always the group's.
 */
export function NewRole({
  onName,
  onBack,
  name: initial = "",
  title,
  submitLabel,
  keepable = false,
}: {
  /**
   * Presses the role a name is, or adds it; null when it doesn't fit the
   * entry. `common`: whether a new one joins the group's roles (always, unless `keepable`).
   */
  onName: (name: string, common: boolean) => Named | Promise<Named>;
  onBack: () => void;
  /** The name it opens with (a rename's). */
  name?: string;
  /** In place of "New role". */
  title?: string;
  /** In place of "Add role". */
  submitLabel?: string;
  /** Shows "Keep in our common roles" (on an entry). */
  keepable?: boolean;
}) {
  const t = useText(entryMembersText);
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const [common, setCommon] = useState(true);
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const typed = roleName(name);
  const [busy, setBusy] = useState(false);
  const answered = (named: Named) => {
    if (named === null) setError(t("sheet.newRole.unfitting", { name: typed }));
    else if (typeof named === "object") setError(named.refused);
  };

  return (
    <form
      aria-labelledby={titleId}
      className="space-y-3"
      data-new-role=""
      data-sheet-unsaved={typed !== roleName(initial) ? "" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        if (!typed || busy) return;
        if (typed.length > GROUP_ROLE_LIMITS.name)
          return setError(t("sheet.newRole.tooLong", { max: String(GROUP_ROLE_LIMITS.name) }));
        const answer = onName(typed, common);
        if (!(answer instanceof Promise)) return answered(answer);
        setBusy(true);
        void answer.then((named) => {
          setBusy(false);
          // Only a name that is stored as it is given (the Roles page's) has a promise to wait for.
          if (typeof named === "string") feltSave("form");
          answered(named);
        });
      }}
    >
      <p id={titleId} className="text-muted text-sm">
        {title ?? t("sheet.newRole.title")}
      </p>
      <Field label={t("sheet.newRole.name")} kind="input" error={error}>
        {(control) => (
          <input
            {...control}
            ref={input}
            type="text"
            autoComplete="off"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(undefined);
            }}
          />
        )}
      </Field>
      {keepable && (
        <CheckField
          label={t("sheet.newRole.keep")}
          checked={common}
          onChange={(e) => setCommon(e.target.checked)}
          data-keep-role=""
        />
      )}
      <FormFooter
        submitLabel={submitLabel ?? t("sheet.newRole.add")}
        submitDisabled={!typed}
        busy={busy}
        cancel={{ label: t("sheet.roles.back"), onCancel: onBack }}
      />
    </form>
  );
}
