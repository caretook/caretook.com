import type { AddDocumentResult } from "~/lib/documents/addDocument";

import { profilePages } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { useCallback } from "react";
import { toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { addDocument } from "~/lib/documents/addDocument";
import { addEntryFile } from "~/lib/documents/addEntryFile";
import { errorText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";

/**
 * Adds a file to a note or event under its own name: the new file's id, or
 * null when it was refused, the refusal shown as a toast in the profile's
 * words. The Files band's Add and the note's add-photo both go through it.
 * `whenOffline: "wait"` (the Files band's) keeps a file added with no
 * connection, or while the device still has changes to send, to upload later
 * (`addEntryFile`), a toast saying so when offline; the add-photo leaves it
 * out, so a photo is placed in a note online only. With it, `hold` stores the
 * file on the device first, online too: for an entry logged a moment ago.
 */
export function useAddEntryFile(
  entryId: string,
  { whenOffline, hold }: { whenOffline?: "wait"; hold?: boolean } = {},
) {
  const t = useText(profilePages);
  const { id: groupId } = useGroup();
  return useCallback(
    async (file: File): Promise<string | null> => {
      const db = getSync();
      const name = file.name.trim().slice(0, DOCUMENT_NAME_MAX).trim() || t("documents.kinds.other");
      const add = { groupId, name, file, forUser: db.userId };
      const added = whenOffline
        ? await addEntryFile(db, { ...add, entryId, hold }).catch((error: unknown): AddDocumentResult => {
            // The device couldn't store it (its storage full or blocked).
            console.error("Couldn't store a file to upload later", error);
            return { ok: false, refusal: "failed", error };
          })
        : await addDocument(db, { ...add, target: { entryId } });
      if (added.ok) {
        if (added.waiting) {
          // Online it uploads by itself shortly; its row in the band says it waits.
          if (!navigator.onLine) toast({ message: t("documents.waiting.saved") });
        } else if (!added.arrived) toast({ message: t("documents.sheet.notYetHere") });
        return added.id;
      }
      if (added.refusal === "failed") {
        toast({ message: errorText(added.error) });
      } else {
        if (added.refusal === "uploadFailed")
          console.error(`Couldn't upload document ${added.id}: the store answered ${added.status}`);
        toast({ message: t(`documents.refused.${added.refusal}`) });
      }
      return null;
    },
    [t, groupId, entryId, whenOffline, hold],
  );
}
