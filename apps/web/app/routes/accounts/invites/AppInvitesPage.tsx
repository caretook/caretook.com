import type { InvitesAction } from "./route";
import type { AppInviteItem } from "./AppInviteRow";
import type { AuthCardApp } from "../../account/AuthCard";

import { auth, joining } from "@caretook/data/i18n";
import { INVITE_TTL_DAYS } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { Button, ConfirmDialog, EmptyState, List, TITLE_SECTION } from "~/components/ui/plain";
import { accountUrls } from "~/lib/auth/accountUrls";
import { authMessages } from "~/lib/auth/authMessages";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { AuthCard, EmailField, ErrorMessage, StatusMessage } from "../../account/AuthCard";
import { AppInviteRow } from "./AppInviteRow";

type Loaded = {
  slug: string;
  page: number;
  app: AuthCardApp;
  invites: AppInviteItem[];
  hasMore: boolean;
  unreached: false;
};

/** The invites page: no answer, or the send form and the app's invites. */
export function AppInvitesPage(props: Loaded | { slug: string; page: number; unreached: true }) {
  const t = useText(auth);
  const tj = useText(joining);
  if (props.unreached) {
    return (
      <AuthCard title={t("appInvites.title")}>
        <ErrorMessage>{authMessages.offline}</ErrorMessage>
        <Button to={accountUrls.appInvites(props.slug, props.page)} variant="primary" block>
          {tj("form.tryAgain")}
        </Button>
      </AuthCard>
    );
  }
  const { slug, page, app, invites, hasMore } = props;
  return (
    <AuthCard title={t("appInvites.heading", { app: app.name })} app={app}>
      <p className="text-sm">{t("appInvites.intro", { app: app.name, days: INVITE_TTL_DAYS })}</p>
      <SendInvite />
      <h2 className={TITLE_SECTION}>{t("appInvites.listTitle")}</h2>
      <Invites invites={invites} />
      {(page > 1 || hasMore) && (
        <div className="flex justify-between gap-2">
          {page > 1 ? (
            <Button to={accountUrls.appInvites(slug, page - 1)} size="sm" variant="ghost">
              {t("appInvites.newer")}
            </Button>
          ) : (
            <span />
          )}
          {hasMore && (
            <Button to={accountUrls.appInvites(slug, page + 1)} size="sm" variant="ghost">
              {t("appInvites.older")}
            </Button>
          )}
        </div>
      )}
    </AuthCard>
  );
}

/** An address and Send. A refusal keeps the typed address; a sent invite clears it. */
function SendInvite() {
  const t = useText(auth);
  const fetcher = useFetcher<InvitesAction>();
  const { submitOnce } = useSaveOnce(fetcher.state, fetcher.data);
  const form = useRef<HTMLFormElement>(null);
  const idle = fetcher.state === "idle";
  const result = idle ? fetcher.data : undefined;
  useEffect(() => {
    if (idle && fetcher.data?.ok) form.current?.reset();
  }, [idle, fetcher.data]);
  return (
    <fetcher.Form
      ref={form}
      method="post"
      onSubmit={submitOnce()}
      className="space-y-3"
      data-invites-form="send"
    >
      <input type="hidden" name="intent" value="send" />
      <EmailField />
      {result && !result.ok && <ErrorMessage>{result.error}</ErrorMessage>}
      {result?.ok && <StatusMessage>{t("appInvites.sent", { email: result.email ?? "" })}</StatusMessage>}
      <Button type="submit" variant="primary" block busy={!idle} busyLabel={t("appInvites.sending")}>
        {t("appInvites.send")}
      </Button>
    </fetcher.Form>
  );
}

/** The app's invites, with Cancel confirmed first: its link stops working, and nothing brings it back. */
function Invites({ invites }: { invites: AppInviteItem[] }) {
  const t = useText(auth);
  const [cancelling, setCancelling] = useState<AppInviteItem | null>(null);
  const cancel = useFetcher<InvitesAction>();
  const { saveOnce } = useSaveOnce(cancel.state, cancel.data);
  const confirm = () => {
    if (!cancelling) return;
    const { id } = cancelling;
    saveOnce(() => void cancel.submit({ intent: "cancel", id }, { method: "post" }));
    setCancelling(null);
  };
  if (!invites.length) return <EmptyState>{t("appInvites.empty")}</EmptyState>;
  const busyId = cancel.state !== "idle" ? cancel.formData?.get("id") : undefined;
  const result = cancel.state === "idle" ? cancel.data : undefined;
  return (
    <>
      <List>
        {invites.map((invite) => (
          <AppInviteRow
            key={invite.id}
            invite={invite}
            cancelling={busyId === invite.id}
            cancelRefused={result && !result.ok && result.id === invite.id ? result.error : undefined}
            onCancel={() => setCancelling(invite)}
          />
        ))}
      </List>
      <ConfirmDialog
        open={!!cancelling}
        title={t("appInvites.cancelConfirm", { email: cancelling?.email ?? "" })}
        message={t("appInvites.cancelConfirmMessage")}
        confirmLabel={t("appInvites.cancelInvite")}
        cancelLabel={t("appInvites.keep")}
        onConfirm={confirm}
        onClose={() => setCancelling(null)}
      />
    </>
  );
}
