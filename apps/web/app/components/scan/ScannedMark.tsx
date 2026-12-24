import type { ReactNode } from "react";

import { scan } from "@caretook/data/i18n";
import { CircleQuestionMark } from "lucide-react";
import { useState } from "react";
import { Badge } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A form's field that a scan filled (`scanned`), filled without being sure (`doubt`, a "?"), or proposes
 * (`proposed`), with its mark until the person changes it: under a field, which may be half a phone wide, and beside a proposed
 * group's heading. Without `mark`, just the field.
 */
export function ScannedMark({
  mark,
  children,
}: {
  mark?: "scanned" | "doubt" | "proposed" | null;
  children: ReactNode;
}) {
  const t = useText(scan);
  const [changed, setChanged] = useState(false);
  if (!mark) return children;
  return (
    <div className="relative" data-scanned={changed ? undefined : mark} onInput={() => setChanged(true)}>
      {!changed && mark === "proposed" && (
        <Badge tone="info" className="absolute end-0 top-1 z-1">
          {t("mark.proposed")}
        </Badge>
      )}
      {children}
      {!changed && mark === "scanned" && (
        <Badge tone="info" className="mt-1">
          {t("mark.scanned")}
        </Badge>
      )}
      {!changed && mark === "doubt" && (
        <Badge tone="warning" className="mt-1 gap-1">
          <CircleQuestionMark aria-hidden="true" className="size-3.5" />
          {t("mark.doubt")}
        </Badge>
      )}
    </div>
  );
}
