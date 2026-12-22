import type { ProviderType } from "@caretook/data/schema";
import type { LucideIcon } from "lucide-react";

import { providerParts } from "@caretook/data/i18n";
import {
  Building2,
  Fence,
  HandHeart,
  IdCard,
  Microscope,
  Pill,
  Smile,
  Star,
  Stethoscope,
  UserRound,
  UsersRound,
} from "lucide-react";
import { tagColorClass } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

export const PROVIDER_TYPE_ICONS: Record<ProviderType, LucideIcon> = {
  clinician: Stethoscope,
  practice: Building2,
  pharmacy: Pill,
  lab: Microscope,
  other: IdCard,
  aide: HandHeart,
  relative: UsersRound,
  friend: Smile,
  neighbor: Fence,
  person: UserRound,
};

/** Each type's color, from the tag palette (its contrast holds in both themes); Other and a person whose kind isn't set stay plain. */
const TYPE_COLOR: Record<ProviderType, string | null> = {
  clinician: "blue",
  practice: "violet",
  pharmacy: "jade",
  lab: "ochre",
  other: null,
  aide: "sky",
  relative: "orchid",
  friend: "coral",
  neighbor: "moss",
  person: null,
};

/** A type's fill classes, or null for a plain one. */
export const providerTypeFill = (type: ProviderType) => tagColorClass(TYPE_COLOR[type]) ?? null;

/**
 * A provider's one icon wherever providers are listed (B-2510): its type's
 * glyph in a circle of its type's color (`providerTypeFill`; Other and `person` plain),
 * faded when past, plain and faded when removed; with `primary` a small star
 * on its bottom right, named for screen readers (never on a past or removed one).
 * The circle is decorative: the name or the written type beside it says
 * what it is. The star scales with the circle, so chips get it too.
 */
export function ProviderTypeIcon({
  type,
  past = false,
  removed = false,
  primary = false,
  decorative = false,
  className = "size-9",
}: {
  type: ProviderType;
  past?: boolean;
  /** Deleted: plain and faded. */
  removed?: boolean;
  primary?: boolean | number | null;
  /** Inside a link's, chip's or checkbox's name: the star without its word, so the name stays the provider's. */
  decorative?: boolean;
  className?: string;
}) {
  const t = useText(providerParts);
  const Icon = PROVIDER_TYPE_ICONS[type];
  const fill = removed ? null : providerTypeFill(type);
  const faded = past || removed;
  const circle = (
    <span
      aria-hidden="true"
      data-provider-type={type}
      className={`grid shrink-0 place-items-center rounded-full ${fill ?? "bg-base-200 text-base-content"} ${className} ${faded ? "opacity-60" : ""}`}
    >
      <Icon className="size-4" />
    </span>
  );
  if (!primary || faded) return circle;
  return (
    <span className="relative flex shrink-0">
      {circle}
      <span
        className="absolute -right-[12%] -bottom-[6%] flex aspect-square w-[42%] min-w-2.5"
        title={t("primary")}
        data-primary=""
      >
        <Star aria-hidden="true" strokeWidth={2} className="fill-avatar-ochre text-base-100 size-full" />
        {!decorative && <span className="sr-only">{t("primary")}</span>}
      </span>
    </span>
  );
}
