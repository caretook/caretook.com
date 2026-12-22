import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { LoadingMark } from "~/components/brand";
import { appUrls } from "~/lib/app-shell/appUrls";
import { Button } from "@caretook/ui";
import { common } from "@caretook/data/i18n";
import { useText } from "~/lib/i18n/useText";

/** How long a load runs before the "taking a while" prompt shows (ms). */
export const PAGE_LOADING_SLOW_AFTER = 10_000;

export type PageLoadingProps = {
  /** What's loading ("Syncing your care groups…"): the status's name and its text. */
  message: string;
  /** Shown after the message, not announced (`LoadingMark`'s: a startup's "40%"). */
  detail?: string;
  /** A progress bar under the message (`LoadingMark`'s); none without it. */
  progress?: { value: number; label: string };
  /** Show Go back from the start, to cancel the load (it always shows once the load is slow). */
  back?: boolean;
  /** Go back's text ("Go back"). */
  backLabel?: string;
  /** Instead of the default (a step back in history, else the groups list). */
  onBack?: () => void;
  /** Milliseconds before the "taking a while" prompt (`PAGE_LOADING_SLOW_AFTER`); `null` never shows it. */
  slowAfter?: number | null;
  /** With it, a slow load offers Try again beside Go back. */
  onRetry?: () => void;
  /**
   * The start-up screen carried on (`brand/AppLoading`): the same place on the
   * screen, shown at once, the frame hidden until the load is slow, so the
   * change from one to the other can't be seen.
   */
  startup?: boolean;
  /** The prompt's text ("This is taking a while."). */
  slowMessage?: string;
  /** Data hooks (`data-*`). */
  [attr: `data-${string}`]: string | undefined;
};

/**
 * A full-page load inside the /app frame (B-908): the start-up screen's look
 * (`LoadingMark`: the mark, spinner and message), centred in the content
 * under the header, as the page's `main`. Like the start-up screen it stays
 * invisible for its first 300 ms (app.css's `[data-page-loading]`). After
 * `slowAfter` it says the load is taking a while and offers Go back, which
 * steps back in history when the app has any, else opens the groups list.
 * With `startup` it stands in for the start-up screen, which was already up.
 */
export function PageLoading({
  message,
  detail,
  progress,
  back = false,
  backLabel,
  onBack,
  slowAfter = PAGE_LOADING_SLOW_AFTER,
  slowMessage,
  onRetry,
  startup = false,
  ...data
}: PageLoadingProps) {
  const t = useText(common);
  const slow = useSlow(slowAfter);
  const goBack = useGoBack();
  return (
    <main
      {...data}
      data-page-loading=""
      data-page-loading-startup={startup ? (slow ? "slow" : "steady") : undefined}
      className={`grid place-items-center ${startup ? "fixed inset-0 p-6" : "min-h-[70dvh] px-4 py-10"}`}
    >
      <div className="relative flex flex-col items-center gap-4 text-center">
        <LoadingMark message={message} detail={detail} progress={progress} />
        {(back || slow) && (
          // Under the mark without moving it, when it's the start-up screen's.
          <div
            className={`flex flex-col items-center gap-4 ${startup ? "absolute top-full mt-4 w-max max-w-[80vw]" : ""}`}
          >
            {slow && (
              <p role="status" className="text-muted text-sm" data-page-loading-slow="">
                {slowMessage ?? t("kit.slow")}
              </p>
            )}
            <div className="flex items-center gap-3">
              {slow && onRetry && (
                <Button size="sm" variant="primary" onClick={onRetry} data-page-loading-retry="">
                  {t("kit.tryAgain")}
                </Button>
              )}
              <Button variant="outlined" size="sm" onClick={onBack ?? goBack} data-page-loading-back="">
                {backLabel ?? t("kit.goBack")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/** True once `after` ms have passed since mounting (never with `null`). */
function useSlow(after: number | null) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (after === null) return;
    const timer = setTimeout(() => setSlow(true), after);
    return () => clearTimeout(timer);
  }, [after]);
  return slow;
}

/**
 * Back in history when this app put an entry there (the router's first
 * entry has the key "default"), else to the groups list.
 */
function useGoBack() {
  const navigate = useNavigate();
  const { key } = useLocation();
  return () => {
    if (key === "default") void navigate(appUrls.groupList());
    else void navigate(-1);
  };
}
