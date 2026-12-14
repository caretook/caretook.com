import type { ToastAction } from "~/components/ui";

import { dismissToast, toast } from "~/components/ui";

// The toast about a refused problem report (`ReportSender`) and the report
// sheet, which shows that report itself: never both at once, so the toast's
// button never opens a second sheet.

let sheetOpen = false;
let shown: string | null = null;

/** Say a report was refused; false, saying nothing, while the sheet is open. */
export const refusedToast = (said: { message: string; action: ToastAction }) => {
  if (sheetOpen) return false;
  shown = toast({ ...said, timeout: null, data: { "data-report-refused": "" } });
  return true;
};

/** The sheet is open: the toast goes, and none comes until the returned function runs. */
export const holdRefusedToast = () => {
  sheetOpen = true;
  if (shown !== null) dismissToast(shown);
  shown = null;
  return () => void (sheetOpen = false);
};
