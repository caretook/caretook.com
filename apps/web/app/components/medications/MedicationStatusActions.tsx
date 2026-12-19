import type { MedicationStopReason } from "@caretook/data/schema";
import type { MenuEntry } from "~/components/ui";
import type { ActionResult } from "~/lib/core/api";
import type { StatusIntent } from "~/lib/medications/medicationStatusForm";
import type { LocalMedication } from "~/lib/medications/medications.sync";

import { Ban, CircleCheck, Ellipsis, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { common, labelWords, medicationPages, medications } from "@caretook/data/i18n";
import { stopReason } from "@caretook/data/labels/medications";
import {
  MEDICATION_LIMITS,
  MEDICATION_STOP_REASONS,
  medicationTitle,
  stoppedText,
} from "@caretook/data/schema";
import {
  Button,
  ChoiceGroup,
  ConfirmDialog,
  Field,
  Menu,
  Message,
  Notice,
  SEPARATOR,
  TITLE_SECTION,
} from "~/components/ui";
import { useManageTags } from "~/components/tags";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { STATUS_FIELD } from "~/lib/medications/medicationStatusForm";
import { dayInZone } from "@caretook/data/domain";

type Dialog = Exclude<StatusIntent, "restart">;
/** The dialogs that ask for the day it stopped. */
type Stop = Exclude<Dialog, "remove">;

const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * A medication's status actions, for writers: Mark completed and Discontinue
 * (a current one), Restart (a stopped one), and Delete. Completing and
 * deleting ask first (Delete with a big warning: it erases its history's
 * wording for everyone, and its Undo is this device's only, until a reload);
 * Discontinue asks why (required), with an optional note
 * and the day it stopped (both stops: today in the recipient's zone unless
 * changed, or cleared when nobody knows it; a half-typed one is asked for);
 * Restart goes ahead. Each posts to the route it's on (its clientAction
 * makes the device write, `statusRequestFromForm`), `onSubmit` hears of
 * each one as it's sent, `onDone` of each write that went through and
 * `onRefused` of each that didn't.
 * (`onDone` can miss a Delete: the live row may show it deleted, and its
 * caller hide these actions, before the write's result arrives.)
 *
 * `layout` "menu" is a ⋯ menu (the medication page's header); "buttons" is a
 * row of buttons under the current status (the edit sheet). The menu leads
 * with `editHref` (Edit, a link with `editState` as its history state) and
 * `manageTags` (Manage tags, for whoever may tag it, with its picker sheet),
 * each only when given.
 */
export function MedicationStatusActions({
  medication,
  recipientTimeZone,
  layout,
  editHref,
  editState,
  manageTags = false,
  onSubmit,
  onDone,
  onRefused,
}: {
  medication: LocalMedication;
  recipientTimeZone: string | null;
  layout: "menu" | "buttons";
  editHref?: string;
  editState?: unknown;
  manageTags?: boolean;
  onSubmit?: (intent: StatusIntent) => void;
  onDone?: (intent: StatusIntent) => void;
  onRefused?: (intent: StatusIntent) => void;
}) {
  const t = useText(medications);
  const pages = useText(medicationPages);
  const commonText = useText(common);
  const words = useWords();
  const fetcher = useFetcher<ActionResult>();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [reason, setReason] = useState<MedicationStopReason | "">("");
  const [note, setNote] = useState("");
  const [stoppedOn, setStoppedOn] = useState("");
  const [dayUnfinished, setDayUnfinished] = useState(false);
  // Each stop dialog's date input: both are mounted, open or not.
  const dayInputs = useRef<Partial<Record<Stop, HTMLInputElement | null>>>({});
  const sent = useRef<StatusIntent | null>(null);
  const handled = useRef<ActionResult | undefined>(undefined);
  const title = medicationTitle(medication);
  const current = medication.status === "current";

  const open = (next: Dialog) => {
    setReason("");
    setNote("");
    setStoppedOn(dayInZone(new Date(), recipientTimeZone ?? deviceZone()));
    setDayUnfinished(false);
    // A message from an earlier try doesn't carry over.
    fetcher.reset();
    setDialog(next);
  };

  const restart = () => {
    setDialog(null);
    submit("restart");
  };

  const submit = (intent: StatusIntent, fields: Record<string, string> = {}) => {
    sent.current = intent;
    onSubmit?.(intent);
    void fetcher.submit({ [STATUS_FIELD.intent]: intent, ...fields }, { method: "post" });
  };

  // A half-typed date's value is "", as an empty one's is: only `badInput` tells them apart.
  const submitStop = (intent: Stop, fields: Record<string, string> = {}) => {
    const input = dayInputs.current[intent];
    if (input?.validity.badInput) {
      setDayUnfinished(true);
      input.focus();
      return;
    }
    submit(intent, { ...fields, [STATUS_FIELD.stoppedOn]: stoppedOn });
  };

  // Each answer is reported once; a refusal also stays in its dialog, with its message.
  useEffect(() => {
    if (fetcher.state !== "idle" || !fetcher.data || handled.current === fetcher.data) return;
    handled.current = fetcher.data;
    if (sent.current) (fetcher.data.ok ? onDone : onRefused)?.(sent.current);
  }, [fetcher.state, fetcher.data, onDone, onRefused]);

  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  // The dialog closes once its write goes through (opening one clears the last result).
  const shown = result?.ok ? null : dialog;
  const refusal = result && !result.ok ? result : null;
  const reasonError = refusal?.issues.find((i) => i.path === "stopReason")?.message;
  // Another field's message ("It can't stop before it started"), else the refusal's own.
  const otherError = refusal && !reasonError ? (refusal.issues[0]?.message ?? refusal.error) : null;
  const busy = fetcher.state !== "idle";

  const manage = useManageTags({
    target: "medication",
    recordId: medication.id,
    label: title,
    createdBy: medication.createdBy,
  });
  const items: MenuEntry[] = [
    layout === "menu" &&
      !!editHref && {
        id: "edit",
        label: commonText("actions.edit"),
        icon: Pencil,
        href: editHref,
        state: editState,
      },
    layout === "menu" && manageTags && manage.item,
    current && {
      id: "complete",
      label: t("status.complete"),
      icon: CircleCheck,
      onAction: () => open("complete"),
    },
    current && {
      id: "discontinue",
      label: t("status.discontinueMenu"),
      icon: Ban,
      onAction: () => open("discontinue"),
    },
    !current && { id: "restart", label: t("status.restart"), icon: RotateCcw, onAction: restart },
    SEPARATOR,
    { id: "remove", label: t("status.delete"), icon: Trash2, tone: "danger", onAction: () => open("remove") },
  ];

  // Emptying a half-typed date sends no input event (its value was "" already), so keys and leaving recheck it.
  const recheckDay = (input: HTMLInputElement) => {
    if (!input.validity.badInput) setDayUnfinished(false);
  };

  const stopDay = (intent: Stop, label: string) => (
    <Field
      label={label}
      kind="input"
      help={t("status.stopDayHint")}
      error={dayUnfinished ? t("status.stopDayUnfinished") : undefined}
    >
      {(control) => (
        <input
          {...control}
          ref={(input) => {
            dayInputs.current[intent] = input;
          }}
          type="date"
          name={STATUS_FIELD.stoppedOn}
          value={stoppedOn}
          onChange={(e) => {
            setStoppedOn(e.target.value);
            recheckDay(e.target);
          }}
          onKeyUp={(e) => recheckDay(e.currentTarget)}
          onBlur={(e) => recheckDay(e.currentTarget)}
        />
      )}
    </Field>
  );

  return (
    <>
      {layout === "menu" ? (
        <Menu
          label={t("status.actions", { medication: title })}
          items={items}
          variant="ghost"
          size="sm"
          shape="square"
          className="shrink-0"
        >
          <Ellipsis className="size-5" aria-hidden="true" />
        </Menu>
      ) : (
        <section aria-labelledby="medication-status-heading" className="space-y-2" data-status-actions>
          <h3 id="medication-status-heading" className={TITLE_SECTION}>
            {t("status.title")}
          </h3>
          <p className="text-muted text-sm" data-status-now>
            {stoppedText(medication, undefined, words) ?? t("status.now")}
          </p>
          <div className="flex flex-wrap gap-2">
            {current ? (
              <>
                <Button size="sm" icon={CircleCheck} onClick={() => open("complete")}>
                  {t("status.complete")}
                </Button>
                <Button size="sm" icon={Ban} onClick={() => open("discontinue")}>
                  {t("status.discontinueMenu")}
                </Button>
              </>
            ) : (
              <Button size="sm" icon={RotateCcw} disabled={busy} onClick={restart}>
                {t("status.restart")}
              </Button>
            )}
            <Button
              variant="dangerQuiet"
              size="sm"
              icon={Trash2}
              className="ml-auto"
              onClick={() => open("remove")}
            >
              {t("status.deleteLong")}
            </Button>
          </div>
        </section>
      )}

      {layout === "menu" && manageTags && manage.sheet}

      {!shown && otherError && <Message tone="error">{otherError}</Message>}

      <ConfirmDialog
        open={shown === "complete"}
        title={t("status.completeTitle", { medication: title })}
        message={t("status.completeMessage")}
        confirmLabel={t("status.complete")}
        confirmDisabled={busy}
        onConfirm={() => submitStop("complete")}
        onClose={() => setDialog(null)}
      >
        {stopDay("complete", t("status.completedOn"))}
        {otherError && <Message tone="error">{otherError}</Message>}
      </ConfirmDialog>

      <ConfirmDialog
        open={shown === "discontinue"}
        title={t("status.discontinueTitle", { medication: title })}
        message={t("status.discontinueMessage")}
        confirmLabel={t("status.discontinue")}
        confirmDisabled={busy}
        onConfirm={() =>
          submitStop("discontinue", {
            [STATUS_FIELD.stopReason]: reason,
            [STATUS_FIELD.stopNote]: note,
          })
        }
        onClose={() => setDialog(null)}
      >
        <div data-discontinue-form>
          <ChoiceGroup
            name={STATUS_FIELD.stopReason}
            label={t("status.why")}
            options={MEDICATION_STOP_REASONS.map((value) => ({
              value,
              label: labelWords({ stopReason }, value, words),
            }))}
            value={reason}
            onChange={setReason}
            error={reasonError}
            required
          />
          <Field label={t("status.note")} kind="textarea">
            {(control) => (
              <textarea
                {...control}
                name={STATUS_FIELD.stopNote}
                rows={2}
                maxLength={MEDICATION_LIMITS.stopNote}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          {stopDay("discontinue", t("status.stoppedOn"))}
          {otherError && <Message tone="error">{otherError}</Message>}
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={shown === "remove"}
        title={t("status.deleteTitle", { medication: title })}
        message={pages(current ? "deleteWarning.current" : "deleteWarning.stopped")}
        confirmLabel={t("status.delete")}
        confirmDisabled={busy}
        onConfirm={() => submit("remove")}
        onClose={() => setDialog(null)}
      >
        <Notice tone="warning" data-medication-delete-warning="">
          <p className="font-semibold">{pages("deleteWarning.erased")}</p>
          <p className="mt-1">{pages("deleteWarning.details")}</p>
        </Notice>
        {otherError && <Message tone="error">{otherError}</Message>}
      </ConfirmDialog>
    </>
  );
}
