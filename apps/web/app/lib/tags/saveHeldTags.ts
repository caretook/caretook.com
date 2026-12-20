import type { TagTarget } from "@caretook/data/schema";
import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";

import { tags as tagText } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { textOf } from "../i18n/text";
import { heldTagsFromForm } from "./heldTags";
import { tagNewRecords } from "./tags.sync";

/**
 * An add form's tags, put on what its action has just saved (`recordIds`: a
 * round's doses are several). Call it right after the create. It never fails
 * the save: a refusal, or a write that throws, is a toast that the record was
 * saved without its tags.
 */
export async function saveHeldTags(
  db: SyncDb,
  groupId: string,
  target: TagTarget,
  recordIds: readonly string[],
  form: FormData,
) {
  let result: ActionResult | null = null;
  try {
    result = await tagNewRecords(db, groupId, target, recordIds, heldTagsFromForm(form));
  } catch (error) {
    console.error("Held tags: couldn't tag the new record", error);
  }
  if (!result?.ok) toast({ message: textOf(tagText)("held.notAdded") });
}
