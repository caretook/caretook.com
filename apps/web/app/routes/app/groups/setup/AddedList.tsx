import type { ReactNode } from "react";

import { setup } from "@caretook/data/i18n";
import { useEffect, useId, useRef, useState } from "react";
import { Chevron, List, TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** How many rows show before the rest fold into "and N more". */
export const ADDED_SHOWN = 5;

/**
 * What a setup step holds so far, under "Added": each one as its own list
 * shows it, the first five, then a quiet row "and N more" that opens the rest
 * in place (an import can add many at once, and the form must stay in reach).
 * Nothing while the step holds nothing.
 */
export function AddedList<Item extends { id: string }>({
  label,
  items,
  children,
}: {
  /** The list's name ("Added contacts"). */
  label: string;
  items: readonly Item[];
  /** One row, a `li` (`ListRow` or the record's own list item). */
  children: (item: Item) => ReactNode;
}) {
  const t = useText(setup);
  const headingId = useId();
  const [all, setAll] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const more = items.length - ADDED_SHOWN;
  const folded = !all && more > 0;
  // Opening moves focus from the row that went to the first one it showed.
  useEffect(() => {
    if (!all || !opened.current) return;
    opened.current = false;
    list.current
      ?.querySelector<HTMLElement>(`ul > li:nth-child(${ADDED_SHOWN + 1}) :is(a, button)`)
      ?.focus({ preventScroll: true });
  }, [all]);
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="space-y-2" data-setup-added="">
      <h2 id={headingId} className={TITLE_SUB}>
        {t("added.title")}
      </h2>
      <div ref={list}>
        <List label={label}>
          {(folded ? items.slice(0, ADDED_SHOWN) : items).map(children)}
          {folded && (
            <li>
              <button
                type="button"
                className="text-muted motion-colors hover:bg-base-200 flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-sm font-medium"
                data-added-more=""
                onClick={() => {
                  opened.current = true;
                  setAll(true);
                }}
              >
                {t("added.more", { count: more })}
                <Chevron open={false} closed="down" />
              </button>
            </li>
          )}
        </List>
      </div>
    </section>
  );
}
