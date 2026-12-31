import type { Words } from "@caretook/data/i18n";

import { ENGLISH, tags as tagText, tallyText } from "@caretook/data/i18n";
import { ConfirmDialog, holdSheets } from "~/components/ui";
import { useText } from "~/lib/i18n/useText";
import { useWords } from "~/lib/i18n/useWords";
import { getSync } from "~/lib/sync";
import { deleteTag } from "~/lib/tags/tags.sync";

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
  const t = useText(tagText);
  const words = useWords();
  const remove = async () => {
    const res = await deleteTag(getSync(), tag.id);
    onClose();
    if (res.ok) onDeleted?.();
    else onError(res.error);
  };
  return (
    <ConfirmDialog
      open={open}
      title={t("delete.title", { name: tag.name })}
      message={deleteTagMessage(uses, words)}
      confirmLabel={t("delete.confirm")}
      onConfirm={() => void holdSheets(remove())}
      onClose={onClose}
    />
  );
}
