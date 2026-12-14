import { problemReport } from "@caretook/data/i18n";
import { useEffect, useEffectEvent, useRef } from "react";
import { useReportProblem } from "~/components/problem-report";
import { dismissRefusedToast, refusedToast } from "~/lib/app-shell/refusedToast";
import { sendWaiting } from "~/lib/app-shell/sendReport";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { refusedReport } from "~/lib/app-shell/waitingReports";
import { useText } from "~/lib/i18n/useText";

/**
 * Sends `userId`'s problem reports waiting on the device, as the app opens and
 * as it comes back online, and says once each time the app opens that one was
 * refused, while it is kept, with a button that opens it in the report sheet.
 * `quiet`, it only sends: on the error screen, which shows no toasts, so the
 * layout's own says it once that is back.
 */
export function ReportSender({ userId, quiet = false }: { userId: string; quiet?: boolean }) {
  const t = useText(problemReport);
  const told = useRef(false);
  const { open, sheet } = useReportProblem(userId);
  const openSheet = useEffectEvent(open);
  useEffect(() => {
    let live = true;
    const tellRefused = () => {
      if (quiet || !live || told.current || refusedReport(userId) === undefined) return;
      told.current = refusedToast({
        message: t("refusedToast", { email: SUPPORT_EMAIL }),
        action: { label: t("refusedOpen"), onAction: () => openSheet() },
      });
    };
    const run = () => void sendWaiting(userId).then(tellRefused);
    tellRefused();
    run();
    window.addEventListener("online", run);
    return () => {
      live = false;
      window.removeEventListener("online", run);
    };
  }, [userId, quiet, t]);
  // Gone, its toast's button would do nothing: the next one mounted says it afresh.
  useEffect(
    () => () => {
      dismissRefusedToast();
      told.current = false;
    },
    [],
  );
  return sheet;
}
