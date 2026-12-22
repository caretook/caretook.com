import { lazy, Suspense, useEffect } from "react";
import { useRevalidator } from "react-router";
import { PageLoading } from "~/components/ui";
import { useLanguage } from "~/lib/i18n/useText";
import { firstSyncActions, useFirstSyncDone } from "~/lib/sync";
import { showsFirstSyncNumbers } from "~/lib/sync/firstSyncNumbers";
import { recoverFirstSync, retryFirstSync } from "~/lib/sync/firstSyncRecovery";
import { startupDisplay, useStartup } from "~/lib/sync/startup";

const FirstSyncNumbers = lazy(() =>
  import("./FirstSyncNumbers").then((m) => ({ default: m.FirstSyncNumbers })),
);

/**
 * A new device's first sync is taking a while: say so instead of showing an
 * empty (or "not found") screen, and rerun the loaders once it's done.
 * The start-up screen carried on (`PageLoading`'s `startup`) at its sync step
 * (`lib/sync/startup`, B-957): "Syncing your care groups… 40%" and the bar,
 * moving with the download. A download that stands still is recovered
 * (`lib/sync/firstSyncRecovery`), and once slow it offers Try again (B-2845).
 */
export function FirstSyncPending({ actions = firstSyncActions }: { actions?: typeof firstSyncActions }) {
  const done = useFirstSyncDone();
  const { revalidate } = useRevalidator();
  const startup = useStartup("sync");
  const display = startupDisplay(startup, useLanguage());
  useEffect(() => {
    if (done) void revalidate();
  }, [done, revalidate]);
  // From the start again each time the download moves.
  useEffect(() => (done ? undefined : recoverFirstSync(actions)), [done, startup.download, actions]);
  return (
    <>
      <PageLoading {...display} startup onRetry={() => retryFirstSync(actions)} data-first-sync-pending="" />
      {showsFirstSyncNumbers(import.meta.env.BUILD_TARGET, import.meta.env.APP_ENV) && !done && (
        <Suspense fallback={null}>
          <FirstSyncNumbers />
        </Suspense>
      )}
    </>
  );
}
