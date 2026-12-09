import type { TagRow } from "~/lib/tags/tags.sync";
import type { TagsTabKind } from "./tagsTabFilters";

import type { ReactNode } from "react";
import type { Words } from "@caretook/data/i18n";

import { planner } from "@caretook/data/i18n";
import { useId } from "react";
import { Link } from "react-router";
import { Badge, LINK, tagColorClass } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { RichText } from "~/lib/i18n/RichText";
import { useWords } from "~/lib/i18n/useWords";
import { TAG_TAB_ITEMS } from "~/lib/tags/tagItems.sync";

/** "No items", "1 item", "3 items". */
export const tagItemCount = (n: number, words: Words) => {
  const t = words.of(planner);
  return n === 0 ? t("tagsTab.noItems") : t("tagsTab.items", { count: n });
};

/**
 * One tag on the Planner's Tags tab: a section headed by the tag's chip (the
 * shared chip look, in its color, as `TagChips` and the settings Tags page
 * show it), how many live records carry it, its first few items
 * (`children`), and, past those, "See all n" to search's `?tag=`, which
 * lists every one of them (with a kind shown, search's section of that kind).
 */
export function TagSection({
  tag,
  uses,
  groupId,
  kind = "all",
  children,
}: {
  tag: TagRow;
  uses: number;
  groupId: string;
  kind?: TagsTabKind;
  children?: ReactNode;
}) {
  const heading = useId();
  const words = useWords();
  const fill = tagColorClass(tag.color);
  return (
    <section aria-labelledby={heading} className="space-y-2" data-tag-section={tag.id}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id={heading} className="flex min-w-0 max-w-full">
          <Badge
            className="max-w-full"
            fill={fill}
            data-tag-chip={tag.id}
            data-tag-color={fill ? (tag.color ?? undefined) : undefined}
          >
            <span className="truncate">{tag.name}</span>
          </Badge>
        </h2>
        <span className="text-muted text-sm" data-tag-uses="">
          {tagItemCount(uses, words)}
        </span>
        {uses > TAG_TAB_ITEMS && (
          <Link
            to={appUrls.search(groupId, null, { tag: tag.id, all: kind === "all" ? null : kind })}
            className={`${LINK} link-hover ms-auto text-sm`}
            data-tag-see-all={tag.id}
          >
            <RichText
              of={planner}
              k="tagsTab.seeAll"
              parts={{ hidden: <span className="sr-only" /> }}
              values={{ count: uses, name: tag.name }}
            />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
