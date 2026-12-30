import type { ActionResult } from "~/lib/core/api";
import type { TagRow } from "~/lib/tags/tags.sync";

import { tags as tagText } from "@caretook/data/i18n";
import { canCreateTag, canRenameTag } from "@caretook/data/schema";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import {
  Button,
  CheckField,
  EmptyState,
  Field,
  holdSheets,
  IconButton,
  Message,
  Sheet,
} from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { exactTag, matchingTags, newTagName } from "~/lib/tags/tagPicker";
import { TagEditor } from "./TagEditor";
import { TagSwatch } from "./TagSwatch";
import { useGroupTags } from "./useTags";

/** A new name held until its record saves: listed as a tag, with nothing to rename yet. */
export type NewTag = Pick<TagRow, "id" | "name" | "name_key" | "color">;

/**
 * What the picker acts on: a stored record's tags (`RecordTagPickerSheet`),
 * or the picks a form holds for a record it hasn't saved (`HeldTags`).
 */
export type TagPicks = {
  /** The ids of the tags that are on; null until they're read. */
  on: ReadonlySet<string> | null;
  /** New names that are on (each id in `on`), listed first. */
  added?: readonly NewTag[];
  toggle: (tagId: string, checked: boolean) => Promise<ActionResult>;
  /** Put a new name on. */
  add: (name: string) => Promise<ActionResult>;
};

/**
 * The picker sheet: the group's tags with a filter box, each a toggle that
 * acts at once on `picks`, and, for anyone who may log, adding the typed name
 * in the same step. A name the group has, in any case or
 * spacing, is reused, never added twice (`exactTag`). A tag the person may
 * rename (`canRenameTag`) has a Rename button that edits it in place, with
 * Delete for an owner (`TagEditor`), an action of its own whatever the picks
 * are. Each toggle shows its tag's
 * color as a dot (`tagColorClass`; an empty ring for none). The toggles show
 * once the picks have loaded, so none shows off while it's on. Titled
 * "Tags: <label>", or "Tags" for a record with no name yet.
 */
export function TagPickerSheet({
  label,
  picks,
  onClose,
}: {
  label?: string;
  picks: TagPicks;
  onClose: () => void;
}) {
  const group = useGroup();
  const t = useText(tagText);
  const stored = useGroupTags(group.id);
  const { on } = picks;
  const tags = [
    ...(picks.added ?? []).map((tag) => ({
      ...tag,
      group_id: group.id,
      created_by: group.userId,
      isNew: true,
    })),
    ...stored.map((tag) => ({ ...tag, isNew: false })),
  ];
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** The name whose adding was refused. */
  const [refused, setRefused] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const shown = matchingTags(tags, typed);
  const canAdd = canCreateTag(group.role);
  const adding = canAdd ? newTagName(tags, typed) : null;

  // Text that finds no tag (one too long to add too), or a name whose adding was refused, is a tag being
  // written. Text that finds a tag ("Knee" and "Left knee", or "Knee" itself) is a search, though Add may
  // offer it too: asking to discard it would stop whoever only looked.
  const wasRefused = adding !== null && adding === refused;
  const drafting = canAdd && typed.trim() !== "" && (shown.length === 0 || wasRefused);

  const run = async (write: Promise<ActionResult>) => {
    setError(null);
    const res = await holdSheets(write);
    if (!res.ok) setError(res.issues[0]?.message ?? res.error);
    return res.ok;
  };
  const toggle = (tagId: string, checked: boolean) => void run(picks.toggle(tagId, checked));
  const add = async (name: string) => {
    const added = await run(picks.add(name));
    setRefused(added ? null : name);
    if (added) setTyped("");
  };
  // Enter: add the typed name, or put on the tag it names exactly.
  const submit = () => {
    if (adding) return void add(adding);
    if (!on) return;
    const exact = exactTag(tags, typed);
    if (exact && !on.has(exact.id)) toggle(exact.id, true);
  };

  return (
    <Sheet
      isOpen
      onOpenChange={(open) => !open && onClose()}
      title={label === undefined ? t("chips.label") : t("picker.title", { record: label })}
    >
      <form
        className="space-y-3"
        data-tag-picker=""
        data-sheet-unsaved={drafting ? "" : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={canAdd ? t("picker.findOrAdd") : t("picker.find")} kind="input">
          {(control) => (
            <input
              {...control}
              type="search"
              autoComplete="off"
              enterKeyHint="done"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              data-tag-filter=""
            />
          )}
        </Field>
        {adding && (
          <Button variant="secondary" size="sm" icon={Plus} type="submit" data-tag-add="">
            {t("picker.add", { name: adding })}
          </Button>
        )}
        {error && <Message tone="error">{error}</Message>}
        {!on ? null : shown.length > 0 ? (
          <ul className="space-y-2" aria-label={t("picker.list")} data-tag-list="">
            {shown.map((tag) => (
              <li key={tag.id}>
                {editing === tag.id ? (
                  <TagEditor tag={tag} role={group.role} onDone={() => setEditing(null)} />
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <CheckField
                      label={
                        <span className="inline-flex min-w-0 items-center gap-2">
                          <TagSwatch color={tag.color} />
                          <span className="min-w-0 break-words">{tag.name}</span>
                        </span>
                      }
                      checked={on.has(tag.id)}
                      onChange={(e) => toggle(tag.id, e.target.checked)}
                      data-tag-toggle={tag.id}
                    />
                    {!tag.isNew && canRenameTag(group.role, { createdBy: tag.created_by }, group.userId) && (
                      <IconButton
                        label={t("picker.rename", { name: tag.name })}
                        icon={Pencil}
                        onPress={() => setEditing(tag.id)}
                        data-tag-edit={tag.id}
                      />
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : (
          !adding && <EmptyState>{tags.length ? t("picker.noMatch") : t("picker.none")}</EmptyState>
        )}
        <div className="flex justify-end">
          <Button variant="primary" onClick={onClose}>
            {t("picker.done")}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
