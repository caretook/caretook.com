import type { ActionResult } from "~/lib/core/api";
import type { Answered } from "../settings/account/refusedFor";

import { groupPages } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { Clock, CircleX } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useFetcher } from "react-router";
import { Button, Card, ConfirmDialog, ICON_LG, Message } from "~/components/ui";
import { toActionResult } from "~/lib/core/api";
import { rpc } from "~/lib/core/rpc";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { FOR_USER_FIELD, refusedFor } from "../settings/account/refusedFor";

// `/app` home's "Waiting for approval: <group>": the
// requests to join this person made through invite links, from the API
// (requests don't sync, and nothing of the group is on the device until
// they're approved). Once approved, the membership syncs and the group
// appears in the home's live list, so its request is hidden here at once,
// without a reload. Requests declined lately say so. A waiting request can
// be withdrawn (online only, after a confirm); the home's loader then runs
// again and the row goes.

export type MyJoinRequest = {
  id: string;
  groupId: string;
  status: "pending" | "declined";
  groupName: string;
};

export const WITHDRAW_INTENT = "withdrawRequest";

/** `forUser`'s waiting and recently declined requests; none offline, or with someone else signed in. */
export const loadMyRequests = async (forUser: string): Promise<MyJoinRequest[]> => {
  try {
    return await rpc.joinRequest.mine(undefined, { context: { forUser } });
  } catch {
    // Offline, or the session went (or is someone else's): the home still loads from the device.
    return [];
  }
};

/**
 * The home's action: withdraw one of `forUser`'s own waiting requests. A request
 * that's no longer waiting (withdrawn elsewhere, or answered) is gone from
 * the list once the loader runs again, so that's not an error here.
 */
export const withdrawRequest = async (requestId: string, forUser: string): Promise<Answered> => {
  try {
    await rpc.joinRequest.withdraw({ id: requestId }, { context: { forUser } });
    return { ok: true };
  } catch (e) {
    // fetch fails with a TypeError when there's no connection.
    if (e instanceof TypeError)
      return { ok: false, error: textOf(groupPages)("requests.offlineError"), issues: [] };
    if (e instanceof ORPCError && e.code === "NOT_FOUND") return { ok: true };
    return refusedFor(e, forUser, toActionResult(e));
  }
};

const subscribeOnline = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

/** The browser's own idea of a connection (a failed call still says so too). */
const useOnline = () =>
  useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );

export function PendingRequests({
  userId,
  requests,
  groupIds,
}: {
  /** The user the page was loaded for, whom a withdrawal names. */
  userId: string;
  requests: MyJoinRequest[];
  groupIds: string[];
}) {
  const t = useText(groupPages);
  const [withdrawing, setWithdrawing] = useState<MyJoinRequest | null>(null);
  const fetcher = useFetcher<ActionResult>();
  const online = useOnline();
  const shown = requests.filter((r) => !groupIds.includes(r.groupId));
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  if (!shown.length) return null;

  const confirmWithdraw = () => {
    if (!withdrawing) return;
    void fetcher.submit(
      { intent: WITHDRAW_INTENT, requestId: withdrawing.id, [FOR_USER_FIELD]: userId },
      { method: "post" },
    );
    setWithdrawing(null);
  };
  const busyId = fetcher.state !== "idle" ? fetcher.formData?.get("requestId") : null;

  return (
    <section aria-label={t("requests.label")} data-my-requests="" className="space-y-2">
      <ul className="space-y-2">
        {shown.map((request) => (
          <li key={request.id} data-my-request={request.groupId} data-request-status={request.status}>
            <Card>
              <div className="flex items-start gap-3">
                {request.status === "pending" ? (
                  <Clock aria-hidden="true" className={`text-faint mt-0.5 shrink-0 ${ICON_LG}`} />
                ) : (
                  <CircleX aria-hidden="true" className={`text-faint mt-0.5 shrink-0 ${ICON_LG}`} />
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">
                    {t(request.status === "pending" ? "requests.pending" : "requests.declined", {
                      group: request.groupName,
                    })}
                  </p>
                  <p className="text-muted text-sm">
                    {t(request.status === "pending" ? "requests.pendingHelp" : "requests.declinedHelp")}
                  </p>
                  {request.status === "pending" && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        data-withdraw-request={request.id}
                        disabled={!online}
                        busy={busyId === request.id}
                        busyLabel={t("requests.withdrawing")}
                        aria-describedby={online ? undefined : `withdraw-offline-${request.id}`}
                        aria-label={t("requests.withdrawNamed", { group: request.groupName })}
                        onClick={() => setWithdrawing(request)}
                      >
                        {t("requests.withdraw")}
                      </Button>
                      {!online && (
                        <span id={`withdraw-offline-${request.id}`} className="text-muted text-sm">
                          {t("requests.offline")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
      {result && !result.ok && (
        <Message tone="error" data-withdraw-error="">
          {result.error}
        </Message>
      )}
      <ConfirmDialog
        open={!!withdrawing}
        title={
          withdrawing ? t("requests.confirm", { group: withdrawing.groupName }) : t("requests.confirmUnnamed")
        }
        message={t("requests.confirmHelp")}
        confirmLabel={t("requests.withdraw")}
        onConfirm={confirmWithdraw}
        onClose={() => setWithdrawing(null)}
      />
    </section>
  );
}
