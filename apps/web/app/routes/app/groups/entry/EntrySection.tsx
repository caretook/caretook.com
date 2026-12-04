import type { ReactNode } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { createContext, useId, useState } from "react";
import { Chevron, Collapse, Message, TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * Says a refusal under the section's heading, open or closed, until it's
 * cleared (null): the section's `action` (`PeopleButton`) passes it to its
 * sheet, and the section keeps it, as the action is gone while it's closed.
 */
export const SectionRefusal = createContext<((error: string | null) => void) | null>(null);

/**
 * One section of who's on a note or event, under the header's details
 * (Providers, Caretakers, Roles). Its heading is a disclosure button named by
 * `title`: closed, the heading's line shows `summary` (icons, avatars and
 * counts; "None" before it when `empty`) and hides what the section holds and
 * its own button (`action`, writers only); open, it shows those instead.
 * Each starts closed, or open while `defaultOpen`; it opens when `defaultOpen`
 * turns true until the person toggles it, and never shuts on its own, so a
 * role filled while it's open leaves it open. The state lives with the page
 * view, not stored. `empty` says "None" before `children` (which may still
 * show suggestions or an error); with no `action` an empty section takes no
 * space, so people who can't write see only sections with something in them;
 * once shown it stays, so focus in it (a claim given back) has somewhere to
 * stay. A refusal told through `SectionRefusal` shows under the heading,
 * open or closed. `region` is its data hook (`data-region`).
 */
export function EntrySection({
  region,
  title,
  action,
  empty,
  summary,
  defaultOpen = false,
  children,
}: {
  region: string;
  title: string;
  action?: ReactNode;
  empty: boolean;
  /** The closed section's line, after "None" when `empty`. */
  summary?: ReactNode;
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  const t = useText(entryMembersText);
  const id = useId();
  const [shown, setShown] = useState(!empty);
  if (!empty && !shown) setShown(true);
  const [open, setOpen] = useState(defaultOpen);
  const [toggled, setToggled] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  if (defaultOpen && !open && !toggled) setOpen(true);
  if (empty && !action && !shown) return null;
  const none = empty && <span className="text-faint">{t("sections.none")}</span>;
  return (
    <section aria-labelledby={`${id}-title`} data-region={region} data-open={open ? "" : undefined}>
      <div className="flex min-h-11 flex-wrap items-center gap-1">
        <h2 className={`${TITLE_SUB} min-w-0 flex-1`}>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            aria-labelledby={`${id}-title`}
            aria-describedby={open ? undefined : `${id}-summary`}
            className="flex min-h-11 w-full items-center gap-1.5 text-left"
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
        <SectionRefusal value={setRefused}>{open && action}</SectionRefusal>
        {refused && (
          <Message tone="error" className="w-full">
            {refused}
          </Message>
        )}
      </div>
      <Collapse open={open} id={`${id}-body`}>
        <div className="space-y-1.5 pb-2">
          {none && <p className="text-sm">{none}</p>}
          {children}
        </div>
      </Collapse>
    </section>
  );
}
