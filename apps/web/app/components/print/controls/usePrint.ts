import { medicationPrint } from "@caretook/data/i18n";
import { useCallback, useRef, useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { printPage } from "~/lib/native/print";

/**
 * Print the page shown: every Print under `/app`. `busy` from the press until
 * the phone's print dialog is up (a second press meanwhile does nothing);
 * `error` says so when it couldn't open, for the page's `Message`.
 */
export function usePrint(): { print: () => void; busy: boolean; error: string | null } {
  const t = useText(medicationPrint);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const opening = useRef(false);
  const print = useCallback(() => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setFailed(false);
    printPage()
      .catch((error: unknown) => {
        console.error("Print: the dialog didn't open", error);
        setFailed(true);
      })
      .finally(() => {
        opening.current = false;
        setBusy(false);
      });
  }, []);
  return { print, busy, error: failed ? t("controls.failed") : null };
}
