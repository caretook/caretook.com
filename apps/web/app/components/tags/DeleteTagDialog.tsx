import type { Words } from "@caretook/data/i18n";

import { ENGLISH, tallyText } from "@caretook/data/i18n";
import { ConfirmDialog } from "~/components/ui";
import { getSync } from "~/lib/sync";
import { deleteTag } from "~/lib/tags/tags.sync";

/** "3 records", "1 record", "no records" (the merge confirm). */
export const recordCount = (n: number, words: Words = ENGLISH) =>
  n === 0 ? words.of(tallyText)("tag.noRecords") : words.of(tallyText)("tag.records", { count: n });

/** What deleting a tag does: "It comes off 3 records, for everyone in the group. The records stay." */
export const deleteTagMessage = (uses: number, words: Words = ENGLISH) =>
  uses === 0 ? words.of(tallyText)("tag.deleteUnused") : words.of(tallyText)("tag.delete", { count: uses });

/**
 * Deleting a tag (owners, `canDeleteTag`; the write checks it again): a
 * native <dialog> naming how many records carry it, then `deleteTag` (it
 * comes off every record at once; the records stay). The picker's editor and
 * the Tags page share it.
 */
export function DeleteTagDialog({
  tag,
  uses,
  open,
  onClose,
  onDeleted,
  onError,
}: {
  tag: { id: string; name: string };
  uses: number;
  open: boolean;
  onClose: () => void;
  onDeleted?: () => void;
  onError: (message: string) => void;
}) {
  const remove = async () => {
    const res = await deleteTag(getSync(), tag.id);
    onClose();
    if (res.ok) onDeleted?.();
    else onError(res.error);
  };
  return (
    <ConfirmDialog
      open={open}
      title={`Delete the tag “${tag.name}”?`}
      message={deleteTagMessage(uses)}
      confirmLabel="Delete tag"
      onConfirm={() => void remove()}
      onClose={onClose}
    />
  );
}
