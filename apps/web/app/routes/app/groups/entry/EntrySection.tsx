import type { ReactNode } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { Chevron, Collapse, GHOST_BG, TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * One section of who's on a note or event, under the header's People button
 * (Providers, Caretakers, Needs someone). Its heading is a disclosure button
 * named by `title`: closed, the heading's line shows `summary` (icons,
 * avatars and counts; "None" before it when `empty`) and hides what the
 * section holds; open, it shows that instead. Each starts closed, or open
 * while `defaultOpen` and not `empty`; it opens when that turns true until
 * the person toggles it, and never shuts on its own, so a role filled while
 * it's open leaves it open. The state lives with the page view, not stored.
 * `empty` says "None" before `children` (which may still show suggestions or
 * an error); an empty section takes no space unless `showEmpty`; once
 * shown it stays, so focus in it (a claim given back) has somewhere to stay,
 * unless `goesEmpty`: its last item gone, it's hidden, though still there
 * (an Undo's write and focus can come back to it).
 * The heading keeps right padding (`pr-2`) at least the chevron's inset on
 * the left, so the summary never runs into the button's right edge.
 * `region` is its data hook (`data-region`). With `action`, an empty section
 * is no disclosure: its heading is the title and "None", with `action` on its
 * right; once it holds something, it's the usual closed toggle.
 */
export function EntrySection({
  region,
  title,
  showEmpty = false,
  goesEmpty = false,
  empty,
  summary,
  defaultOpen = false,
  action,
  children,
}: {
  region: string;
  title: string;
  /** An empty section still shows, closed, with "None" (writers). */
  showEmpty?: boolean;
  /** Emptied, it's hidden rather than showing "None". */
  goesEmpty?: boolean;
  empty: boolean;
  /** The closed section's line, after "None" when `empty`. */
  summary?: ReactNode;
  defaultOpen?: boolean;
  /** An empty section's control on the heading's right, in place of the toggle. */
  action?: ReactNode;
  children?: ReactNode;
}) {
  const t = useText(entryMembersText);
  const id = useId();
  const [shown, setShown] = useState(!empty);
  if (!empty && !shown) setShown(true);
  const opens = !empty && defaultOpen;
  const [open, setOpen] = useState(opens);
  const [toggled, setToggled] = useState(false);
  if (opens && !open && !toggled) setOpen(true);
  if (empty && !showEmpty && !shown) return null;
  const none = empty && <span className="text-faint">{t("sections.none")}</span>;
  if (empty && action)
    return (
      <section aria-labelledby={`${id}-title`} data-region={region}>
        <div className="flex min-h-9 items-center gap-2">
          {/* The title sits where a toggle's does, past its chevron. */}
          <h2 className={`${TITLE_SUB} flex min-w-0 flex-1 items-center gap-1.5 pl-5.5`}>
            <span id={`${id}-title`} className="text-muted">
              {title}
            </span>
            <span className="ml-auto font-normal">{none}</span>
          </h2>
          {action}
        </div>
      </section>
    );
  return (
    <section
      aria-labelledby={`${id}-title`}
      data-region={region}
      data-open={open ? "" : undefined}
      hidden={goesEmpty && empty && !showEmpty}
    >
      <div className="flex min-h-9 flex-wrap items-center gap-1">
        <h2 className={`${TITLE_SUB} min-w-0 flex-1`}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            aria-labelledby={`${id}-title`}
            aria-describedby={open ? undefined : `${id}-summary`}
            className={`rounded-field flex min-h-9 w-full items-center gap-1.5 pr-2 text-left ${GHOST_BG}`}
            onClick={() => {
              setToggled(true);
              setOpen(!open);
            }}
            data-section-toggle
          >
            <Chevron open={open} />
            <span id={`${id}-title`} className="text-muted">
              {title}
            </span>
            {!open && (
              <span
                id={`${id}-summary`}
                className="ml-auto flex min-w-0 items-center gap-1.5 font-normal"
                data-section-summary
              >
                {none}
                {summary}
              </span>
            )}
          </button>
        </h2>
      </div>
      <Collapse open={open} id={`${id}-body`}>
        <div className="space-y-1.5 pb-1.5">
          {none && <p className="text-sm">{none}</p>}
          {children}
        </div>
      </Collapse>
    </section>
  );
}
