import type { Words } from "@caretook/data/i18n";
import type { TagRow } from "~/lib/tags/tags.sync";

import { tags as tagText } from "@caretook/data/i18n";
import { TAG_COLORS, canDeleteTag, canRenameTag } from "@caretook/data/schema";
import { Merge, Palette, Pencil, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router";
import { DeleteTagDialog, MergeTagDialog, TagEditor } from "~/components/tags";
import {
  Badge,
  Button,
  IconButton,
  LINK,
  ListRow,
  Message,
  Swatch,
  SwatchGroup,
  tagColorClass,
} from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { useText } from "~/lib/i18n/useText";
import { activeWords, useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { recolorTag } from "~/lib/tags/tags.sync";

const isTagColor = (color: string | null): color is string =>
  (TAG_COLORS as readonly (string | null)[]).includes(color);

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
 * (`canRenameTag`) gets Rename (the picker's `TagEditor`, in place) and
 * Color (the palette as swatches; a pick is a local write at once, every
 * chip follows, with Undo); owners get Merge (into one of `others`, when there are
 * any; the confirm names both and the count) and Delete (the count
 * confirm). Anyone else sees the row only.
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
  const [mode, setMode] = useState<"rename" | "color" | null>(null);
  const [confirming, setConfirming] = useState<"delete" | "merge" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const panel = useId();
  const canEdit = canRenameTag(role, { createdBy: tag.created_by }, userId);
  const canDelete = canDeleteTag(role);
  const fill = tagColorClass(tag.color);

  if (mode === "rename")
    return (
      <ListRow data-tag-row={tag.id}>
        <TagEditor tag={tag} role={role} onDone={() => setMode(null)} />
      </ListRow>
    );

  const recolor = async (color: string) => {
    setError(null);
    const db = getSync();
    const res = await recolorTag(db, tag.id, color);
    if (!res.ok) return setError(res.error);
    // Undo puts the old color back (picks while its toast is up join one action). A tag
    // with no palette color (older than colors, or an unknown id) gets null back: the
    // neutral chip.
    const before = isTagColor(tag.color) ? tag.color : null;
    recordEdit<{ color: string | null }>({
      groupId: tag.group_id,
      name: tag.name,
      key: `tag:${tag.id}`,
      before: { color: before },
      after: { color },
      write: (prior) => recolorTag(db, tag.id, prior.color ?? null),
    });
  };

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
        {(canEdit || canDelete) && (
          <div className="flex shrink-0 items-center gap-2">
            {canEdit && (
              <IconButton
                label={t("settings.rename", { name: tag.name })}
                icon={Pencil}
                onPress={() => setMode("rename")}
                data-tag-edit={tag.id}
              />
            )}
            {canEdit && (
              <IconButton
                label={t("settings.recolor", { name: tag.name })}
                icon={Palette}
                expanded={mode === "color"}
                controls={panel}
                onPress={() => setMode(mode === "color" ? null : "color")}
                data-tag-recolor={tag.id}
              />
            )}
            {canDelete && others.length > 0 && (
              <IconButton
                label={t("settings.merge", { name: tag.name })}
                icon={Merge}
                onPress={() => setConfirming("merge")}
                data-tag-merge={tag.id}
              />
            )}
            {canDelete && (
              <IconButton
                label={t("settings.delete", { name: tag.name })}
                icon={Trash2}
                onPress={() => setConfirming("delete")}
                data-tag-delete={tag.id}
              />
            )}
          </div>
        )}
      </div>
      {mode === "color" && (
        <div id={panel} className="space-y-3">
          <SwatchGroup label={t("settings.colors", { name: tag.name })}>
            {TAG_COLORS.map((color) => (
              <Swatch
                key={color}
                name={`tag-color-${tag.id}`}
                label={t(`settings.color.${color}`)}
                checked={tag.color === color}
                onChange={() => void recolor(color)}
                className={tagColorClass(color) ?? ""}
              />
            ))}
          </SwatchGroup>
          <Button size="sm" onClick={() => setMode(null)}>
            {t("settings.colorDone")}
          </Button>
        </div>
      )}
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
