import type { ActionResult } from "~/lib/core/api";

import { groupSettings } from "@caretook/data/i18n";
import { useFetcher } from "react-router";
import { SaveRow } from "~/components/settings";
import { Field } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";

// The Details page's forms (online, with the role): the group's name. It posts its intent to the route's action, as
// `userId`, the user the page was loaded for.

export function GroupNameForm({ userId, name }: { userId: string; name: string }) {
  const t = useText(groupSettings);
  const fetcher = useFetcher<ActionResult>();
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  return (
    <fetcher.Form method="post" noValidate className="space-y-3">
      <input type="hidden" name="intent" value="renameGroup" />
      <input type="hidden" name={FOR_USER_FIELD} value={userId} />
      <TextField label={t("details.group.name")} name="name" value={name} result={result} maxLength={120} />
      <SaveRow busy={fetcher.state !== "idle"} result={result} />
    </fetcher.Form>
  );
}

/**
 * A labelled input with its own error. It's uncontrolled, and keyed on the
 * saved value: typing is never overwritten, but when the saved value changes
 * (your own save syncing back, or another member's edit) the input takes it.
 */
function TextField({
  label,
  name,
  value,
  result,
  type = "text",
  maxLength,
  help,
}: {
  label: string;
  name: string;
  value: string;
  result: ActionResult | undefined;
  type?: "text" | "date";
  maxLength?: number;
  help?: string;
}) {
  const error =
    result && !result.ok ? result.issues.find((issue) => issue.path === name)?.message : undefined;
  return (
    <Field kind="input" label={label} help={help} error={error}>
      {(control) => (
        <input
          {...control}
          key={value}
          name={name}
          type={type}
          defaultValue={value}
          maxLength={maxLength}
          autoComplete="off"
        />
      )}
    </Field>
  );
}
