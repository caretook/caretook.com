import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { TodayStatus } from "./todayStatus";

import { timelineToday } from "@caretook/data/i18n";
import { BellRing, ChevronRight, OctagonAlert, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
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

/** The row's end, See all or Show all: the same quiet link look. */
const END_LOOK = "link-hover text-muted inline-flex shrink-0 items-center text-xs whitespace-nowrap";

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
 * one, else the row's own in `iconClass`), the content on one line, an
 * optional action, and "See all ›" to the row's full view, the same on every
 * row. An `expandable` row (vitals, B-186) has no See all: while its line
 * doesn't fit, a "Show all" button wraps it in place ("Show less" folds it
 * back); when it fits there's no button. `stale` dims it (remembered, not
 * yet confirmed: `data-stale`), and `below` sits under the line (a status or
 * an Undo).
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
      expandable?: never;
    }
  | {
      /** Show all in place instead of See all. */
      expandable: true;
      seeAll?: never;
      seeAllLabel?: never;
    }
)) {
  const t = useText(timelineToday);
  const look = status === "neutral" ? null : STATUS_LOOK[status];
  const Shown = look?.Icon ?? Icon;
  const lineId = useId();
  const line = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const canExpand = end.expandable === true;

  // Whether the one line cuts its content off: measured while it's one line
  // (once open it wraps, so it would always fit), whenever its width changes
  // and whenever its content does (new readings don't resize it): the second
  // runs in an effect after paint, with no mutation observer reading layout.
  useEffect(() => {
    const el = line.current;
    if (!el || !canExpand || expanded) return;
    const resized = new ResizeObserver(() => setOverflows(el.scrollWidth > el.clientWidth));
    resized.observe(el);
    return () => resized.disconnect();
  }, [canExpand, expanded]);
  // The line's shown content: children are new elements each render, so this runs after every render but
  // compares the line's text (`textContent`, no layout read) with the text it last measured, and reads
  // layout only when that changed. Opening the row (or a row that can't expand) forgets it, so folding back
  // measures again.
  const measuredText = useRef<string | null>(null);
  useEffect(() => {
    const el = line.current;
    if (!el || !canExpand || expanded) {
      measuredText.current = null;
      return;
    }
    const text = el.textContent;
    if (text === measuredText.current) return;
    measuredText.current = text;
    const next = el.scrollWidth > el.clientWidth;
    setOverflows((was) => (was === next ? was : next));
  }, [canExpand, expanded, children]);

  return (
    <li
      data-today-row={row}
      data-status={status}
      data-stale={stale ? "" : undefined}
      className={`${look?.row ?? ""} ${stale ? STALE : ""}`}
    >
      <div className={`${ROW_HEIGHT} flex items-center gap-2 px-3 text-sm`}>
        <Shown
          className={`${ICON} shrink-0 ${look?.icon ?? iconClass}`}
          aria-hidden="true"
          data-status-icon={look ? status : undefined}
        />
        {/* `relative`: an sr-only text inside is absolute, so without it the line's overflow doesn't clip it; past a
            long title it then widened the whole page (a sideways scroll on phones), collapsed or not. */}
        <div
          ref={line}
          id={lineId}
          className={`relative min-w-0 flex-1 py-1 ${expanded ? "break-words" : "truncate"}`}
          data-today-line
        >
          {look && (
            <span className="sr-only" data-status-text>
              {t(`row.status.${status as Exclude<TodayStatus, "neutral">}`)}:{" "}
            </span>
          )}
          {children}
        </div>
        {action}
        {end.expandable ? (
          (overflows || expanded) && (
            <button
              type="button"
              className={END_LOOK}
              aria-expanded={expanded}
              aria-controls={lineId}
              onClick={() => setExpanded(!expanded)}
              data-show-all
            >
              {expanded ? t("row.showLess") : t("row.showAll")}
            </button>
          )
        ) : (
          <Link to={end.seeAll} className={END_LOOK} aria-label={end.seeAllLabel} data-see-all>
            {t("row.seeAll")}
            <ChevronRight className={ICON_SM} aria-hidden="true" />
          </Link>
        )}
      </div>
      {below}
    </li>
  );
}
