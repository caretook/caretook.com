import type { ReactNode } from "react";

import { scan } from "@caretook/data/i18n";
import { CircleQuestionMark } from "lucide-react";
import { useState } from "react";
import { Badge } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * The one mark of a value a scan read without being sure: an amber "?". With its words ("Not sure: check it")
 * under a form's field; `compact`, the "?" alone beside a value, the words as its name. `quiet`: the place it
 * stands in already says the doubt to a screen reader (a button's own name), so the mark is only seen. Every
 * screen that shows a scanned value draws this one: the scan's rows, each check, the form.
 */
export function DoubtMark({
  compact,
  quiet,
  words,
  className = "",
  ...data
}: {
  compact?: boolean;
  quiet?: boolean;
  /** Other words beside the "?" (a row's "Check this row"). */
  words?: ReactNode;
  className?: string;
  [key: `data-${string}`]: string | undefined;
}) {
  const t = useText(scan);
  if (!compact)
    return (
      <Badge tone="warning" className={`gap-1 ${className}`} data-doubt-mark="words" {...data}>
        <CircleQuestionMark aria-hidden="true" className="size-3.5" />
        {words ?? t("mark.doubt")}
      </Badge>
    );
  return (
    <CircleQuestionMark
      {...data}
      {...(quiet ? { "aria-hidden": true } : { role: "img", "aria-label": t("mark.doubt") })}
      data-doubt-mark="compact"
      // A place with larger print gives its own size.
      className={`text-warning-ink shrink-0 ${className.includes("size-") ? "" : "size-4"} ${className}`.trim()}
    />
  );
}

/**
 * A form's field that a scan filled (`scanned`), filled without being sure (`doubt`, a "?"), or proposes
 * (`proposed`), with its mark until the person changes the field: under it, which may be half a phone wide, and
 * beside a proposed group's heading. A scanned field's mark says only where the value came from, never that it is
 * right: on a form partly typed, or on another tab, it tells a scanned value from a typed one; the "?" is what
 * asks for a look. Without `mark`, just the
 * field. `note`: what stands under a field in doubt in place of the "?" and its words. `onChanged`: the person
 * changed it.
 */
export function ScannedMark({
  mark,
  field,
  note,
  onChanged,
  children,
}: {
  mark?: "scanned" | "doubt" | "proposed" | null;
  /** Which of the form's fields this is, for what leads the eye to it (the form's "Check:" line). */
  field?: string;
  note?: ReactNode;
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
      data-scanned-field={field}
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
      {!changed && mark === "scanned" && (
        <Badge tone="info" className="mt-1">
          {t("mark.scanned")}
        </Badge>
      )}
      {!changed && mark === "doubt" && (note ?? <DoubtMark className="mt-1" />)}
    </div>
  );
}
