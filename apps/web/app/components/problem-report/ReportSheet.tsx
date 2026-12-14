import type { SendOutcome } from "~/lib/app-shell/sendReport";
import type { SyncState } from "~/lib/sync";

import { PROBLEM_MESSAGE_MAX, toBase64 } from "@caretook/data/domain";
import { common, frame, problemReport } from "@caretook/data/i18n";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useMatches } from "react-router";
import { Button, ConfirmDialog, Field, FormFooter, Message, Notice, Sheet } from "~/components/ui";
import { holdRefusedToast } from "~/lib/app-shell/refusedToast";
import { reportDetails } from "~/lib/app-shell/reportDetails";
import { sendReport } from "~/lib/app-shell/sendReport";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { discardReport, readReport, refusedReport } from "~/lib/app-shell/waitingReports";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { ReportDetails } from "./ReportDetails";
import { ReportPicture } from "./ReportPicture";

const subscribeOnline = (notify: () => void) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

/**
 * "Report a problem" (`useReportProblem` opens it): what happened, what goes
 * with it, and Send; then whether it was sent or waits on the device, said
 * here rather than in a toast, which an error screen has no place for. One
 * that didn't go keeps the words in the box. A picture is held in memory and
 * needs a connection: one that didn't go keeps it too, under the same report id. A report the server refused
 * earlier opens with its words, to send again as a new report or to discard.
 */
export function ReportSheet({
  userId,
  sync,
  onClose,
}: {
  userId: string;
  sync: SyncState | null;
  onClose: () => void;
}) {
  const t = useText(problemReport);
  const tf = useText(frame);
  const tc = useText(common);
  const matches = useMatches();
  // Taken once: what is shown is what is sent.
  const [details] = useState(() => reportDetails(sync, matches));
  const [before] = useState(() => refusedReport(userId));
  /** The refused report on the device that these words replace. */
  const [refusedId, setRefusedId] = useState(before?.id);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState(before?.message ?? "");
  const [wordless, setWordless] = useState(false);
  const [outcome, setOutcome] = useState<SendOutcome | null>(null);
  const [picture, setPicture] = useState<Uint8Array<ArrayBuffer> | null>(null);
  /** A try with a picture didn't get an answer: the server may hold it under this id. */
  const pictureTried = useRef(false);
  /** Counts the answers, so each shows as a new alert (a guard on closing reads a repeat as nothing new). */
  const [answers, setAnswers] = useState(0);
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const { saveOnce } = useSaveOnce(busy ? "submitting" : "idle", outcome);
  const done = outcome === "sent" || outcome === "waiting";

  useEffect(holdRefusedToast, []);

  const send = async () => {
    setBusy(true);
    setOutcome(null);
    const result = await sendReport(userId, {
      id,
      message,
      details,
      picture: picture ? toBase64(picture) : undefined,
    });
    const kept = readReport(userId, id) !== null;
    // The words are safe elsewhere now: the report they came from goes.
    if (refusedId !== undefined && (result === "sent" || kept)) discardReport(userId, refusedId);
    if (result === "refused" && kept) setRefusedId(id);
    if (picture && result === "unreachable") pictureTried.current = true;
    // The next try is a new report: the server won't take this one, or (another
    // tab sent it) already has it and would keep its first words. Not after a
    // picture's try that got no answer: the server may hold it, and only a
    // repeat under the same id, with a higher attempt, replaces it, so a
    // picture removed since goes too.
    if (!pictureTried.current || result === "sent" || result === "refused") {
      pictureTried.current = false;
      setId(crypto.randomUUID());
    }
    setAnswers((n) => n + 1);
    setOutcome(result);
    setBusy(false);
  };
  const submit = () => {
    const empty = message.trim() === "";
    setWordless(empty);
    if (!empty) saveOnce(() => void send());
  };

  return (
    <Sheet
      isOpen
      guardChanges={!done}
      onOpenChange={(open) => !open && onClose()}
      title={tf("account.report")}
    >
      {done ? (
        <Done onClose={onClose}>{t(outcome)}</Done>
      ) : (
        <form
          noValidate
          data-report-sheet=""
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {refusedId !== undefined && (
            <Notice
              tone="warning"
              data-report-again=""
              action={{ label: tc("kit.discard"), onAction: () => !busy && setDiscarding(true) }}
            >
              {t("refusedBefore")}
            </Notice>
          )}
          <Field
            kind="textarea"
            label={t("question")}
            help={t("leaveOut")}
            error={wordless ? t("needsWords") : undefined}
            required
          >
            {(control) => (
              <textarea
                {...control}
                name="message"
                rows={5}
                maxLength={PROBLEM_MESSAGE_MAX}
                value={message}
                readOnly={busy}
                onChange={(event) => {
                  setMessage(event.target.value);
                  setWordless(false);
                }}
              />
            )}
          </Field>
          <ReportDetails details={details} />
          <ReportPicture picture={picture} onChange={setPicture} offline={!online} busy={busy} />
          <Message key={answers} tone="error" data-report-failed={outcome ?? undefined}>
            {outcome &&
              t(outcome === "unreachable" && picture ? "unreachablePicture" : outcome, {
                email: SUPPORT_EMAIL,
              })}
          </Message>
          <FormFooter submitLabel={t("send")} busy={busy} busyLabel={t("sending")} />
          {/* Asked, like every loss of written words, rather than undone: the sheet closes, perhaps with no toasts to undo in. */}
          <ConfirmDialog
            open={discarding}
            title={t("discardTitle")}
            message={t("discardMessage")}
            cancelLabel={tc("kit.keepEditing")}
            confirmLabel={tc("kit.discard")}
            onConfirm={() => {
              if (refusedId !== undefined) discardReport(userId, refusedId);
              onClose();
            }}
            onClose={() => setDiscarding(false)}
          />
        </form>
      )}
    </Sheet>
  );
}

/** What became of the report, in the form's place. Its button takes the focus Send had, and reads the words out. */
function Done({ children, onClose }: { children: string; onClose: () => void }) {
  const tc = useText(common);
  const words = useId();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  return (
    <div className="space-y-4" data-report-done="">
      <Notice tone="success" role="none">
        <p id={words}>{children}</p>
      </Notice>
      <div className="flex justify-end">
        <Button ref={button} variant="primary" aria-describedby={words} onClick={onClose}>
          {tc("actions.done")}
        </Button>
      </div>
    </div>
  );
}
