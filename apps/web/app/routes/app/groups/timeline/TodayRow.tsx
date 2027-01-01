import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { TodayStatus } from "./todayStatus";

import { timelineToday } from "@caretook/data/i18n";
import { BellRing, ChevronRight, OctagonAlert, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { ICON, ICON_SM, Skeleton } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { STALE } from "./layout";

/**
 * Each status's look: a tinted row in the theme's colour, its own icon (so
 * it never rests on colour alone); its words for screen readers are
 * `row.status.<status>`.
 */
export const STATUS_LOOK: Record<
  Exclude<TodayStatus, "neutral">,
  { row: string; icon: string; Icon: LucideIcon }
> = {
  error: { row: "bg-error/10", icon: "text-error-ink", Icon: OctagonAlert },
  warning: { row: "bg-warning/10", icon: "text-warning-ink", Icon: TriangleAlert },
  info: { row: "bg-info/10", icon: "text-info-ink", Icon: BellRing },
};

/** The card's rows are this tall at least, and so is a row's skeleton (nothing moves when it answers). */
const ROW_HEIGHT = "min-h-9";

/** The row's end, See all: a quiet link. */
const END_LOOK = "link-hover text-muted inline-flex shrink-0 items-center text-xs whitespace-nowrap";

/**
 * See all beside a button, on a phone: its chevron alone, where the other rows' are, so the row's words keep the
 * width. Its 44px tap area runs to the card's edge, and ends short of the button.
 */
const END_BESIDE_ACTION =
  "max-sm:relative max-sm:-me-3 max-sm:w-11 max-sm:justify-end max-sm:self-stretch max-sm:pe-3 max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:top-1/2 max-sm:before:h-11 max-sm:before:-translate-y-1/2";

/** The least width a row's words keep beside a button: with less (the narrowest phones), the button goes under them. */
const WORDS_BESIDE_ACTION = "min-w-40";

/** A row's place while nothing is known yet (a first visit this session). */
export function TodayRowSkeleton({ row }: { row: string }) {
  return (
    <li aria-hidden="true" data-today-skeleton={row}>
      <div className={`${ROW_HEIGHT} flex items-center px-3`}>
        <Skeleton lines={1} className="w-2/3" />
      </div>
    </li>
  );
}

/**
 * One row of the Today card: the row's icon (its status's icon while it has
 * one, else the row's own in `iconClass`), the content, an optional action,
 * and "See all ›" to the row's full view (on a phone the chevron alone beside an action). A row with See all keeps its content
 * on one cut-off line; without it (vitals) the content may be any height, the
 * icon level with its first line. `stale` dims it (remembered, not yet
 * confirmed: `data-stale`), and `below` sits under the line (a status or an
 * Undo).
 */
export function TodayRow({
  row,
  status,
  Icon,
  iconClass = "text-muted",
  action,
  below,
  stale = false,
  children,
  ...end
}: {
  /** `data-today-row`: vitals, appointment, medications or todos. */
  row: string;
  status: TodayStatus;
  Icon: LucideIcon;
  iconClass?: string;
  action?: ReactNode;
  below?: ReactNode;
  stale?: boolean;
  children: ReactNode;
} & (
  | {
      /** The row's full view. */
      seeAll: string;
      /** Its name for screen readers: "See all vitals". */
      seeAllLabel: string;
    }
  | {
      seeAll?: never;
      seeAllLabel?: never;
    }
)) {
  const t = useText(timelineToday);
  const look = status === "neutral" ? null : STATUS_LOOK[status];
  const Shown = look?.Icon ?? Icon;
  const oneLine = end.seeAll !== undefined;
  const seeAllLink = end.seeAll !== undefined && (
    <Link
      to={end.seeAll}
      className={`${END_LOOK} ${action ? END_BESIDE_ACTION : ""}`}
      aria-label={end.seeAllLabel}
      data-see-all
    >
      <span className={action ? "max-sm:hidden" : undefined}>{t("row.seeAll")}</span>
      <ChevronRight className={ICON_SM} aria-hidden="true" />
    </Link>
  );
  return (
    <li
      data-today-row={row}
      data-status={status}
      data-stale={stale ? "" : undefined}
      className={`${look?.row ?? ""} ${stale ? STALE : ""}`}
    >
      <div
        className={`${ROW_HEIGHT} flex gap-x-2 px-3 text-sm ${oneLine ? "items-center" : "items-start py-1"} ${action ? "flex-wrap" : ""}`}
      >
        <Shown
          // Without See all, the margin centres the icon on the first line (the line's `py-1` and half its height).
          className={`${ICON} shrink-0 ${oneLine ? "" : "mt-1.5"} ${look?.icon ?? iconClass}`}
          aria-hidden="true"
          data-status-icon={look ? status : undefined}
        />
        {/* `relative`: an sr-only text inside is absolute, so without it the line's overflow doesn't clip it; past a
            long title it then widened the whole page (a sideways scroll on phones), collapsed or not. */}
        <div
          className={`relative flex-1 py-1 ${oneLine ? "truncate" : ""} ${action ? WORDS_BESIDE_ACTION : "min-w-0"}`}
          data-today-line
        >
          {look && (
            <span className="sr-only" data-status-text>
              {t(`row.status.${status as Exclude<TodayStatus, "neutral">}`)}:{" "}
            </span>
          )}
          {children}
        </div>
        {action ? (
          // One group, so the two go under the words together.
          <div className={`${ROW_HEIGHT} ms-auto flex shrink-0 items-center gap-x-2`}>
            {action}
            {seeAllLink}
          </div>
        ) : (
          seeAllLink
        )}
      </div>
      {below}
    </li>
  );
}
