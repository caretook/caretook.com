import type { FormEvent } from "react";
import type { ActionResult } from "~/lib/core/api";

import { accountSettings } from "@caretook/data/i18n";
import { useState } from "react";
import { useRevalidator } from "react-router";
import { SaveRow, SettingsCard } from "~/components/settings";
import { Field } from "~/components/ui";
import { updateSessionUser } from "~/lib/auth/session";
import { rpc } from "~/lib/core/rpc";
import { useText } from "~/lib/i18n/useText";
import { saveFailure } from "./saveFailure";

/** The longest name the server takes. */
export const NAME_MAX = 100;

/** What an empty name says, in English (the tests read it; the card says it in the language in use). */
export const NAME_REQUIRED = accountSettings.text.name.required;

/**
 * Your name, as your care groups see it. Saving needs the server (there's no
 * offline queue): on success the header and the cached user show the new name
 * at once; a refusal or no connection says so and keeps the text. The call
 * names the user, so it's refused once the session is someone else's.
 */
export function NameCard({ userId, name }: { userId: string; name: string | null }) {
  const t = useText(accountSettings);
  const [value, setValue] = useState(name ?? "");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ActionResult>();
  const [empty, setEmpty] = useState(false);
  const { revalidate } = useRevalidator();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    setResult(undefined);
    if (!trimmed) {
      setEmpty(true);
      return;
    }
    setBusy(true);
    try {
      const saved = await rpc.me.setName({ name: trimmed }, { context: { forUser: userId } });
      updateSessionUser({ name: saved.name });
      setValue(saved.name);
      setResult({ ok: true });
      await revalidate();
    } catch (e) {
      setResult(saveFailure(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard id="name" title={t("name.title")}>
      <form onSubmit={(e) => void submit(e)} noValidate className="space-y-4">
        <Field
          kind="input"
          label={t("name.label")}
          help={t("seenByGroups")}
          error={empty ? t("name.required") : undefined}
          required
        >
          {(control) => (
            <input
              {...control}
              name="name"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setEmpty(false);
                setResult(undefined);
              }}
              maxLength={NAME_MAX}
              autoComplete="name"
            />
          )}
        </Field>
        <SaveRow busy={busy} result={result} />
      </form>
    </SettingsCard>
  );
}
