import type { LucideIcon } from "lucide-react";

import { Pill } from "lucide-react";

/** The glyph inside `MedicationIcon`, for places that take a bare icon (the "Link to" box's options). */
export const MEDICATION_GLYPH: LucideIcon = Pill;

/**
 * A medication's one icon: the pill in a circle, the primary tint, muted
 * (faint on a quiet fill) when it's stopped or removed; `fill` (a type's
 * color, `medicationTypeFill`) in place of the tint. Decorative: the name
 * beside it says what it is.
 */
export function MedicationIcon({
  muted = false,
  fill = null,
  size = "size-8",
}: {
  muted?: boolean;
  fill?: string | null;
  /** The circle's size class; the glyph follows it at `size-6`. */
  size?: "size-6" | "size-8" | "size-9";
}) {
  return (
    <span
      aria-hidden="true"
      className={`grid ${size} shrink-0 place-items-center rounded-full ${muted ? "bg-base-200 text-faint" : (fill ?? "bg-primary/15 text-primary-ink")}`}
      data-medication-icon=""
    >
      <MEDICATION_GLYPH className={size === "size-6" ? "size-3.5" : "size-4"} />
    </span>
  );
}
