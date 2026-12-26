import type { VitalReading } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";
import type { DeviceRow, timelineEntries } from "../sync/schema";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { removeEntries } from "../assistant/quickEntry.sync";
import { localTimeZone } from "../core/format";
import { textOf } from "../i18n/text";
import { createEntry, readRows } from "./timeline.sync";

/**
 * Adds the checked readings of scanned devices (`DisplayScan`) as vital entries: one a photo, at the time its
 * photo was taken, all or none. One action with its Undo takes them all back. `row` of a refusal: which reading.
 *
 * `id` is a photo's own entry id, the same at every Save of that photo. When one photo's write fails, the ones
 * written before it are taken back; if that fails too they stand, and the next Save finds each by its id and
 * leaves it be, so no reading is written twice.
 */
export async function addScannedVitals(
  db: SyncDb,
  groupId: string,
  photos: readonly { readings: VitalReading[]; at: number; id?: string }[],
): Promise<{ ok: true } | { failed: string; row?: number }> {
  const said = textOf(scan);
  const written: string[] = [];
  const undo = () => removeEntries(db, written);
  for (const [row, { readings, at, id = crypto.randomUUID() }] of photos.entries()) {
    const stands = await readRows<DeviceRow<typeof timelineEntries, "id">>(db, {
      sql: "SELECT id FROM timeline_entry WHERE id = ? AND deleted_at IS NULL",
      params: [id],
    }).catch(() => []);
    if (stands.length) {
      written.push(id);
      continue;
    }
    const saved = await createEntry(
      db,
      groupId,
      {
        kind: "vital",
        occurredAt: new Date(at).toISOString(),
        timeZone: localTimeZone(),
        details: { readings },
      },
      id,
    ).catch(() => ({ ok: false as const }));
    if (!saved.ok) {
      // Not taken back (it threw, or was refused): they stand under their ids, for the next Save to find.
      if (written.length) await undo().catch(() => null);
      return { failed: said("review.refused"), row };
    }
    written.push(id);
  }
  recordAction({ groupId, label: said("display.saved", { count: written.length }), undo });
  return { ok: true };
}
