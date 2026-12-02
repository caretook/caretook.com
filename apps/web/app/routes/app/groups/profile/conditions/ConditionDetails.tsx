import type { ReactNode } from "react";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";

import { useState } from "react";
import { Button, ConfirmDialog, Message, Notice } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { CONDITION_STATUS_LABELS, sinceDate } from "~/lib/profiles/conditions";
import { PROFILE_SHEET_STATE } from "../profileSheet";

export type ConditionIntent = "resolve" | "reactivate" | "remove";

/**
 * One condition's view: its status, since and note, for every member.
 * Writers get Edit, Resolve (or Reactivate, for a past one) and Delete,
 * which asks first, with a big warning: deleting is for a mistake and erases
 * its history's wording for everyone, resolving keeps it as history. Its
 * Undo (the toast's) is this device's only, until a reload.
 */
export function ConditionDetails({
  groupId,
  condition,
  canWrite,
  busy,
  refusal,
  medications,
  providers,
  onAction,
  onClose,
}: {
  groupId: string;
  condition: LocalCondition;
  /** Its current medications, under the details. */
  medications?: ReactNode;
  /** Who diagnosed it and who manages it, under the details. */
  providers?: ReactNode;
  canWrite: boolean;
  busy: boolean;
  refusal: string | null;
  onAction: (intent: ConditionIntent) => void;
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const since = sinceDate(condition);
  const active = condition.status === "active";

  return (
    <div className="space-y-4" data-condition-view={condition.id}>
      <dl className="grid grid-cols-2 gap-3">
        <div data-condition-line="status">
          <dt className="text-muted text-sm">Status</dt>
          <dd className="font-medium">{CONDITION_STATUS_LABELS[condition.status]}</dd>
        </div>
        <div data-condition-line="since">
          <dt className="text-muted text-sm">Since</dt>
          <dd className="font-medium">{since ?? "Not recorded"}</dd>
        </div>
        {condition.note && (
          <div className="col-span-2" data-condition-line="note">
            <dt className="text-muted text-sm">Note</dt>
            <dd className="whitespace-pre-line">{condition.note}</dd>
          </div>
        )}
      </dl>
      {providers}
      {medications}
      {refusal && <Message tone="error">{refusal}</Message>}
      <div className="flex flex-wrap justify-end gap-2">
        {canWrite && (
          <>
            <Button
              variant="dangerQuiet"
              className="mr-auto"
              onClick={() => setConfirming(true)}
              disabled={busy}
              data-delete-condition=""
            >
              Delete
            </Button>
            <Button
              onClick={() => onAction(active ? "resolve" : "reactivate")}
              disabled={busy}
              data-condition-status-action={active ? "resolve" : "reactivate"}
            >
              {active ? "Mark resolved" : "Mark active again"}
            </Button>
            <Button
              to={appUrls.editCondition(groupId, condition.id)}
              // Saving or cancelling comes back to this sheet.
              state={PROFILE_SHEET_STATE}
              preventScrollReset
              data-edit-condition=""
            >
              Edit
            </Button>
          </>
        )}
        <Button variant="primary" onClick={onClose} data-condition-done="">
          Done
        </Button>
      </div>
      {canWrite && (
        <ConfirmDialog
          open={confirming}
          title={`Delete ${condition.name}?`}
          message={
            active
              ? "Only for a mistake: it comes off the profile everywhere. If it's over, mark it resolved instead."
              : "Only for a mistake: it comes off the profile everywhere, Past included."
          }
          confirmLabel="Delete"
          onConfirm={() => {
            setConfirming(false);
            onAction("remove");
          }}
          onClose={() => setConfirming(false)}
        >
          <Notice tone="warning" data-condition-delete-warning="">
            <p className="font-semibold">Its history&apos;s wording is erased for everyone.</p>
            <p className="mt-1">
              Every change on the timeline loses what it said. Undo brings it all back, but only on this
              device, and only until the app reloads.
            </p>
          </Notice>
        </ConfirmDialog>
      )}
    </div>
  );
}
