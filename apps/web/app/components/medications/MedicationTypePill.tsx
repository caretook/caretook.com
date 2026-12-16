import type { MedicationType } from "@caretook/data/schema";
import type { ComponentProps } from "react";

import { medicationType, medicationTypeBadge } from "@caretook/data/labels/medicationTypes";
import { tagColorClass } from "~/components/ui";
import { labelWords } from "@caretook/data/i18n";
import { useWords } from "~/lib/i18n/useWords";
import { MedicationIcon } from "./MedicationIcon";

/** Each type's color, from the tag palette (its contrast holds in both themes); Other stays plain. */
const TYPE_COLOR: Record<MedicationType, string | null> = {
  prescription: "blue",
  otc: "jade",
  supplement: "ochre",
  other: null,
};

/** A type's fill classes (the icon's), or null for Other. */
export const medicationTypeFill = (type: MedicationType) => tagColorClass(TYPE_COLOR[type]) ?? null;

/**
 * Its pill's: a lighter, opaque tint of the icon's color (a quarter of it
 * over the page), edged in the full color, with the page's text (B-2502).
 * Whole class names, so Tailwind finds them.
 */
const PILL_FILL: Record<MedicationType, string> = {
  prescription:
    "border-avatar-blue bg-[color-mix(in_oklab,var(--color-avatar-blue)_25%,var(--color-base-100))] text-base-content",
  otc: "border-avatar-jade bg-[color-mix(in_oklab,var(--color-avatar-jade)_25%,var(--color-base-100))] text-base-content",
  supplement:
    "border-avatar-ochre bg-[color-mix(in_oklab,var(--color-avatar-ochre)_25%,var(--color-base-100))] text-base-content",
  other: "border-base-300 bg-base-100 text-muted",
};

/**
 * A medication's type as a small sub-pill on its icon's corner (B-2502): a
 * short word ("Rx", "OTC", "Sup", "?") in a light tint of the type's color, the icon in its full color,
 * so the color keys the type at a glance; a screen reader hears the type's full name.
 * One size smaller than `Badge` and opaque, on purpose: it sits over the
 * icon's edge. `small` scales it to a `size-6` icon (the timeline's);
 * `decorative` leaves out the screen reader's name (the row says what it is).
 */
export function MedicationTypePill({
  type,
  small = false,
  decorative = false,
}: {
  type: MedicationType;
  small?: boolean;
  decorative?: boolean;
}) {
  const words = useWords();
  const label = labelWords({ medicationType }, type, words);
  return (
    <span
      className={`ring-base-100 block rounded-full border font-semibold ${small ? "px-0.5 text-[8px] leading-2.5 ring-1" : "px-1 text-[10px] leading-3.5 ring-2"} ${PILL_FILL[type]}`}
      title={label}
      data-medication-type={type}
    >
      <span aria-hidden="true">{labelWords({ medicationTypeBadge }, type, words)}</span>
      {!decorative && <span className="sr-only">{label}</span>}
    </span>
  );
}

/**
 * A medication's one icon wherever medications show (B-2510; as providers'
 * `ProviderTypeIcon`): `MedicationIcon` in its type's color with the type's
 * sub-pill on its bottom right. Stopped (completed, discontinued): the same,
 * faded, as a past provider; removed: plain, no pill; untyped: the plain tint.
 */
export function MedicationTypeIcon({
  type,
  muted = false,
  removed = false,
  decorative = false,
  size,
}: {
  type: MedicationType | null | undefined;
  muted?: boolean;
  removed?: boolean;
  decorative?: boolean;
  size?: ComponentProps<typeof MedicationIcon>["size"];
}) {
  const colored = !!type && !removed;
  return (
    <span className={`relative flex shrink-0 ${muted && colored ? "opacity-60" : ""}`}>
      <MedicationIcon
        muted={muted && !colored}
        fill={colored ? medicationTypeFill(type) : null}
        size={size}
      />
      {colored && (
        <span className={`absolute ${size === "size-6" ? "-right-1.5 -bottom-1" : "-right-2 -bottom-1.5"}`}>
          <MedicationTypePill type={type} small={size === "size-6"} decorative={decorative} />
        </span>
      )}
    </span>
  );
}
