import type { Words } from "@caretook/data/i18n";
import type { TagRow } from "~/lib/tags/tags.sync";

import { tags as tagText } from "@caretook/data/i18n";
import { canDeleteTag, canRenameTag } from "@caretook/data/schema";
import { Ellipsis, Merge, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { DeleteTagDialog, MergeTagDialog } from "~/components/tags";
import { Badge, IconButton, LINK, ListRow, Menu, Message, tagColorClass } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { TagSheet } from "./TagSheet";

/** "3 items", "1 item", "0 items". */
export const itemCount = (n: number, words: Words = activeWords()) =>
  words.of(tagText)("settings.items", { count: n });

/** What the count's link does: "3 items tagged Urgent, in search". */
export const itemsLink = (n: number, name: string, words: Words = activeWords()) =>
  words.of(tagText)("settings.itemsLink", { count: n, name });

/**
 * One tag on the Tags page: its chip (the shared chip look, in its color)
 * and how many live records carry it, a link to search's `?tag=` (every
 * record carrying it; plain text at 0). Whoever may rename it
 * (`canRenameTag`) gets the pencil: its name and color in one sheet
 * (`TagSheet`). Owners also get a menu, as this is the page where tags are
 * managed: Merge (into one of `others`, when there are any; the confirm names
 * both and the count) and Delete (the count confirm). Anyone else sees the row only.
 */
export function TagSettingsRow({
  tag,
  uses,
  others,
  role,
  userId,
}: {
  tag: TagRow;
  uses: number;
  /** The group's other tags, what Merge offers. */
  others: readonly TagRow[];
  role: string | null | undefined;
  userId: string;
}) {
  const t = useText(tagText);
  const words = useWords();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<"delete" | "merge" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canEdit = canRenameTag(role, { createdBy: tag.created_by }, userId);
  const canDelete = canDeleteTag(role);
  const fill = tagColorClass(tag.color);

  return (
    <ListRow className="space-y-3" data-tag-row={tag.id}>
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <Badge
            className="max-w-full"
            fill={fill}
            data-tag-chip={tag.id}
            data-tag-color={fill ? (tag.color ?? undefined) : undefined}
          >
            <span className="truncate">{tag.name}</span>
          </Badge>
          {uses > 0 ? (
            <Link
              to={appUrls.search(tag.group_id, null, { tag: tag.id })}
              className={`${LINK} link-hover text-sm`}
              aria-label={itemsLink(uses, tag.name, words)}
              data-tag-uses=""
            >
              {itemCount(uses, words)}
            </Link>
          ) : (
            <span className="text-muted text-sm" data-tag-uses="">
              {itemCount(uses, words)}
            </span>
          )}
        </div>
        {canEdit && (
          <div className="flex shrink-0 items-center gap-2">
            <IconButton
              label={t("settings.edit", { name: tag.name })}
              icon={Pencil}
              onPress={() => setEditing(true)}
              data-tag-edit={tag.id}
            />
            {canDelete && (
              <Menu
                label={t("settings.actions", { name: tag.name })}
                items={[
                  others.length > 0 && {
                    id: "merge",
                    label: t("settings.merge"),
                    icon: Merge,
                    onAction: () => setConfirming("merge"),
                  },
                  {
                    id: "delete",
                    label: t("settings.delete"),
                    icon: Trash2,
                    tone: "danger",
                    onAction: () => setConfirming("delete"),
                  },
                ]}
                variant="ghost"
                size="sm"
                shape="square"
                width="md"
                data-tag-menu={tag.id}
              >
                <Ellipsis className="size-5" aria-hidden="true" />
              </Menu>
            )}
          </div>
        )}
      </div>
      {editing && <TagSheet tag={tag} onClose={() => setEditing(false)} />}
      {error && <Message tone="error">{error}</Message>}
      {canDelete && (
        <DeleteTagDialog
          tag={tag}
          uses={uses}
          open={confirming === "delete"}
          onClose={() => setConfirming(null)}
          onError={setError}
        />
      )}
      {canDelete && others.length > 0 && (
        <MergeTagDialog
          tag={tag}
          uses={uses}
          others={others}
          open={confirming === "merge"}
          onClose={() => setConfirming(null)}
          onError={setError}
        />
      )}
    </ListRow>
  );
}
