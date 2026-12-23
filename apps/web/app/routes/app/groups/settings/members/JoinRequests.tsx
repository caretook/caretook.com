import type { LinkActionResult } from "./linkApi";
import type { JoinRequestRow } from "./linkRules";

import { members } from "@caretook/data/i18n";
import { UserRoundPlus } from "lucide-react";
import { useState } from "react";
import { useFetcher } from "react-router";
import { SettingsList } from "~/components/settings";
import { Button, ConfirmDialog, EmptyState, List, ListRow, Message } from "~/components/ui";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { FOR_USER_FIELD } from "./forUser";
import { requestedLine, requesterName } from "./linkRules";
import { roleName } from "~/lib/care-groups/roleText";

// The Members page's Requests list (owners and admins, online): people who
// asked to join through an invite link, with the name and address they gave
// and the link's role. Approve makes them a member; Decline (after a
// confirm) leaves them out. Either way they're emailed.

export function JoinRequests({ userId, requests }: { userId: string; requests: JoinRequestRow[] }) {
  const t = useText(members);
  const words = useWords();
  const [declining, setDeclining] = useState<JoinRequestRow | null>(null);
  const declineFetcher = useFetcher<LinkActionResult>();
  const confirmDecline = () => {
    if (!declining) return;
    void declineFetcher.submit(
      { intent: "declineRequest", requestId: declining.id, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
    setDeclining(null);
  };
  const declineResult = declineFetcher.state === "idle" ? declineFetcher.data : undefined;
  if (!requests.length && !declineResult) return null;

  return (
    <SettingsList title={t("requests.title")} data-join-requests="">
      {requests.length ? (
        <List>
          {requests.map((request) => (
            <JoinRequest
              key={request.id}
              userId={userId}
              request={request}
              declining={
                declineFetcher.state !== "idle" && declineFetcher.formData?.get("requestId") === request.id
              }
              onDecline={() => setDeclining(request)}
            />
          ))}
        </List>
      ) : (
        <EmptyState>{t("requests.empty")}</EmptyState>
      )}
      {declineResult && !declineResult.ok && <Message tone="error">{declineResult.error}</Message>}
      <ConfirmDialog
        open={!!declining}
        title={t("requests.declineConfirm", {
          name: declining ? requesterName(declining, words) : t("requests.thisPerson"),
        })}
        confirmLabel={t("requests.decline")}
        onConfirm={confirmDecline}
        onClose={() => setDeclining(null)}
      />
    </SettingsList>
  );
}

function JoinRequest({
  userId,
  request,
  declining,
  onDecline,
}: {
  userId: string;
  request: JoinRequestRow;
  declining: boolean;
  onDecline: () => void;
}) {
  const t = useText(members);
  const words = useWords();
  const format = useFormat();
  const fetcher = useFetcher<LinkActionResult>();
  const approving = fetcher.state !== "idle";
  const result = approving ? undefined : fetcher.data;
  const name = requesterName(request, words);
  return (
    <ListRow data-join-request={request.id} className="space-y-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <UserRoundPlus aria-hidden="true" className="text-faint size-5 shrink-0" />
        <div className="min-w-0 grow basis-[calc(100%-2rem)] sm:basis-0">
          <p className="font-medium break-words">{request.name?.trim() || request.email}</p>
          {request.name?.trim() && request.email && (
            <p data-request-email="" className="text-muted text-sm break-all">
              {request.email}
            </p>
          )}
          <p data-request-role="" className="text-sm font-medium">
            {roleName(request.role, words)}
          </p>
          <p data-request-date="" className="text-muted text-sm">
            {requestedLine(request, format.locale, words)}
          </p>
        </div>
        <div className="flex w-full items-center gap-x-3 sm:w-auto">
          <Button
            variant="primary"
            size="sm"
            busy={approving}
            busyLabel={t("requests.approving")}
            disabled={declining}
            aria-label={t("requests.approveLabel", { name })}
            onClick={() =>
              void fetcher.submit(
                { intent: "approveRequest", requestId: request.id, [FOR_USER_FIELD]: userId },
                { method: "post" },
              )
            }
          >
            {t("requests.approve")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            busy={declining}
            busyLabel={t("requests.declining")}
            disabled={approving}
            aria-label={t("requests.declineLabel", { name })}
            onClick={onDecline}
          >
            {t("requests.decline")}
          </Button>
        </div>
      </div>
      {result && !result.ok && <Message tone="error">{result.error}</Message>}
    </ListRow>
  );
}
