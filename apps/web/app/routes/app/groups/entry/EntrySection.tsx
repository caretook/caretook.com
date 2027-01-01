import type { ReactNode } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { Chevron, Collapse, FormRow, GHOST_BG, TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/** What an avatar stack in the toggle's line sits on, for its rings: the page, or the toggle's fill on hover, focus and press. */
const ON_PAGE =
  "[--stack-ground:var(--color-base-200)] hover:[--stack-ground:var(--color-base-300)] focus-visible:[--stack-ground:var(--color-base-300)] active:[--stack-ground:var(--color-base-300)]";

/**
 * One section of a note's or event's header (Seeing, Going to, Caretakers,
 * Needs someone, Tags, Files). Its heading is a disclosure button
 * named by `title`: closed, the heading's line shows `summary` (icons,
 * avatars and counts; "None" before it when `empty`) and hides what the
 * section holds; open, it shows that instead. Each starts closed, or open
 * while `defaultOpen` and not `empty`, or while `offering` (an empty one with
 * something new to add); it opens when that turns true until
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
 * The `sheet` look, under a form's Save, draws the heading's line as a
 * `FormRow`: the same title, "None" and summary, with `action` (empty) or the
 * toggle, a chevron alone, as the row's control. An empty one with no `action`
 * has no toggle.
 * The `flush` look, under a record's notes box, puts the title at the left edge
 * and the toggle's chevron, or `action`'s icon, at the right one.
 */
export function EntrySection({
  region,
  title,
  showEmpty = false,
  goesEmpty = false,
  empty,
  summary,
  defaultOpen = false,
  offering = false,
  action,
  look,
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
  /** Something to add has just come up: it opens, `empty` or not. */
  offering?: boolean;
  /** An empty section's control on the heading's right, in place of the toggle. */
  action?: ReactNode;
  look?: "sheet" | "flush";
  children?: ReactNode;
}) {
  const t = useText(entryMembersText);
  const id = useId();
  const [shown, setShown] = useState(!empty);
  if (!empty && !shown) setShown(true);
  const opens = offering || (!empty && defaultOpen);
  const [open, setOpen] = useState(opens);
  const [toggled, setToggled] = useState(false);
  if (opens && !open && !toggled) setOpen(true);
  if (empty && !showEmpty && !shown) return null;
  const none = empty && <span className="text-faint">{t("sections.none")}</span>;
  const toggle = () => {
    setToggled(true);
    setOpen(!open);
  };
  const flush = look === "flush";
  // The line reaches past both edges by the padding its hover shade needs.
  const reach = flush ? "-mx-2" : "";
  if (look === "sheet")
    return (
      <section
        aria-labelledby={`${id}-title`}
        data-region={region}
        data-open={open ? "" : undefined}
        hidden={goesEmpty && empty && !showEmpty}
      >
        <FormRow
          title={<span id={`${id}-title`}>{title}</span>}
          none={empty && t("sections.none")}
          control={
            empty ? (
              action
            ) : (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`${id}-body`}
                aria-labelledby={`${id}-title`}
                aria-describedby={open ? undefined : `${id}-summary`}
                className={`rounded-field flex size-8 items-center justify-center ${GHOST_BG}`}
                onClick={toggle}
                data-section-toggle
              >
                <Chevron open={open} />
              </button>
            )
          }
        >
          {!empty && !open && (
            <span id={`${id}-summary`} className="flex min-w-0 items-center gap-1.5" data-section-summary>
              {summary}
            </span>
          )}
        </FormRow>
        {!empty && (
          <Collapse open={open} id={`${id}-body`}>
            <div className="space-y-1.5 pt-2 pb-1.5">{children}</div>
          </Collapse>
        )}
      </section>
    );
  if (empty && action)
    return (
      <section aria-labelledby={`${id}-title`} data-region={region}>
        <div className={`flex min-h-9 items-center gap-2 ${reach}`}>
          {/* The title sits where a toggle's does: past its chevron, unless that's on the right. */}
          <h2
            className={`${TITLE_SUB} flex min-w-0 flex-1 items-center gap-1.5 ${flush ? "pl-2" : "pl-5.5"}`}
          >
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
      <div className={`flex min-h-9 flex-wrap items-center gap-1 ${reach}`}>
        <h2 className={`${TITLE_SUB} min-w-0 flex-1`}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            aria-labelledby={`${id}-title`}
            aria-describedby={open ? undefined : `${id}-summary`}
            className={`rounded-field flex min-h-9 w-full items-center gap-1.5 pr-2 text-left ${flush ? "pl-2" : ""} ${GHOST_BG} ${ON_PAGE}`}
            onClick={toggle}
            data-section-toggle
          >
            {!flush && <Chevron open={open} />}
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
            {flush && (
              <span className={open ? "ml-auto" : ""}>
                <Chevron open={open} />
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
