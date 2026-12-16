import type { ProviderType } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";

import { providerParts } from "@caretook/data/i18n";
import { Building2, Pill, Star, Stethoscope, UserRound } from "lucide-react";
import { tagColorClass } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

export const PROVIDER_TYPE_ICONS: Record<ProviderType, LucideIcon> = {
  clinician: Stethoscope,
  practice: Building2,
  pharmacy: Pill,
  other: UserRound,
};

/** Each type's color, from the tag palette (its contrast holds in both themes); Other stays plain. */
const TYPE_COLOR: Record<ProviderType, string | null> = {
  clinician: "blue",
  practice: "violet",
  pharmacy: "jade",
  other: null,
};

/** A type's fill classes, or null for Other. */
export const providerTypeFill = (type: ProviderType) => tagColorClass(TYPE_COLOR[type]) ?? null;

/**
 * A provider's one icon wherever providers are listed (B-2510): its type's
 * glyph in a circle of its type's color (`providerTypeFill`; Other, past
 * and removed plain, past faded), and with `primary` a small star on its
 * bottom right, named for screen readers (a past one is never marked).
 * The circle is decorative: the name or the written type beside it says
 * what it is. The star is meant for icons of `size-7` and up; smaller
 * chips leave `primary` off.
 */
export function ProviderTypeIcon({
  type,
  past = false,
  primary = false,
  className = "size-9",
}: {
  type: ProviderType;
  past?: boolean;
  primary?: boolean | number;
  className?: string;
}) {
  const t = useText(providerParts);
  const Icon = PROVIDER_TYPE_ICONS[type];
  const fill = past ? null : providerTypeFill(type);
  const circle = (
    <span
      aria-hidden="true"
      data-provider-type={type}
      className={`grid shrink-0 place-items-center rounded-full ${fill ?? "bg-base-200 text-base-content"} ${className} ${past ? "opacity-60" : ""}`}
    >
      <Icon className="size-4" />
    </span>
  );
  if (!primary || past) return circle;
  return (
    <span className="relative flex shrink-0">
      {circle}
      <span className="absolute -right-1 -bottom-0.5 flex" title={t("primary")} data-primary="">
        <Star aria-hidden="true" strokeWidth={2} className="fill-avatar-ochre text-base-100 size-3.5" />
        <span className="sr-only">{t("primary")}</span>
      </span>
    </span>
  );
}
