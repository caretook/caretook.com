import type { EntryRole } from "@caretook/data/domain";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { GROUP_ROLE_LIMITS, roleName } from "@caretook/data/schema";
import { useEffect, useId, useRef, useState } from "react";
import { Field, FormFooter } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * Naming a role, in a step's place: a name and "Add role", which hands the
 * name to `onName` (someone's step presses the role it is; Roles needed
 * stores and ticks it).
 * A blank name can't be added; one too long, or a built-in that doesn't fit
 * the entry, says so and adds nothing. Back leaves everything as it was.
 */
export function NewRole({
  onName,
  onBack,
}: {
  /** Presses the role a name is; null when it doesn't fit the entry. */
  onName: (name: string) => EntryRole | null;
  onBack: () => void;
}) {
  const t = useText(entryMembersText);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const titleId = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const typed = roleName(name);

  return (
    <form
      aria-labelledby={titleId}
      className="space-y-3"
      data-new-role=""
      onSubmit={(e) => {
        e.preventDefault();
        if (!typed) return;
        if (typed.length > GROUP_ROLE_LIMITS.name)
          return setError(t("sheet.newRole.tooLong", { max: String(GROUP_ROLE_LIMITS.name) }));
        if (!onName(typed)) setError(t("sheet.newRole.unfitting", { name: typed }));
      }}
    >
      <p id={titleId} className="text-muted text-sm">
        {t("sheet.newRole.title")}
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
      <FormFooter
        submitLabel={t("sheet.newRole.add")}
        submitDisabled={!typed}
        cancel={{ label: t("sheet.roles.back"), onCancel: onBack }}
      />
    </form>
  );
}
