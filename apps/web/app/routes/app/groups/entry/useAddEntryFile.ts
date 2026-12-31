import type { FileOwner } from "@caretook/data/domain";
import type { AddOptions } from "~/lib/documents/addFileToEntry";

import { useCallback } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { addFileToEntry } from "~/lib/documents/addFileToEntry";
import { getSync } from "~/lib/sync";

export { addFileToEntry, type EntryFileRefusal } from "~/lib/documents/addFileToEntry";

/**
 * `addFileToEntry` for a screen: the Files band's Add and the note's add-photo.
 * `ensureOwner` (stable) makes the owner first where it may not be there yet; refused, nothing is added.
 */
export function useAddEntryFile(
  owner: FileOwner,
  {
    whenOffline,
    ensureOwner,
    pdfOnly,
  }: Pick<AddOptions, "whenOffline" | "pdfOnly"> & { ensureOwner?: () => Promise<boolean> } = {},
) {
  const { id: groupId } = useGroup();
  return useCallback(
    async (file: File) =>
      ensureOwner && !(await ensureOwner())
        ? null
        : addFileToEntry(getSync(), { groupId, owner, file, whenOffline, pdfOnly }),
    [groupId, owner, whenOffline, ensureOwner, pdfOnly],
  );
}
