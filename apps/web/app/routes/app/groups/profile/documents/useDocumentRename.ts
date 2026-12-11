import type { ActionResult } from "~/lib/core/api";
import type { LocalDocument } from "~/lib/documents/documents.sync";
import type { ProfileSaved } from "~/lib/profiles/profileSave";

import { profilePages } from "@caretook/data/i18n";
import { useFetcher } from "react-router";
import { FOR_USER_FIELD } from "~/lib/auth/refusedFor";
import { formString } from "~/lib/core/form";
import { updateDocument } from "~/lib/documents/updateDocument";
import { textOf } from "~/lib/i18n/text";
import { failedProfileSave } from "~/lib/profiles/profileSave";

const INTENT_FIELD = "intent";
const NAME_FIELD = "name";

/** The new name when a document sheet's form asks to rename, else null (its Remove posts no intent). */
export const renameRequested = (form: FormData): string | null =>
  formString(form, INTENT_FIELD) === "rename" ? formString(form, NAME_FIELD).trim() || null : null;

/**
 * Rename `document` as `forUser`, with Undo, for a sheet's `clientAction`
 * (after its own gate): ok, or why not; an unexpected error is the
 * went-wrong message.
 */
export async function renameDocument(
  document: LocalDocument,
  name: string,
  forUser: string,
): Promise<ProfileSaved> {
  try {
    await updateDocument(document, { name }, forUser);
    return { ok: true };
  } catch (e) {
    try {
      return await failedProfileSave(e, forUser);
    } catch (unexpected) {
      console.error(`Couldn't rename document ${document.id}`, unexpected);
      return { ok: false, error: textOf(profilePages)("errors.wentWrong"), issues: [] };
    }
  }
}

/**
 * A document sheet's Rename: posts the name to the sheet's own route for
 * `userId`. `result` is the last answer (a new object for each one).
 */
export function useDocumentRename(userId: string) {
  const fetcher = useFetcher<ActionResult>();
  return {
    save: (name: string) =>
      void fetcher.submit(
        { [INTENT_FIELD]: "rename", [NAME_FIELD]: name, [FOR_USER_FIELD]: userId },
        { method: "post" },
      ),
    busy: fetcher.state !== "idle",
    result: fetcher.state === "idle" ? fetcher.data : undefined,
  };
}

export type DocumentRenaming = ReturnType<typeof useDocumentRename>;
