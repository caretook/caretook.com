import { problemReport } from "@caretook/data/i18n";
import { useEffect, useRef } from "react";
import { toast } from "~/components/ui";
import { sendWaiting } from "~/lib/app-shell/sendReport";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { waitingReports } from "~/lib/app-shell/waitingReports";
import { useText } from "~/lib/i18n/useText";

/**
 * Sends `userId`'s problem reports waiting on the device, as the app opens and
 * as it comes back online, and says once each time the app opens that one was
 * refused, while it is kept. Draws nothing.
 */
export function ReportSender({ userId }: { userId: string }) {
  const t = useText(problemReport);
  const told = useRef(false);
  useEffect(() => {
    let live = true;
    const tellRefused = () => {
      if (!live || told.current || !waitingReports(userId).some((report) => report.refused !== undefined))
        return;
      told.current = true;
      toast({
        message: t("refusedToast", { email: SUPPORT_EMAIL }),
        timeout: null,
        data: { "data-report-refused": "" },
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
  }, [userId, t]);
  return null;
}
