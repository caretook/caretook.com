import type { TagTarget } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";
import type { TagsPutOn } from "./tags.sync";

import { tags as tagText } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { textOf } from "../i18n/text";
import { heldTagsFromForm } from "./heldTags";
import { tagNewRecords } from "./tags.sync";

/**
 * An add form's tags, put on what its action has just saved (`recordIds`: a
 * round's doses are several). Call it right after the create. It never fails
 * the save: a refusal, or a write that throws, is a toast that the record was
 * saved without its tags, or without some of them. Gives the tags it put on,
 * and those of them that were new names.
 */
export async function saveHeldTags(
  db: SyncDb,
  groupId: string,
  target: TagTarget,
  recordIds: readonly string[],
  form: FormData,
): Promise<TagsPutOn> {
  let result: Awaited<ReturnType<typeof tagNewRecords>> | null = null;
  try {
    result = await tagNewRecords(db, groupId, target, recordIds, heldTagsFromForm(form));
  } catch (error) {
    console.error("Held tags: couldn't tag the new record", error);
  }
  if (!result?.ok) toast({ message: textOf(tagText)(result?.some ? "held.someNotAdded" : "held.notAdded") });
  return { tagIds: result?.tagIds ?? [], newTagIds: result?.newTagIds ?? [] };
}
