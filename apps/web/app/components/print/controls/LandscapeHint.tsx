import { booklet } from "@caretook/data/i18n";
import { useSyncExternalStore } from "react";
import { needsLandscapeHint } from "~/lib/booklet/landscapeHint";
import { useText } from "~/lib/i18n/useText";
import { nativePlatform } from "~/lib/native/platform";

/** The line about choosing landscape paper, by the Print of every landscape sheet, in the browsers that don't turn it. */
export function LandscapeHint({ className = "" }: { className?: string }) {
  const t = useText(booklet);
  const needed = useSyncExternalStore(
    () => () => undefined,
    () => needsLandscapeHint(navigator.userAgent, navigator.maxTouchPoints, nativePlatform()),
    () => false,
  );
  if (!needed) return null;
  return (
    <p className={`text-muted text-sm ${className}`} data-landscape-hint="">
      {t("setup.landscapeHint")}
    </p>
  );
}
