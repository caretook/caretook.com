import type { ReactNode } from "react";

import { useId } from "react";
import { TITLE_SECTION } from "~/components/ui";

/**
 * A list on a settings page, standing on the page itself: the kit's `List`
 * (in `children`, with what follows it) is its one box, so no card goes
 * around it. As a `SettingsCard`, with a `title` it's a region of its own (a
 * `section` named by its heading, `data-section={id}`, the heading's id
 * `<id>-heading`), with room for `actions` beside it. `help` is a line
 * above the list; `data-*` hooks go on the outer element.
 */
export function SettingsList({
  id,
  title,
  actions,
  help,
  children,
  ...data
}: {
  id?: string;
  title?: string;
  /** A control beside the title. */
  actions?: ReactNode;
  help?: string;
  children: ReactNode;
  [attr: `data-${string}`]: string | undefined;
}) {
  const own = useId();
  const heading = id ? `${id}-heading` : own;
  const body = (
    <>
      {help && <p className="text-muted text-sm">{help}</p>}
      {children}
    </>
  );
  if (!title)
    return (
      <div {...data} data-section={id} className="space-y-3">
        {body}
      </div>
    );
  return (
    <section {...data} aria-labelledby={heading} data-section={id} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={heading} className={TITLE_SECTION}>
          {title}
        </h2>
        {actions}
      </div>
      {body}
    </section>
  );
}
