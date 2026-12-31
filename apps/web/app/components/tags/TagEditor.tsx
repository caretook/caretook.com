import type { Computed } from "~/lib/sync/deviceRow";
import type { TagRow } from "~/lib/tags/tags.sync";

import { common, tags as tagText } from "@caretook/data/i18n";
import { canDeleteTag, tagName } from "@caretook/data/schema";
import { useEffect, useRef, useState } from "react";
import { Button, Field } from "~/components/ui";
import { recordEdit } from "~/lib/app-shell/editUndo";
import { useText } from "~/lib/i18n/useText";
import { getSync, useLiveQuery } from "~/lib/sync";
import { renameTag, tagUsesQuery } from "~/lib/tags/tags.sync";
import { DeleteTagDialog } from "./DeleteTagDialog";

/** `tagUsesQuery`'s row. */
type UsesRow = Computed<{ uses: number }>;

const NO_USES: UsesRow[] = [];

/**
 * One tag's rename in the picker: the name in a box, saved as a
 * local write (every chip follows) with Undo (`recordEdit`), a taken name
 * refused inline. For an
 * owner, Delete too, after a native <dialog> naming how many records carry
 * the tag; the records stay. Who may open it is the picker's
 * (`canRenameTag`); the writes check it again.
 */
export function TagEditor({
  tag,
  role,
  onDone,
}: {
  tag: TagRow;
  role: string | null | undefined;
  onDone: () => void;
}) {
  const t = useText(tagText);
  const shared = useText(common);
  const [name, setName] = useState(tag.name);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const canDelete = canDeleteTag(role);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const q = tagUsesQuery(tag.id);
  // The count is a row once the query answers; until then it's unknown, not 0.
  const usesRow = useLiveQuery<UsesRow>(q.sql, q.params, NO_USES)[0];
  const uses = usesRow ? Number(usesRow.uses) : null;

  const save = async () => {
    if (busy) return;
    setError(null);
    const db = getSync();
    setBusy(true);
    const res = await renameTag(db, tag.id, name).finally(() => setBusy(false));
    if (!res.ok) return setError(res.issues[0]?.message ?? res.error);
    // Undo renames it back; a name another tag took since fails with the store's error.
    const saved = tagName(name);
    recordEdit({
      groupId: tag.group_id,
      name: saved,
      key: `tag:${tag.id}`,
      before: { name: tag.name },
      after: { name: saved },
      write: (prior) => renameTag(db, tag.id, prior.name ?? tag.name),
    });
    onDone();
  };

  return (
    <div
      className="space-y-2"
      data-tag-editor={tag.id}
      data-sheet-unsaved={name !== tag.name ? "" : undefined}
    >
      <Field label={t("editor.name", { name: tag.name })} kind="input" error={error ?? undefined}>
        {(control) => (
          <input
            {...control}
            ref={input}
            autoComplete="off"
            enterKeyHint="done"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // The picker is a form: Enter saves this name, never adds a tag.
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                onDone();
              }
            }}
            data-tag-rename=""
          />
        )}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" busy={busy} onClick={() => void save()} data-tag-save="">
          {t("editor.save")}
        </Button>
        <Button size="sm" onClick={onDone}>
          {shared("kit.cancel")}
        </Button>
        {canDelete && (
          <Button variant="dangerQuiet" size="sm" onClick={() => setConfirming(true)} data-tag-delete="">
            {t("editor.delete")}
          </Button>
        )}
      </div>
      {canDelete && (
        <DeleteTagDialog
          tag={tag}
          uses={uses ?? 0}
          // Held shut until the count is known, so it never says "no records" for a tag in use.
          open={confirming && uses !== null}
          onClose={() => setConfirming(false)}
          onDeleted={onDone}
          onError={setError}
        />
      )}
    </div>
  );
}
