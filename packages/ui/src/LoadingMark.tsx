import type { ReactNode } from "react";

export type LoadingMarkProps = {
  /** What's loading (a startup step's words): a polite status, named by it. */
  message: string;
  /** Shown after the message but not announced ("40%": the bar carries the number). */
  detail?: string;
  /** A progress bar under the message (value of 100), named by `label`; none without it. */
  progress?: { value: number; label: string };
  /** The app's mark over the spinner: its logo, `size-16` (an app with none: a rounded square, `fill-primary`). */
  mark: ReactNode;
  /** Classes for the outer element. */
  className?: string;
};

/**
 * The loading look for an app's start-up screen and full-page loads: the
 * mark over a spinner and the message, a status named by the message, and an
 * optional `<progress>` bar. Only the message is in the live region, so a step
 * change is announced and a percentage isn't. Plain classes on the theme
 * tokens, so it renders before any script runs; its container's CSS fades it
 * in and drops the spinner and the bar under reduced motion.
 */
export function LoadingMark({ message, detail, progress, mark, className = "" }: LoadingMarkProps) {
  return (
    <div className={`flex flex-col items-center gap-4 ${className}`.trim()}>
      {mark}
      <p className="text-muted flex max-w-sm items-center gap-2">
        <span className="loading loading-spinner loading-sm shrink-0" aria-hidden="true" />
        <span role="status" aria-label={message}>
          {message}
        </span>
        {detail && (
          <span aria-hidden="true" className="tabular-nums" data-loading-detail="">
            {detail}
          </span>
        )}
      </p>
      {progress && (
        <progress
          className="progress progress-primary w-48"
          value={progress.value}
          max={100}
          aria-label={progress.label}
        />
      )}
    </div>
  );
}
