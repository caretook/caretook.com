import type { SendOutcome } from "~/lib/app-shell/sendReport";
import type { SyncState } from "~/lib/sync";
import type { Picture } from "./preparePicture";

import { PROBLEM_MESSAGE_MAX } from "@caretook/data/domain";
import { common, frame, problemReport } from "@caretook/data/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { useMatches } from "react-router";
import {
  Button,
  CheckField,
  ConfirmDialog,
  Field,
  FormFooter,
  Message,
  Notice,
  Sheet,
} from "~/components/ui";
import { holdRefusedToast } from "~/lib/app-shell/refusedToast";
import { reportDetails } from "~/lib/app-shell/reportDetails";
import { sendReport } from "~/lib/app-shell/sendReport";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { useBrowserOnline } from "~/lib/app-shell/useBrowserOnline";
import { discardReport, readReport, refusedReport } from "~/lib/app-shell/waitingReports";
import { useSaveOnce } from "~/lib/core/useSaveOnce";
import { useText } from "~/lib/i18n/useText";
import { ReportDetails } from "./ReportDetails";
import { ReportPicture } from "./ReportPicture";

/**
 * "Report a problem" (`useReportProblem` opens it): what happened, what goes
 * with it, and Send; then whether it was sent or waits on the device, said
 * here rather than in a toast, which an error screen has no place for. One
 * that didn't go keeps the words in the box, and the picture, which is only
 * ever held here: it needs a connection. Whether the team may email them
 * about it is asked, unticked. A report the server refused earlier opens with
 * its words and that answer, to send again as a new report or to discard.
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
  const [mayEmail, setMayEmail] = useState(before?.mayEmail === true);
  const [wordless, setWordless] = useState(false);
  const [outcome, setOutcome] = useState<SendOutcome | null>(null);
  /** Counts the answers: each is a new alert, as the sheet takes the same words in the same one for old news and closes unasked. */
  const [answers, setAnswers] = useState(0);
  const [picture, setPicture] = useState<Picture | null>(null);
  /** A picked picture is being prepared: Send waits, so it isn't left behind. */
  const [reading, setReading] = useState(false);
  /** A try with a picture got no answer: the server may hold it under this id. */
  const pictureTried = useRef(false);
  const online = useBrowserOnline();
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const { saveOnce } = useSaveOnce(busy ? "submitting" : "idle", outcome);
  const done = outcome === "sent" || outcome === "waiting";

  useEffect(holdRefusedToast, []);

  const send = async () => {
    setBusy(true);
    setOutcome(null);
    const result = await sendReport(userId, { id, message, details, picture: picture?.base64, mayEmail });
    const kept = readReport(userId, id) !== null;
    // The words are safe elsewhere now: the report they came from goes.
    if (refusedId !== undefined && refusedId !== id && (result === "sent" || kept))
      discardReport(userId, refusedId);
    if (result === "refused" && kept) setRefusedId(id);
    if (picture && result === "unreachable") pictureTried.current = true;
    // The next try is a new report: the server won't take this one, or (another
    // tab sent it) already has it and would keep its first words. But once the
    // server may hold a picture, only a later try at the same report replaces
    // it, so one removed here since is gone there too.
    if (!pictureTried.current) setId(crypto.randomUUID());
    setAnswers((n) => n + 1);
    setOutcome(result);
    setBusy(false);
  };
  const changePicture = (next: Picture | null) => {
    setPicture(next);
    // The last answer was about the report as it was.
    setOutcome(null);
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
          <ReportPicture
            picture={picture}
            onChange={changePicture}
            reading={reading}
            onReading={setReading}
            offline={!online}
            busy={busy}
          />
          <CheckField
            name="mayEmail"
            label={t("mayEmail")}
            checked={mayEmail}
            disabled={busy}
            onChange={(event) => setMayEmail(event.target.checked)}
          />
          <Message key={answers} tone="error" data-report-failed={outcome ?? undefined}>
            {outcome &&
              t(outcome === "unreachable" && picture ? "unreachablePicture" : outcome, {
                email: SUPPORT_EMAIL,
              })}
          </Message>
          <FormFooter submitLabel={t("send")} busy={busy} busyLabel={t("sending")} submitDisabled={reading} />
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
