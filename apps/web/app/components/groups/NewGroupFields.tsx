import type { FieldIssue } from "~/lib/core/api";

import { groupPages } from "@caretook/data/i18n";
import { defaultGroupName } from "@caretook/data/schema";
import { useState } from "react";
import { Field } from "~/components/ui";
import { formString } from "~/lib/core/form";
import { useText } from "~/lib/i18n/useText";

// "Who do you care for?": the care recipient's name and preferred name, and
// the group's name (empty: "<preferred or first name>'s care", shown as its
// placeholder). Shared by the New care group sheet and /join/:code.

const INPUT = "input w-full";

export function NewGroupFields({ issues = [] }: { issues?: FieldIssue[] }) {
  const t = useText(groupPages);
  const [recipientName, setRecipientName] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const issue = (path: string) => issues.find((i) => i.path === path)?.message;
  // English in every language: the name the server gives the group.
  const placeholder = recipientName.trim() ? defaultGroupName({ recipientName, preferredName }) : "";
  return (
    <div data-new-group-fields="">
      <Field label={t("new.recipient")} required help={t("new.recipientHelp")} error={issue("recipientName")}>
        {(control) => (
          <input
            {...control}
            className={INPUT}
            name="recipientName"
            autoComplete="off"
            maxLength={120}
            required
            value={recipientName}
            onChange={(e) => setRecipientName(e.target.value)}
          />
        )}
      </Field>
      <Field label={t("new.preferred")} help={t("new.preferredHelp")} error={issue("preferredName")}>
        {(control) => (
          <input
            {...control}
            className={INPUT}
            name="preferredName"
            autoComplete="off"
            maxLength={120}
            value={preferredName}
            onChange={(e) => setPreferredName(e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t("new.name")}
        help={placeholder ? t("new.nameHelpNamed", { name: placeholder }) : t("new.nameHelp")}
        error={issue("groupName")}
      >
        {(control) => (
          <input
            {...control}
            className={INPUT}
            name="groupName"
            autoComplete="off"
            maxLength={120}
            placeholder={placeholder}
          />
        )}
      </Field>
    </div>
  );
}

/**
 * The form's three fields, for `newCareGroupZSchema`, plus this device's time
 * zone for the recipient. Called from client actions only, so `Intl` is the
 * browser's.
 */
export const newGroupFromForm = (form: FormData) => ({
  recipientName: formString(form, "recipientName"),
  preferredName: formString(form, "preferredName"),
  groupName: formString(form, "groupName"),
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
});
