import type { ActionResult } from "~/lib/core/api";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";

import { common, members } from "@caretook/data/i18n";
import { CONTACT_LIMITS } from "@caretook/data/schema";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { Link, useFetcher } from "react-router";
import { PhoneFields } from "~/components/contact";
import { Button, Field, FormFooter, LINK, Message, Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { DETAILS_FIELD, memberDetails } from "~/lib/profiles/memberDetails";
import { FOR_USER_FIELD } from "./forUser";

/**
 * A member card's Edit and its sheet: how they're related to the recipient,
 * and the phones, email and address this group has for them (empty: the group
 * sees their account's, if they show it). The same form for the member and for
 * the group's owners and admins; nobody else gets the button. Online only. A
 * save waits until the card has it, then closes the sheet.
 */
export function EditMemberDetails({
  member,
  name,
  userId,
  isSelf,
  recipientName,
  disabled,
}: {
  member: MemberDetailRow;
  name: string;
  /** The user the page was loaded for, whom a save names. */
  userId: string;
  isSelf: boolean;
  recipientName: string;
  disabled: boolean;
}) {
  const t = useText(members);
  const actions = useText(common);
  // The details the sheet opened with, so a change that syncs in meanwhile doesn't empty what was typed.
  const [opened, setOpened] = useState<ReturnType<typeof memberDetails> | null>(null);
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== "idle";
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const [handled, setHandled] = useState<ActionResult | undefined>(undefined);
  const result = busy || fetcher.data === handled ? undefined : fetcher.data;
  if (result?.ok) {
    setHandled(result);
    setOpened(null);
  }
  const issues = result && !result.ok ? result.issues : [];
  const issueFor = (path: string) => issues.find((issue) => issue.path === path)?.message;
  const close = () => {
    setHandled(fetcher.data);
    setOpened(null);
  };

  return (
    <>
      <Button
        size="sm"
        icon={Pencil}
        disabled={disabled}
        aria-label={isSelf ? t("details.editYours") : t("details.editLabel", { name })}
        data-edit-details=""
        onClick={() => setOpened(memberDetails(member))}
      >
        {actions("actions.edit")}
      </Button>
      {opened && (
        <Sheet
          guardChanges
          isOpen
          onOpenChange={(open) => !open && close()}
          title={isSelf ? t("details.titleYours") : t("details.title", { name })}
        >
          <fetcher.Form
            method="post"
            noValidate
            className="space-y-3"
            data-member-details=""
            onSubmit={submitOnce()}
          >
            <input type="hidden" name="intent" value="updateDetails" />
            <input type="hidden" name="userId" value={member.user_id} />
            <input type="hidden" name={FOR_USER_FIELD} value={userId} />
            <input type="hidden" name={DETAILS_FIELD.before} value={JSON.stringify(opened)} />
            <Field
              kind="input"
              label={
                isSelf
                  ? t("details.relatedYours", { name: recipientName })
                  : t("details.related", { member: name, name: recipientName })
              }
              help={t("details.relatedHelp")}
              error={issueFor("relationship")}
            >
              {(control) => (
                <input
                  {...control}
                  name={DETAILS_FIELD.relationship}
                  defaultValue={opened.relationship ?? ""}
                  maxLength={CONTACT_LIMITS.relationship}
                  autoComplete="off"
                />
              )}
            </Field>
            <p className="text-muted text-sm">
              {isSelf ? t("details.helpYours") : t("details.help", { name })}{" "}
              {isSelf && (
                <Link to={appUrls.settings("contact")} className={LINK}>
                  {t("details.accountLink")}
                </Link>
              )}
            </p>
            <PhoneFields initial={opened.phones ?? undefined} issues={issues} />
            <Field kind="input" label={t("details.email")} error={issueFor("email")}>
              {(control) => (
                <input
                  {...control}
                  name={DETAILS_FIELD.email}
                  type="email"
                  defaultValue={opened.email ?? ""}
                  maxLength={CONTACT_LIMITS.email}
                  autoComplete="off"
                />
              )}
            </Field>
            <Field kind="textarea" label={t("details.address")} error={issueFor("address")}>
              {(control) => (
                <textarea
                  {...control}
                  name={DETAILS_FIELD.address}
                  rows={3}
                  defaultValue={opened.address ?? ""}
                  maxLength={CONTACT_LIMITS.address}
                  autoComplete="off"
                />
              )}
            </Field>
            {result && !result.ok && <Message tone="error">{result.error}</Message>}
            <FormFooter
              submitLabel={actions("actions.save")}
              busy={busy}
              busyLabel={actions("actions.saving")}
              cancel={{ label: actions("kit.cancel"), onCancel: close }}
            />
          </fetcher.Form>
        </Sheet>
      )}
    </>
  );
}
