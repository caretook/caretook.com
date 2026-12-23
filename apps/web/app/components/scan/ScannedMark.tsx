import type { ReactNode } from "react";

import { scan } from "@caretook/data/i18n";
import { useState } from "react";
import { Badge } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A form's field that a scan filled (`scanned`), or proposes (`proposed`), with
 * its mark beside the label until the person changes it. Without `mark`, just the field.
 */
export function ScannedMark({
  mark,
  children,
}: {
  mark?: "scanned" | "proposed" | null;
  children: ReactNode;
}) {
  const t = useText(scan);
  const [changed, setChanged] = useState(false);
  if (!mark) return children;
  return (
    <div className="relative" data-scanned={changed ? undefined : mark} onInput={() => setChanged(true)}>
      {!changed && (
        <Badge tone="info" className="absolute end-0 top-1 z-1">
          {t(`mark.${mark}`)}
        </Badge>
      )}
      {children}
    </div>
  );
}
