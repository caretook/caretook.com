import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { LinkProps } from "react-router";
import type { AccentOrNeutral } from "~/components/ui/accents";

import { Link } from "react-router";
import { IconChip } from "~/components/ui";

/**
 * A linked record's name off its own page: an icon chip (the record kind's)
 * and the name in the text's colour, underlined only on hover. One link, so
 * the chip is part of the tap target; `aria-label` and `data-*` go to it.
 */
export function RecordLink({
  icon,
  accent,
  children,
  ...link
}: {
  icon: LucideIcon;
  accent?: AccentOrNeutral;
  children: ReactNode;
  "aria-label"?: string;
  [data: `data-${string}`]: string | undefined;
} & Pick<LinkProps, "to" | "state" | "preventScrollReset" | "prefetch">) {
  return (
    <Link
      {...link}
      className="group text-base-content inline-flex max-w-full items-center gap-1.5 align-middle"
    >
      <IconChip icon={icon} accent={accent} size="sm" look="soft" />
      <span className="min-w-0 font-medium wrap-break-word group-hover:underline">{children}</span>
    </Link>
  );
}
