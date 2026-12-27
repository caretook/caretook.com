import type { InvitesAction } from "./route";
import type { InviteState } from "@caretook/data/schema";
import type { rpc } from "~/lib/core/rpc";

import { dateTimeFormat } from "@caretook/data/domain";
import { auth } from "@caretook/data/i18n";
import { Mail } from "lucide-react";
import { useFetcher } from "react-router";
import { Button, ListRow, Message } from "~/components/ui/plain";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";

/** One of the app's invites, as `app.invite.list` returns it. */
export type AppInviteItem = Awaited<ReturnType<typeof rpc.app.invite.list>>["invites"][number];

/** The states with words (`appInvites.state.*`); another shows only when it was sent. */
type Worded = Exclude<InviteState, "usedUp">;
const WORDED: Record<InviteState, boolean> = {
  usable: true,
  expired: true,
  accepted: true,
  revoked: true,
  declined: true,
  usedUp: false,
};
const worded = (state: InviteState): state is Worded => WORDED[state];

/** Resend and Cancel are for an invite not yet answered: waiting, or expired unanswered. */
const open = (state: InviteState) => state === "usable" || state === "expired";

/**
 * An invite's row: its address, who sent it and when, its state, and Resend
 * and Cancel while it's open; a refusal shows on its own row. The layout is
 * the Members page's pending invites'.
 */
export function AppInviteRow({
  invite,
  cancelling,
  cancelRefused,
  onCancel,
}: {
  invite: AppInviteItem;
  cancelling: boolean;
  cancelRefused?: string;
  onCancel: () => void;
}) {
  const t = useText(auth);
  const { locale } = useFormat();
  const resend = useFetcher<InvitesAction>();
  const { saveOnce } = useSaveOnce(resend.state, resend.data);
  const resending = resend.state !== "idle";
  const result = resending ? undefined : resend.data;
  const date = (iso: string) =>
    dateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso));
  const sent = invite.senderName
    ? t("appInvites.sentBy", { date: date(invite.createdAt), name: invite.senderName })
    : t("appInvites.sentOn", { date: date(invite.createdAt) });
  const { state } = invite;
  const when = open(state) ? invite.expiresAt : (invite.respondedAt ?? invite.expiresAt);
  const line = worded(state) ? `${sent} · ${t(`appInvites.state.${state}`, { date: date(when) })}` : sent;
  return (
    <ListRow data-invite={invite.id} data-invite-state={state} className="space-y-1">
      <div className="flex items-start gap-3">
        <Mail aria-hidden="true" className="text-faint mt-0.5 size-5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="wrap-anywhere">
            <p className="font-medium">{invite.email}</p>
            <p className="text-muted text-sm" data-invite-line="">
              {line}
            </p>
          </div>
          {open(state) && (
            <div data-invite-actions="" className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                busy={resending}
                busyLabel={t("appInvites.sending")}
                disabled={cancelling}
                aria-label={t("appInvites.resendLabel", { email: invite.email })}
                onClick={() =>
                  saveOnce(() => void resend.submit({ intent: "resend", id: invite.id }, { method: "post" }))
                }
              >
                {t("appInvites.resend")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                busy={cancelling}
                busyLabel={t("appInvites.cancelling")}
                disabled={resending}
                aria-label={t("appInvites.cancelLabel", { email: invite.email })}
                onClick={onCancel}
              >
                {t("appInvites.cancel")}
              </Button>
            </div>
          )}
        </div>
      </div>
      {result?.ok && <Message tone="success">{t("appInvites.resent")}</Message>}
      {result && !result.ok && <Message tone="error">{result.error}</Message>}
      {cancelRefused && <Message tone="error">{cancelRefused}</Message>}
    </ListRow>
  );
}
