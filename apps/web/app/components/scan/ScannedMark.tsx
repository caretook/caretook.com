import type { ReactNode } from "react";

import { scan } from "@caretook/data/i18n";
import { CircleQuestionMark } from "lucide-react";
import { useState } from "react";
import { Badge } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * A form's field that a scan filled (`scanned`), filled without being sure (`doubt`, a "?"), or proposes
 * (`proposed`). A doubt and a proposal show their mark until the person changes the field: under it, which may be
 * half a phone wide, and beside a proposed group's heading. A scanned field shows none of its own: the form says
 * once that it was filled from a scan, to compare with the label (no field is called confirmed). Without `mark`,
 * just the field. `onChanged`: the person changed it.
 */
export function ScannedMark({
  mark,
  onChanged,
  children,
}: {
  mark?: "scanned" | "doubt" | "proposed" | null;
  onChanged?: () => void;
  children: ReactNode;
}) {
  const t = useText(scan);
  const [changed, setChanged] = useState(false);
  if (!mark) return children;
  return (
    <div
      className="relative"
      data-scanned={changed ? undefined : mark}
      onInput={() => {
        if (!changed) onChanged?.();
        setChanged(true);
      }}
    >
      {!changed && mark === "proposed" && (
        <Badge tone="info" className="absolute end-0 top-1 z-1">
          {t("mark.proposed")}
        </Badge>
      )}
      {children}
      {!changed && mark === "doubt" && (
        <Badge tone="warning" className="mt-1 gap-1">
          <CircleQuestionMark aria-hidden="true" className="size-3.5" />
          {t("mark.doubt")}
        </Badge>
      )}
    </div>
  );
}
