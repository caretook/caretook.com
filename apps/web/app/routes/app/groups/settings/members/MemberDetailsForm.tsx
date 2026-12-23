import type { ActionResult } from "~/lib/core/api";
import type { MemberDetailRow } from "~/lib/care-groups/members.sync";
import type { MemberDetails } from "~/lib/profiles/memberDetails";
import type { MemberStatus } from "./memberStatus";

import { common, members } from "@caretook/data/i18n";
import { CONTACT_LIMITS } from "@caretook/data/schema";
import { useEffect, useState } from "react";
import { Link, useFetcher } from "react-router";
import { PhoneFields } from "~/components/contact";
import { Field, FormFooter, LINK, Message, Sheet, useHelp } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { DETAILS_FIELD, memberDetails } from "~/lib/profiles/memberDetails";
import { FOR_USER_FIELD } from "./forUser";
import { memberHistory } from "./invites";
import { memberStatusLine } from "./memberStatus";
import { RoleHelpButton, RoleHelpPanel } from "./RoleHelp";
import { RoleOptions } from "./RoleOptions";
import { roleAbout, roleName } from "~/lib/care-groups/roleText";

/** The role's field, and the role the sheet opened with. */
export const ROLE_FIELD = { role: "role", before: "roleBefore" } as const;

/** A save's answer. `details`: what the next save differs from, as these saved though the role after them was refused. */
export type MemberSaveResult = ActionResult & { details?: MemberDetails };

/**
 * A member's edit sheet, opened from their row's menu: their role (`roles`: the
 * ones you may give them; none, no field), how they're related to the
 * recipient, and the phones, email and address this group has for them (empty:
 * the group sees their account's, if they show it). Owners and admins also read
 * when they joined, who invited them and when they last signed in. Online only.
 * One Save sends the details, then the role, each only if changed here; a
 * refusal keeps the sheet open and says why. A save waits until the row has it,
 * then closes the sheet.
 */
export function EditMemberDetails({
  member,
  name,
  userId,
  isSelf,
  recipientName,
  roles,
  manages,
  status,
  onClose,
}: {
  member: MemberDetailRow;
  name: string;
  /** The user the page was loaded for, whom a save names. */
  userId: string;
  isSelf: boolean;
  recipientName: string;
  roles: readonly string[];
  manages: boolean;
  status: MemberStatus | undefined;
  onClose: () => void;
}) {
  const t = useText(members);
  const actions = useText(common);
  const words = useWords();
  const format = useFormat();
  // What the sheet opened with, so a change that syncs in meanwhile doesn't empty what was typed or get put back.
  const [opened] = useState(() => memberDetails(member));
  // What the details are changed from: as opened, then with what a save here sent. Never the
  // server's whole answer: a detail someone else changed meanwhile would be put back.
  const [before, setBefore] = useState(opened);
  const [openedRole] = useState(member.role ?? "");
  const [role, setRole] = useState(openedRole);
  const roleHelp = useHelp();
  const fetcher = useFetcher<MemberSaveResult>();
  const busy = fetcher.state !== "idle";
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const result = busy ? undefined : fetcher.data;
  const saved = !!result?.ok;
  if (result?.details && result.details !== before) setBefore(result.details);
  useEffect(() => {
    if (saved) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- closes once, on the save, whatever the row passes
  }, [saved]);
  const issues = result && !result.ok ? result.issues : [];
  const issueFor = (path: string) => issues.find((issue) => issue.path === path)?.message;
  const history = manages ? memberHistory(member, format.locale, words) : null;
  const signedIn = status && memberStatusLine(status, format.locale, words);

  return (
    <Sheet
      guardChanges
      isOpen
      onOpenChange={(open) => !open && onClose()}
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
        <input type="hidden" name={DETAILS_FIELD.before} value={JSON.stringify(before)} />
        {(history || signedIn) && (
          <div className="text-muted text-sm">
            {history && <p data-member-history="">{history}</p>}
            {signedIn && <p data-member-signed-in="">{signedIn}</p>}
          </div>
        )}
        {roles.length > 0 && (
          <>
            <input type="hidden" name={ROLE_FIELD.before} value={openedRole} />
            <Field
              kind="select"
              label={t("roleField")}
              labelAside={<RoleHelpButton help={roleHelp} />}
              help={roleAbout(role, words)}
            >
              {(control) => (
                <select
                  {...control}
                  name={ROLE_FIELD.role}
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  {/* A role this build doesn't know stays selectable as itself. */}
                  {!roles.includes(openedRole) && (
                    <option value={openedRole}>{roleName(member.role, words)}</option>
                  )}
                  <RoleOptions roles={roles} />
                </select>
              )}
            </Field>
            <RoleHelpPanel help={roleHelp} />
          </>
        )}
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
          cancel={{ label: actions("kit.cancel"), onCancel: onClose }}
        />
      </fetcher.Form>
    </Sheet>
  );
}
