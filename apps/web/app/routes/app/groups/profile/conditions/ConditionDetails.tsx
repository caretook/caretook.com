import type { ReactNode } from "react";
import type { LocalCondition } from "~/lib/profiles/conditions.sync";

import { common, labelWords, setup } from "@caretook/data/i18n";
import { conditionStatus } from "@caretook/data/labels/conditions";
import { useState } from "react";
import { Button, ConfirmDialog, Message, Notice } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { sinceDate } from "~/lib/profiles/conditions";
import { useProfileSheetState } from "~/lib/app-shell/setupFlow";

export type ConditionIntent = "resolve" | "reactivate" | "remove";

/**
 * One condition's view: its status, since, end (a past one) and note, for every member.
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
  const t = useText(setup);
  const kit = useText(common);
  const profileSheetState = useProfileSheetState();
  const words = useWords();
  const [confirming, setConfirming] = useState(false);
  const since = sinceDate(condition, words);
  const ended = sinceDate(
    { sinceYear: condition.endYear ?? null, sinceMonth: condition.endMonth ?? null },
    words,
  );
  const active = condition.status === "active";

  return (
    <div className="space-y-4" data-condition-view={condition.id}>
      <dl className="grid grid-cols-2 gap-3">
        <div data-condition-line="status">
          <dt className="text-muted text-sm">{t("conditions.view.status")}</dt>
          <dd className="font-medium">{labelWords({ conditionStatus }, condition.status, words)}</dd>
        </div>
        <div data-condition-line="since">
          <dt className="text-muted text-sm">{t("conditions.view.since")}</dt>
          <dd className="font-medium">{since ?? t("conditions.view.notRecorded")}</dd>
        </div>
        {!active && (
          <div data-condition-line="ended">
            <dt className="text-muted text-sm">{t("conditions.view.ended")}</dt>
            <dd className="font-medium">{ended ?? t("conditions.view.notRecorded")}</dd>
          </div>
        )}
        {condition.note && (
          <div className="col-span-2" data-condition-line="note">
            <dt className="text-muted text-sm">{t("conditions.view.note")}</dt>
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
              {kit("actions.delete")}
            </Button>
            <Button
              onClick={() => onAction(active ? "resolve" : "reactivate")}
              disabled={busy}
              data-condition-status-action={active ? "resolve" : "reactivate"}
            >
              {active ? t("conditions.view.markResolved") : t("conditions.view.markActive")}
            </Button>
            <Button
              to={appUrls.editCondition(groupId, condition.id)}
              // Saving or cancelling comes back to this sheet.
              state={profileSheetState}
              preventScrollReset
              data-edit-condition=""
            >
              {kit("actions.edit")}
            </Button>
          </>
        )}
        <Button variant="primary" onClick={onClose} data-condition-done="">
          {kit("actions.done")}
        </Button>
      </div>
      {canWrite && (
        <ConfirmDialog
          open={confirming}
          title={t("conditions.view.confirmTitle", { name: condition.name })}
          message={active ? t("conditions.view.confirmActive") : t("conditions.view.confirmPast")}
          confirmLabel={kit("actions.delete")}
          onConfirm={() => {
            setConfirming(false);
            onAction("remove");
          }}
          onClose={() => setConfirming(false)}
        >
          <Notice tone="warning" data-condition-delete-warning="">
            <p className="font-semibold">{t("conditions.view.warning")}</p>
            <p className="mt-1">{t("conditions.view.warningDetail")}</p>
          </Notice>
        </ConfirmDialog>
      )}
    </div>
  );
}
