import type { PrintOptions } from "~/lib/native/print";

import { medicationPrint } from "@caretook/data/i18n";
import { useCallback, useRef, useState } from "react";
import { useText } from "~/lib/i18n/useText";
import { printPage } from "~/lib/native/print";

/**
 * Print the page shown: every Print under `/app`. `busy` from the press until
 * the phone's print dialog is up (a second press meanwhile does nothing);
 * `error` says so when it couldn't open, for the page's `Message`. `foot` is
 * the page's `usePrintFoot`, for the iPhone app, which draws it itself;
 * `landscape` asks that app's printer for sideways paper.
 */
export function usePrint({ foot, landscape = false }: PrintOptions = {}): {
  print: () => void;
  busy: boolean;
  error: string | null;
} {
  const t = useText(medicationPrint);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const opening = useRef(false);
  const { start, end } = foot ?? {};
  const print = useCallback(() => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setFailed(false);
    printPage({
      foot: start === undefined || end === undefined ? undefined : { start, end },
      landscape,
    })
      .catch((error: unknown) => {
        console.error("Print: the dialog didn't open", error);
        setFailed(true);
      })
      .finally(() => {
        opening.current = false;
        setBusy(false);
      });
  }, [start, end, landscape]);
  return { print, busy, error: failed ? t("controls.failed") : null };
}
