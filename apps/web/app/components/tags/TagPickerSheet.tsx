import type { TagTarget } from "@caretook/data/schema";

import { tags as tagText } from "@caretook/data/i18n";
import { canCreateTag, canRenameTag } from "@caretook/data/schema";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Button, CheckField, EmptyState, Field, IconButton, Message, Sheet } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { exactTag, matchingTags, newTagName } from "~/lib/tags/tagPicker";
import { createTag, tagRecord, untagRecord } from "~/lib/tags/tags.sync";
import { TagEditor } from "./TagEditor";
import { TagSwatch } from "./TagSwatch";
import { useGroupTags, useLoadedRecordTags } from "./useTags";

/**
 * What the picker tags: one record, or several of one target together (a
 * round's doses), and their name for the sheet's title.
 */
export type TagPickerTarget = { target: TagTarget; recordIds: readonly string[]; label: string };

/**
 * The picker sheet: the group's tags with a filter box, each a
 * toggle that tags or untags the record at once (a local write, offline
 * too; several records: each of them, a toggle on for the tags they all
 * carry), and, for anyone who may log, adding the typed name as a new tag on
 * the record in the same step. A name the group has, in any case or
 * spacing, is reused, never added twice (`exactTag`). A tag the person may
 * rename (`canRenameTag`) has a Rename button that edits it in place, with
 * Delete for an owner (`TagEditor`). Who may open it is the caller's
 * (`canTagRecord`); the writes check it again. Each toggle shows its tag's
 * color as a dot (`tagColorClass`; an empty ring for none). The toggles show
 * once the record's tags have loaded, so none shows off while it's on.
 */
export function TagPickerSheet({
  target,
  recordIds,
  label,
  onClose,
}: TagPickerTarget & { onClose: () => void }) {
  const group = useGroup();
  const t = useText(tagText);
  const tags = useGroupTags(group.id);
  const linked = useLoadedRecordTags(target, recordIds);
  const on = new Set((linked ?? []).map((tag) => tag.id));
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const shown = matchingTags(tags, typed);
  const canAdd = canCreateTag(group.role);
  const adding = canAdd ? newTagName(tags, typed) : null;

  // One write per record, in turn; the first refusal shows.
  const run = async (write: (recordId: string) => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError(null);
    for (const recordId of recordIds) {
      const res = await write(recordId);
      if (!res.ok) {
        setError(res.error);
        return false;
      }
    }
    return true;
  };
  const toggle = (tagId: string, checked: boolean) =>
    void run((recordId) =>
      checked
        ? tagRecord(getSync(), tagId, target, recordId)
        : untagRecord(getSync(), tagId, target, recordId),
    );
  const add = async (name: string) => {
    const db = getSync();
    const made = await createTag(db, group.id, name);
    if (!made.ok) return void setError(made.issues[0]?.message ?? made.error);
    if (await run((recordId) => tagRecord(db, made.id, target, recordId))) setTyped("");
  };
  // Enter: add the typed name, or put on the tag it names exactly.
  const submit = () => {
    if (adding) return void add(adding);
    if (!linked) return;
    const exact = exactTag(tags, typed);
    if (exact && !on.has(exact.id)) toggle(exact.id, true);
  };

  return (
    <Sheet isOpen onOpenChange={(open) => !open && onClose()} title={t("picker.title", { record: label })}>
      <form
        className="space-y-3"
        data-tag-picker=""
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
        {!linked ? null : shown.length > 0 ? (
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
                    {canRenameTag(group.role, { createdBy: tag.created_by }, group.userId) && (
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
