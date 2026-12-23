import type { InviteActionResult } from "./inviteApi";
import type { InviteRow } from "./invites";

import { members } from "@caretook/data/i18n";
import { Mail } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsList } from "~/components/settings";
import { Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "./forUser";
import { inviteRowId, inviteStatusLine, mayResend, mayRevoke } from "./invites";
import { roleName } from "~/lib/care-groups/roleText";

// The Members page's Pending list (owners and admins, online): email invites
// still waiting (expired ones too, to send again) and those declined lately,
// each with its role, who sent it and when it expires, plus Resend and Revoke.

export function PendingInvites({
  userId,
  invites,
  myRole,
}: {
  userId: string;
  invites: InviteRow[];
  myRole: string | null;
}) {
  const t = useText(members);
  const [revoking, setRevoking] = useState<InviteRow | null>(null);
  const revokeFetcher = useFetcher<InviteActionResult>();
  const confirmRevoke = () => {
    if (!revoking) return;
    void revokeFetcher.submit(
      { intent: "revokeInvite", inviteId: revoking.id, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
    setRevoking(null);
  };
  const revokeResult = revokeFetcher.state === "idle" ? revokeFetcher.data : undefined;

  return (
    <SettingsList title={t("pending.title")} data-pending-invites="">
      {invites.length ? (
        <List>
          {invites.map((invite) => (
            <PendingInvite
              key={invite.id}
              userId={userId}
              invite={invite}
              myRole={myRole}
              revoking={
                revokeFetcher.state !== "idle" && revokeFetcher.formData?.get("inviteId") === invite.id
              }
              onRevoke={() => setRevoking(invite)}
            />
          ))}
        </List>
      ) : (
        <EmptyState>{t("pending.empty")}</EmptyState>
      )}
      {revokeResult && !revokeResult.ok && <Message tone="error">{revokeResult.error}</Message>}
      <ConfirmDialog
        open={!!revoking}
        title={t("pending.revokeConfirm", { address: revoking?.email ?? t("pending.anAddress") })}
        confirmLabel={t("pending.revoke")}
        onConfirm={confirmRevoke}
        onClose={() => setRevoking(null)}
      />
    </SettingsList>
  );
}

function PendingInvite({
  userId,
  invite,
  myRole,
  revoking,
  onRevoke,
}: {
  userId: string;
  invite: InviteRow;
  myRole: string | null;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const t = useText(members);
  const words = useWords();
  const format = useFormat();
  const fetcher = useFetcher<InviteActionResult>();
  const resending = fetcher.state !== "idle";
  const result = resending ? undefined : fetcher.data;
  const address = invite.email ?? t("pending.untitled");
  return (
    <ListRow data-invite={invite.id} data-invite-status={invite.state} className="space-y-1">
      {/* The address shows in full, wrapping anywhere; the actions go below it on a phone, beside it from 28rem (B-843). */}
      <div id={inviteRowId(invite.id)} className="flex scroll-mt-24 items-start gap-3">
        <Mail aria-hidden="true" className="text-faint mt-0.5 size-5 shrink-0" />
        <div className="@container min-w-0 flex-1">
          <div className="flex flex-col gap-2 @md:flex-row @md:items-center">
            <div className="min-w-0 flex-1 wrap-anywhere" data-invite-details="">
              <p className="font-medium" data-invite-email="">
                {address}
              </p>
              <p className="text-muted text-sm">
                {roleName(invite.role, words)} · {inviteStatusLine(invite, format.locale, words)}
                {invite.contactName ? ` · ${t("contact.for", { name: invite.contactName })}` : ""}
              </p>
            </div>
            <div data-invite-actions="" className="flex shrink-0 flex-wrap items-center gap-2">
              {mayResend(myRole, invite) && (
                <Button
                  size="sm"
                  busy={resending}
                  busyLabel={t("invite.sending")}
                  disabled={revoking}
                  aria-label={t("pending.resendLabel", { address })}
                  onClick={() =>
                    void fetcher.submit(
                      { intent: "resendInvite", inviteId: invite.id, [FOR_USER_FIELD]: userId },
                      { method: "post" },
                    )
                  }
                >
                  {t("pending.resend")}
                </Button>
              )}
              {mayRevoke(myRole, invite) && (
                <Button
                  variant="ghost"
                  size="sm"
                  busy={revoking}
                  busyLabel={t("pending.revoking")}
                  disabled={resending}
                  aria-label={t("pending.revokeLabel", { address })}
                  onClick={onRevoke}
                >
                  {t("pending.revoke")}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
      {result?.ok && result.sentTo !== undefined && <Message tone="success">{t("pending.resent")}</Message>}
      {result && !result.ok && <Message tone="error">{result.error}</Message>}
    </ListRow>
  );
}
