import type { FileOwner } from "@caretook/data/domain";
import type { AddDocumentResult } from "~/lib/documents/addDocument";
import type { SyncDb } from "~/lib/sync";

import { profilePages } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { useCallback } from "react";
import { toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { addDocument } from "~/lib/documents/addDocument";
import { addEntryFile } from "~/lib/documents/addEntryFile";
import { errorText } from "~/lib/i18n/errorText";
import { textOf } from "~/lib/i18n/text";
import { getSync } from "~/lib/sync";

/** Why a file was refused (`AddDocumentResult`). */
export type EntryFileRefusal = Extract<AddDocumentResult, { ok: false }>["refusal"];

type AddOptions = {
  /** Keep a file added with no connection, or while the device still has changes to send, to upload later. */
  whenOffline?: "wait";
  /** With `whenOffline`: store it on the device first, online too, for an entry logged a moment ago. */
  hold?: boolean;
  /** Called when it was refused, with why and the words the toast says. */
  onRefused?: (refusal: EntryFileRefusal, message: string) => void;
  /** With `whenOffline`: `wipesBegun` when the add started (`addDocument`'s `since`). */
  since?: number;
};

/**
 * Adds a file to an entry or a record under its own name: the new file's
 * id, or null when it was refused, the refusal shown as a toast in the
 * profile's words. With `whenOffline: "wait"` the file may wait on the device
 * (`addEntryFile`), a toast saying so when the server can't be reached, and nothing is thrown. For
 * a route's action; a component uses `useAddEntryFile`.
 */
export async function addFileToEntry(
  db: SyncDb,
  {
    groupId,
    owner,
    file,
    whenOffline,
    hold,
    onRefused,
    since,
  }: { groupId: string; owner: FileOwner; file: File } & AddOptions,
): Promise<string | null> {
  const t = textOf(profilePages);
  const name = file.name.trim().slice(0, DOCUMENT_NAME_MAX).trim() || t("documents.kinds.other");
  const add = { groupId, name, file, forUser: db.userId };
  const added = whenOffline
    ? await addEntryFile(db, {
        ...add,
        owner,
        hold,
        since,
        // Connected, it uploads by itself shortly; its row in the band says it waits.
        onUnreachable: () => toast({ message: t("documents.waiting.saved") }),
      }).catch((error: unknown): AddDocumentResult => {
        // The device couldn't store it (its storage full or blocked).
        console.error("Couldn't store a file to upload later", error);
        return { ok: false, refusal: "failed", error };
      })
    : await addDocument(db, { ...add, target: owner });
  if (added.ok) {
    if (!added.waiting && !added.arrived) toast({ message: t("documents.sheet.notYetHere") });
    return added.id;
  }
  if (added.refusal === "uploadFailed")
    console.error(`Couldn't upload document ${added.id}: the store answered ${added.status}`);
  const message =
    added.refusal === "failed" ? errorText(added.error) : t(`documents.refused.${added.refusal}`);
  toast({ message });
  onRefused?.(added.refusal, message);
  return null;
}

/**
 * `addFileToEntry` for a screen: the Files band's Add and the note's add-photo.
 * `ensureOwner` (stable) makes the owner first where it may not be there yet; refused, nothing is added.
 */
export function useAddEntryFile(
  owner: FileOwner,
  {
    whenOffline,
    ensureOwner,
  }: Pick<AddOptions, "whenOffline"> & { ensureOwner?: () => Promise<boolean> } = {},
) {
  const { id: groupId } = useGroup();
  return useCallback(
    async (file: File) =>
      ensureOwner && !(await ensureOwner())
        ? null
        : addFileToEntry(getSync(), { groupId, owner, file, whenOffline }),
    [groupId, owner, whenOffline, ensureOwner],
  );
}
