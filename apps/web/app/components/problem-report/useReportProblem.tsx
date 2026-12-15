import type { SyncState } from "~/lib/sync";
import type * as Sheets from "./ReportSheet";

import { common, frame } from "@caretook/data/i18n";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog, LINK } from "~/components/ui";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { SUPPORT_EMAIL } from "~/lib/app-shell/supportEmail";
import { useText } from "~/lib/i18n/useText";
import { useSyncStateReader } from "~/lib/sync";

/** As it was opened: the sync state at the tap, and the sheet, or null when its code couldn't load. */
type Opened = { sync: SyncState | null; ReportSheet: typeof Sheets.ReportSheet | null };

/** Whether a sheet is loading or open, for the whole app: two taps (the menu's and a toast's) show one. */
let showing = false;

/**
 * "Report a problem", from anywhere in the app: `open` loads and shows the one
 * report sheet, and `sheet` is where it shows. If its code can't load, a
 * dialog gives the support address instead.
 */
export function useReportProblem(userId: string) {
  const t = useText(frame);
  const tc = useText(common);
  // Read at the tap, so the sheet has it on its first render (a reader mounting with it would start at null).
  const readSync = useSyncStateReader();
  const [opened, setOpened] = useState<Opened | null>(null);
  /** Whether this hook's `open` holds `showing`. */
  const holds = useRef(false);
  /** Once unmounted it has nowhere to show a sheet, so its `open` does nothing. */
  const mounted = useRef(false);
  const release = () => {
    if (!holds.current) return;
    holds.current = false;
    showing = false;
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
    };
  }, []);
  const close = () => {
    release();
    setOpened(null);
  };
  const open = () => {
    if (showing || !mounted.current) return;
    showing = true;
    holds.current = true;
    const sync = readSync();
    void optionalChunk(() => import("./loadReportSheet").then((m) => m.default())).then(
      ({ ReportSheet }) => setOpened({ sync, ReportSheet }),
      (error: unknown) => {
        console.warn("The problem report sheet didn't load", error);
        release();
        setOpened({ sync, ReportSheet: null });
      },
    );
  };
  if (!opened) return { open, sheet: null };
  const { ReportSheet } = opened;
  return {
    open,
    sheet: ReportSheet ? (
      <ReportSheet userId={userId} sync={opened.sync} onClose={close} />
    ) : (
      <ConfirmDialog
        open
        title={t("account.report")}
        message={t("reportFailed.message")}
        cancelLabel={tc("kit.close")}
        confirmLabel={t("reportFailed.again")}
        confirmVariant="primary"
        onConfirm={() => {
          close();
          open();
        }}
        onClose={close}
      >
        <a href={`mailto:${SUPPORT_EMAIL}`} className={LINK}>
          {SUPPORT_EMAIL}
        </a>
      </ConfirmDialog>
    ),
  };
}
