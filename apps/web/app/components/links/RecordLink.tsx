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
 * `mark` is a record's own mark in the chip's place (a provider's kind in its color).
 * In a run of links, `comma` puts one right after the name's last word, on its
 * line however the name wraps, outside the link's name and its underline.
 * `oneLine`: a long name is cut with an ellipsis, in a flex row, instead of wrapping.
 */
export function RecordLink({
  icon,
  mark,
  accent,
  comma = false,
  oneLine = false,
  children,
  ...link
}: {
  icon?: LucideIcon;
  mark?: ReactNode;
  accent?: AccentOrNeutral;
  comma?: boolean;
  oneLine?: boolean;
  children: ReactNode;
  "aria-label"?: string;
  [data: `data-${string}`]: string | undefined;
} & Pick<LinkProps, "to" | "state" | "preventScrollReset" | "prefetch">) {
  return (
    <Link
      {...link}
      className={`group text-base-content inline-flex max-w-full items-center gap-1.5 align-middle ${oneLine ? "min-w-0" : ""}`}
    >
      {mark}
      {icon && <IconChip icon={icon} accent={accent} size="sm" look="soft" />}
      {comma ? (
        <span className="min-w-0 font-medium wrap-break-word">
          <span className="group-hover:underline">{children}</span>
          <span aria-hidden="true" className="font-normal after:content-[',']" data-comma />
        </span>
      ) : (
        <span
          className={`min-w-0 font-medium group-hover:underline ${oneLine ? "truncate" : "wrap-break-word"}`}
        >
          {children}
        </span>
      )}
    </Link>
  );
}
