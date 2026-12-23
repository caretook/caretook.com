import type { ProviderType } from "@caretook/data/schema";

import { providerParts } from "@caretook/data/i18n";
import { Star } from "lucide-react";
import { tagColorClass } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { PROVIDER_TYPE_ICONS } from "./providerTypeIcons";

/** Each type's color, from the tag palette (its contrast holds in both themes); Other and a person or place whose kind isn't set stay plain. */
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
  place: null,
};

/** A plain one's: in light a step off the page band (the quiet buttons' fill is the band's own color), in dark that fill. */
export const PLAIN_FILL = "text-base-content bg-[light-dark(var(--color-base-300),var(--color-quiet-dark))]";

/** A type's fill classes, or null for a plain one. */
export const providerTypeFill = (type: ProviderType) => tagColorClass(TYPE_COLOR[type]) ?? null;

/**
 * A provider's one icon wherever providers are listed (B-2510): its type's
 * glyph in a circle of its type's color (`providerTypeFill`; Other, `person` and `place` plain),
 * faded when past, plain and faded when removed; with `primary` a small star
 * on its bottom right, named for screen readers (never on a past or removed one).
 * Plain (`PLAIN_FILL`) shows as a circle on a card and on the page band, in both themes.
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
      className={`grid shrink-0 place-items-center rounded-full ${fill ?? PLAIN_FILL} ${className} ${faded ? "opacity-60" : ""}`}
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
