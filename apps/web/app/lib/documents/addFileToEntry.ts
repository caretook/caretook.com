import type { FileOwner, FileText } from "@caretook/data/domain";
import type { SyncDb } from "../sync";
import type { AddDocumentResult } from "./addDocument";

import { profilePages } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { toast } from "~/components/ui";
import { errorText } from "../i18n/errorText";
import { textOf } from "../i18n/text";
import { addDocument } from "./addDocument";
import { addEntryFile } from "./addEntryFile";
import { wipesBegun } from "./deviceFiles";
import { isPdf } from "./documentFile";
import { refusedWords } from "./refusedWords";

/** Why a file was refused (`AddDocumentResult`). */
export type EntryFileRefusal = Extract<AddDocumentResult, { ok: false }>["refusal"];

export type AddOptions = {
  /** Keep a file added with no connection, or while the device still has changes to send, to upload later. */
  whenOffline?: "wait";
  /** With `whenOffline`: store it on the device first, online too, for an entry logged a moment ago. */
  hold?: boolean;
  /** With `hold`: a toast where the server refuses it, for a screen whose list of files may be closed. */
  sayRefused?: boolean;
  /** Called when it was refused, with why and the words the toast says. */
  onRefused?: (refusal: EntryFileRefusal, message: string) => void;
  /** With `whenOffline`: `wipesBegun` when the add started (`addDocument`'s `since`). */
  since?: number;
  /** A paper's file on the website (`papersPdfOnly`): anything but a PDF, by its bytes, is refused. */
  pdfOnly?: boolean;
};

/**
 * Adds a file to an entry or a record under its own name: the new file's
 * id, or null when it was refused, the refusal shown as a toast in the
 * profile's words. `text`: what was read of it, stored beside it. With `whenOffline: "wait"` the file may wait on the device
 * (`addEntryFile`), a toast saying so when the server can't be reached, and nothing is thrown. For
 * a route's action and a save; a component uses `useAddEntryFile`.
 */
export async function addFileToEntry(
  db: SyncDb,
  {
    groupId,
    owner,
    file,
    text,
    whenOffline,
    hold,
    sayRefused,
    onRefused,
    since,
    pdfOnly,
  }: { groupId: string; owner: FileOwner; file: File; text?: FileText } & AddOptions,
): Promise<string | null> {
  const t = textOf(profilePages);
  const name = file.name.trim().slice(0, DOCUMENT_NAME_MAX).trim() || t("documents.kinds.other");
  const add = { groupId, name, file, text, forUser: db.userId };
  const begun = since ?? wipesBegun();
  if (pdfOnly && !(await isPdf(file))) {
    const message = `${name}: ${t("documents.refused.websitePdfOnly")}`;
    toast({ message });
    onRefused?.("notAllowedType", message);
    return null;
  }
  const added = whenOffline
    ? await addEntryFile(db, {
        ...add,
        owner,
        hold,
        since: begun,
        // Connected, it uploads by itself shortly; its row in the band says it waits.
        onUnreachable: () => toast({ message: t("documents.waiting.saved") }),
        onRefused: (code) => {
          const reason = t(refusedWords(code, { target: owner }));
          if (sayRefused) toast({ message: t("documents.waiting.refusedFile", { name, reason }) });
        },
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
