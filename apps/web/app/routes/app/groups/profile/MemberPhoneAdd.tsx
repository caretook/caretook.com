import type { ActionResult } from "~/lib/core/api";

import { common, profilePages } from "@caretook/data/i18n";
import { Phone } from "lucide-react";
import { useEffect, useRef } from "react";
import { PhoneFields } from "~/components/contact";
import { Button, Message } from "~/components/ui";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { useText } from "~/lib/i18n/useText";
import { useOnline } from "~/lib/sync/useOnline";
import { PHONE_INTENT } from "./emergencySheet";

/**
 * On the emergency sheet, a member the group has no phone for: "Add a phone
 * number" unfolds the fields in place and saves them by themselves
 * (`data-sheet-aside`: not the sheet's edit), so the list in hand stays as it
 * is. They sit inside the sheet's form, so they are read and sent from here,
 * Enter in a field included.
 */
export function MemberPhoneAdd({
  member,
  userId,
  open,
  busy,
  result,
  onOpen,
  onCancel,
  onSave,
}: {
  member: { userId: string; name: string };
  /** The user the sheet was shown to, whom the save is for. */
  userId: string;
  open: boolean;
  busy: boolean;
  result: ActionResult | undefined;
  onOpen: () => void;
  onCancel: () => void;
  onSave: (form: FormData) => void;
}) {
  const t = useText(profilePages);
  const actions = useText(common);
  const online = useOnline();
  const fields = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) fields.current?.querySelector<HTMLElement>('input[type="tel"]')?.focus();
  }, [open]);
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
    <li data-without-phone={member.userId} data-sheet-aside="">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate">{member.name}</p>
          <p className="text-muted text-sm">{t("emergency.noPhone")}</p>
        </div>
        {!open && (
          <Button
            size="sm"
            icon={Phone}
            disabled={!online || busy}
            aria-label={t("emergency.addPhoneFor", { name: member.name })}
            onClick={onOpen}
          >
            {t("emergency.addPhone")}
          </Button>
        )}
      </div>
      {open && (
        <div
          ref={fields}
          role="group"
          aria-label={t("emergency.addPhoneFor", { name: member.name })}
          className="mt-1 space-y-2"
        >
          <PhoneFields initial={undefined} issues={result && !result.ok ? result.issues : []} />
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
      )}
    </li>
  );
}
