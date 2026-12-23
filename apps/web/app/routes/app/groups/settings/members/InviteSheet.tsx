import type { Language } from "@caretook/data/language";
import type { InviteActionResult } from "./inviteApi";

import { consents, members } from "@caretook/data/i18n";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { UserPlus } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useFetcher, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { LanguagePicker } from "~/components/i18n/LanguagePicker";
import { Button, CheckField, Field, Message, Notice, Sheet, useHelp } from "~/components/ui";
import { fromInviteNudge, retireNudge } from "~/lib/app-shell/retireNudge";
import { useInSetupFlow } from "~/lib/app-shell/setupFlow";
import { INVITE_PARAM } from "~/lib/care-groups/urls";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useLanguage, useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "./forUser";
import { emailInviteRoles } from "./invites";
import { RoleHelpButton, RoleHelpPanel } from "./RoleHelp";
import { RoleOptions } from "./RoleOptions";
import { roleAbout } from "~/lib/care-groups/roleText";

// The Members page's Invite button (owners and admins) and its sheet: an
// email, a role, the invitee's language (the inviter's own to start), and
// the inviter's confirmation that the care recipient agreed to share. Sending is online only; offline, or while email invites
// are switched off (admin settings), the button is disabled and says why.

/**
 * `?invite=1` (`appUrls.inviteMember`) opens the sheet as the address arrives,
 * on load or while the page is up, when `allowed`; the parameter then goes
 * (replace), so a reload or Back doesn't open it again. An address that
 * arrives when it isn't allowed opens nothing, then or once it is.
 */
function useInviteParam(allowed: boolean, openSheet: () => void) {
  const location = useLocation();
  const { key } = location;
  const state = location.state as unknown;
  const [params, setParams] = useSearchParams();
  const asked = params.get(INVITE_PARAM) === "1";
  // Each arrival is answered once: the replace lands only after the page's
  // loader, and the sheet may be closed before that.
  const [answered, setAnswered] = useState<{ key: string; opened: boolean } | null>(null);
  if (asked && answered?.key !== key) {
    setAnswered({ key, opened: allowed });
    if (allowed) openSheet();
  }
  const spent = asked && answered?.key === key && answered.opened;
  useEffect(() => {
    if (!spent) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(INVITE_PARAM);
        return next;
      },
      // The state outlives the parameter: the invite message's mark, and the setup flow's (the button clears that
      // one once the sheet is shut).
      { replace: true, preventScrollReset: true, state },
    );
  }, [spent, key, state, setParams]);
}

export function InviteButton({
  userId,
  myRole,
  online,
  enabled = true,
}: {
  /** Whom the page was loaded for: each call names them. */
  userId: string;
  myRole: string | null;
  online: boolean;
  /** False while email invites are switched off (admin settings). */
  enabled?: boolean;
}) {
  const t = useText(members);
  const tc = useText(consents);
  const words = useWords();
  const roles = emailInviteRoles(myRole);
  const [open, setOpen] = useState(false);
  const roleHelp = useHelp();
  const [role, setRole] = useState("caretaker");
  const mine = useLanguage();
  const [language, setLanguage] = useState<Language>(mine);
  const languageLabel = useId();
  const fetcher = useFetcher<InviteActionResult>();
  const busy = fetcher.state !== "idle";
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const result = busy ? undefined : fetcher.data;
  const sentTo = result?.ok ? (result.sentTo ?? null) : null;

  // Sent: close the sheet (once per result); the status below says to whom.
  const [handled, setHandled] = useState<InviteActionResult | undefined>(undefined);
  if (sentTo && result !== handled) {
    setHandled(result);
    setOpen(false);
    roleHelp.close();
  }

  useInviteParam(roles.length > 0 && online && enabled, () => setOpen(true));

  // Opened from the welcome's setup flow (history state): the flow ends when the sheet isn't open, whether
  // it was closed, sent or never opened (offline); the address stays, without the mark or `?invite=1`.
  const { groupId } = useParams();
  const inFlow = useInSetupFlow(groupId);
  const location = useLocation();
  const navigate = useNavigate();
  const flowEnds = inFlow && !open && roles.length > 0;
  useEffect(() => {
    if (!flowEnds) return;
    const search = new URLSearchParams(location.search);
    search.delete(INVITE_PARAM);
    const query = search.toString();
    void navigate(`${location.pathname}${query ? `?${query}` : ""}${location.hash}`, {
      replace: true,
      state: null,
      preventScrollReset: true,
    });
  }, [flowEnds, location.pathname, location.search, location.hash, navigate]);

  // Opened from a member's invite message (history state): it has done its work once the sheet is really open.
  const nudgeDone = open && fromInviteNudge(location.state, userId);
  useEffect(() => {
    if (nudgeDone && groupId) retireNudge(userId, groupId, "invite");
  }, [nudgeDone, userId, groupId]);

  if (!roles.length) return null;
  const issue = (path: string) =>
    result && !result.ok ? result.issues.find((i) => i.path === path)?.message : undefined;

  return (
    <div data-invite-controls="" className="space-y-2">
      <Button
        variant="primary"
        size="sm"
        icon={UserPlus}
        disabled={!online || !enabled}
        aria-describedby={online && enabled ? undefined : "invite-offline"}
        onClick={() => setOpen(true)}
      >
        {t("invite.button")}
      </Button>
      {(!online || !enabled) && (
        <p id="invite-offline" className="text-muted text-sm">
          {online ? t("invite.unavailable") : t("invite.offline")}
        </p>
      )}
      {sentTo && !open && <Notice tone="success">{t("invite.sent", { email: sentTo })}</Notice>}
      {open && (
        <Sheet
          guardChanges
          isOpen
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) roleHelp.close();
            // A discarded role or language doesn't come back with the next open.
            if (!next) {
              setRole("caretaker");
              setLanguage(mine);
            }
          }}
          title={t("invite.title")}
        >
          <fetcher.Form method="post" className="space-y-2" data-invite-sheet="" onSubmit={submitOnce()}>
            <input type="hidden" name="intent" value="invite" />
            <input type="hidden" name={FOR_USER_FIELD} value={userId} />
            <p className="text-muted text-sm">{t("invite.intro", { days: INVITE_TTL_DAYS })}</p>
            <Field kind="input" label={t("invite.email")} error={issue("email")}>
              {(control) => <input {...control} type="email" name="email" autoComplete="off" required />}
            </Field>
            <Field
              kind="select"
              label={t("roleField")}
              labelAside={<RoleHelpButton help={roleHelp} />}
              help={roleAbout(role, words)}
              error={issue("role")}
            >
              {(control) => (
                <select
                  {...control}
                  name="role"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  <RoleOptions roles={roles} />
                </select>
              )}
            </Field>
            <RoleHelpPanel help={roleHelp} />
            <div data-invite-language="">
              <span id={languageLabel} className="fieldset-legend">
                {t("invite.language")}
              </span>
              <LanguagePicker labelledBy={languageLabel} value={language} onChange={setLanguage} />
              <p className="text-muted text-sm">{t("invite.languageHelp")}</p>
            </div>
            <CheckField label={tc("attestation")} name="attested" required error={issue("attested")} />
            {result && !result.ok && !result.issues.length && <Message tone="error">{result.error}</Message>}
            <Button type="submit" variant="primary" block busy={busy} busyLabel={t("invite.sending")}>
              {t("invite.submit")}
            </Button>
          </fetcher.Form>
        </Sheet>
      )}
    </div>
  );
}
