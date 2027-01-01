import type { TagTarget } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";
import type { HeldTag } from "./heldTags";
import type { TagsPutOn } from "./tags.sync";

import { tags as tagText } from "@caretook/data/i18n";
import { toast } from "~/components/ui";
import { textOf } from "../i18n/text";
import { heldTagsFromForm } from "./heldTags";
import { tagNewRecords } from "./tags.sync";

/**
 * Held tags, put on what has just been saved (`recordIds`: a round's doses are
 * several). Call it right after the create. It never fails the save: a
 * refusal, or a write that throws, is a toast that the record was saved
 * without its tags, or without some of them. Gives the tags it put on, and
 * those of them that were new names. `failed`: the write itself didn't happen
 * (it threw, or the record may not be tagged), so what is on the record is as
 * it was. None put on without it means that no held tag is there any more, or
 * that each was a new name that was refused: neither keeps on a tag the person
 * took off.
 */
export async function putHeldTags(
  db: SyncDb,
  groupId: string,
  target: TagTarget,
  recordIds: readonly string[],
  held: readonly HeldTag[],
): Promise<TagsPutOn & { failed: boolean }> {
  let result: Awaited<ReturnType<typeof tagNewRecords>> | null = null;
  try {
    result = await tagNewRecords(db, groupId, target, recordIds, held);
  } catch (error) {
    console.error("Held tags: couldn't tag the new record", error);
  }
  if (!result?.ok) toast({ message: textOf(tagText)(result?.some ? "held.someNotAdded" : "held.notAdded") });
  return { tagIds: result?.tagIds ?? [], newTagIds: result?.newTagIds ?? [], failed: !result?.tagIds };
}

/** `putHeldTags` for an add form's action: the tags its Tags row posted (`HeldTags`). */
export const saveHeldTags = (
  db: SyncDb,
  groupId: string,
  target: TagTarget,
  recordIds: readonly string[],
  form: FormData,
): Promise<TagsPutOn> => putHeldTags(db, groupId, target, recordIds, heldTagsFromForm(form));
