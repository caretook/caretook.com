import type { ActionResult } from "~/lib/core/api";

import { common, profilePages } from "@caretook/data/i18n";
import { useEffect, useReducer, useRef, useState } from "react";
import { PhoneFields } from "~/components/contact";
import { Button, Message } from "~/components/ui";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { useText } from "~/lib/i18n/useText";
import { useOnline } from "~/lib/sync/useOnline";
import { PHONE_INTENT } from "./emergencySheet";

/**
 * On the emergency sheet, the phone fields for a member the group has no
 * number for, opened by picking them in the add box. They save by
 * themselves (`data-sheet-aside`: not the sheet's edit), so the list in hand
 * stays as it is; closing the sheet asks while a number is typed and unsaved. They sit inside the sheet's form, so they are read and sent
 * from here, Enter in a field included.
 */
export function MemberPhoneAdd({
  member,
  userId,
  busy,
  result,
  onCancel,
  onSave,
}: {
  member: { userId: string; name: string };
  /** The user the sheet was shown to, whom the save is for. */
  userId: string;
  busy: boolean;
  result: ActionResult | undefined;
  onCancel: () => void;
  onSave: (form: FormData) => void;
}) {
  const t = useText(profilePages);
  const actions = useText(common);
  const online = useOnline();
  const fields = useRef<HTMLDivElement>(null);
  // Read again after each edit or press here: a row's remove takes its number with it.
  const [looks, look] = useReducer((n: number) => n + 1, 0);
  const [typed, setTyped] = useState(false);
  useEffect(() => {
    const inputs = [...(fields.current?.querySelectorAll<HTMLInputElement>("input[name]") ?? [])];
    setTyped(inputs.some((input) => input.value.trim() !== ""));
  }, [looks]);
  useEffect(() => {
    fields.current?.querySelector<HTMLElement>('input[type="tel"]')?.focus();
  }, []);
  useEffect(() => {
    if (result && !result.ok) fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result]);

  const save = () => {
    if (busy || !online) return;
    const form = new FormData();
    form.set("intent", PHONE_INTENT);
    form.set("userId", member.userId);
    form.set(FOR_USER_FIELD, userId);
    for (const input of fields.current?.querySelectorAll<HTMLInputElement>("input[name]") ?? [])
      form.append(input.name, input.value);
    onSave(form);
  };

  // Enter would send the sheet's form, which these fields are inside of.
  useEffect(() => {
    const el = fields.current;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      save();
    };
    el?.addEventListener("keydown", onKeyDown);
    return () => el?.removeEventListener("keydown", onKeyDown);
  });

  return (
    // Around the aside, whose own drafts the sheet doesn't count.
    <div role="presentation" data-sheet-unsaved={typed ? "" : undefined} onInput={look} onClick={look}>
      <div
        ref={fields}
        role="group"
        aria-label={t("emergency.addPhoneFor", { name: member.name })}
        className="mt-3 space-y-2"
        data-without-phone={member.userId}
        data-sheet-aside=""
      >
        <p className="font-medium">{t("emergency.addPhoneFor", { name: member.name })}</p>
        {/* Enter is this editor's own (below): the label box mustn't submit the sheet's form. */}
        <PhoneFields
          initial={undefined}
          issues={result && !result.ok ? result.issues : []}
          enterSubmits={false}
        />
        <p className="text-muted text-sm">{t("emergency.phoneHelp", { name: member.name })}</p>
        {result && !result.ok && <Message tone="error">{result.error}</Message>}
        <div className="flex gap-2">
          <Button
            size="sm"
            busy={busy}
            busyLabel={actions("actions.saving")}
            disabled={!online}
            onClick={save}
            data-save-phone=""
          >
            {t("emergency.savePhone")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
            {actions("kit.cancel")}
          </Button>
        </div>
      </div>
    </div>
  );
}
