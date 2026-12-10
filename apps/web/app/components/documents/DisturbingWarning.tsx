import type { ReactNode } from "react";

import { profilePages } from "@caretook/data/i18n";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button, ICON } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The one display of a picture marked disturbing: an alert icon and the
 * reason in the picture's place, with Show, which reveals `children` (the
 * picture) for as long as this view stays mounted. `compact` (a thumbnail):
 * the icon alone in the thumbnail's place, named by the reason, no Show (the
 * row opens the file).
 */
export function DisturbingWarning({
  reason,
  children,
  compact = false,
}: {
  reason: string;
  children: ReactNode;
  compact?: boolean;
}) {
  const t = useText(profilePages);
  const [shown, setShown] = useState(false);
  if (compact)
    return (
      <span
        role="img"
        aria-label={t("documents.disturbing.marked", { reason })}
        className="text-faint flex size-full items-center justify-center"
        data-disturbing-warning="compact"
      >
        <TriangleAlert className={ICON} aria-hidden="true" />
      </span>
    );
  if (shown) return children;
  return (
    <div
      className="bg-base-300/40 flex flex-col items-center gap-3 rounded-lg p-6 text-center"
      data-disturbing-warning=""
    >
      <TriangleAlert className="text-faint size-10" aria-hidden="true" />
      <p className="font-medium">{t("documents.disturbing.warning")}</p>
      <p className="text-muted wrap-break-word" data-disturbing-reason="">
        {reason}
      </p>
      <Button onClick={() => setShown(true)} data-disturbing-show="">
        {t("documents.disturbing.show")}
      </Button>
    </div>
  );
}
