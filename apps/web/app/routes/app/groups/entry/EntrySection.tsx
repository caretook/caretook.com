import type { ReactNode } from "react";

import { entryMembers as entryMembersText } from "@caretook/data/i18n";
import { useId, useState } from "react";
import { TITLE_SUB } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";

/**
 * One section of who's on a note or event, under the header's details
 * (Providers, Caretakers, Roles): its heading, with the section's own button
 * beside it (`action`, writers only), then what it holds. `empty` says
 * "None" before `children` (which may still show suggestions or an error);
 * with no `action` an empty section takes no space, so people who can't write
 * see only sections with something in them; once shown it stays, so focus in
 * it (a claim given back) has somewhere to stay. `region` is its data hook
 * (`data-region`).
 */
export function EntrySection({
  region,
  title,
  action,
  empty,
  children,
}: {
  region: string;
  title: string;
  action?: ReactNode;
  empty: boolean;
  children?: ReactNode;
}) {
  const t = useText(entryMembersText);
  const headingId = useId();
  const [shown, setShown] = useState(!empty);
  if (!empty && !shown) setShown(true);
  if (empty && !action && !shown) return null;
  return (
    <section aria-labelledby={headingId} data-region={region} className="space-y-1.5">
      <div className="flex min-h-8 flex-wrap items-center gap-1">
        <h2 id={headingId} className={`${TITLE_SUB} text-muted`}>
          {title}
        </h2>
        {action}
      </div>
      {empty && <p className="text-faint text-sm">{t("sections.none")}</p>}
      {children}
    </section>
  );
}
