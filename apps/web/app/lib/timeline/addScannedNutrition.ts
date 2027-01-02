import type { NutritionDetails } from "@caretook/data/schema";
import type { RecentAction } from "../app-shell/recentActions";
import type { SyncDb } from "../sync/index";

import { scan, timelineForms } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { removeEntries } from "../assistant/quickEntry.sync";
import { localTimeZone } from "../core/format";
import { textOf } from "../i18n/text";
import { errorKind } from "../scan/errorKind";
import { createEntry } from "./timeline.sync";

/**
 * Adds one checked food or drink (`NutritionLabelCheck`) as a nutrition entry, and its Undo, which removes it. `quiet`:
 * the screen shows that Undo itself, so there is no toast.
 */
export async function addScannedNutrition(
  db: SyncDb,
  groupId: string,
  { title, at, details }: { title?: string; at: string; details: NutritionDetails },
  quiet = false,
): Promise<{ ok: true; action: RecentAction } | { failed: string }> {
  const said = textOf(scan);
  const id = crypto.randomUUID();
  let saved: Awaited<ReturnType<typeof createEntry>>;
  try {
    saved = await createEntry(
      db,
      groupId,
      { kind: "nutrition", ...(title && { title }), occurredAt: at, timeZone: localTimeZone(), details },
      id,
    );
  } catch (error) {
    console.warn("A scanned food wasn't written", errorKind(error));
    return { failed: said("review.refused") };
  }
  if (!saved.ok) return { failed: saved.error };
  const action = recordAction({
    groupId,
    quiet,
    label: said("list.addedOne", { name: title ?? textOf(timelineForms)("fields.item") }),
    undo: () => removeEntries(db, [id]),
  });
  return { ok: true, action };
}
