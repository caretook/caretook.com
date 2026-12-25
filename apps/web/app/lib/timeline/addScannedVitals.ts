import type { VitalReading } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { removeEntries } from "../assistant/quickEntry.sync";
import { localTimeZone } from "../core/format";
import { textOf } from "../i18n/text";
import { createEntry } from "./timeline.sync";

/**
 * Adds the checked readings of scanned devices (`DisplayScan`) as vital entries: one a photo, at the time its
 * photo was taken, all or none. One action with its Undo takes them all back. `row` of a refusal: which reading.
 */
export async function addScannedVitals(
  db: SyncDb,
  groupId: string,
  photos: readonly { readings: VitalReading[]; at: number }[],
): Promise<{ ok: true } | { failed: string; row?: number }> {
  const said = textOf(scan);
  const written: string[] = [];
  const undo = () => removeEntries(db, written);
  for (const [row, { readings, at }] of photos.entries()) {
    const id = crypto.randomUUID();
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
      if (written.length) await undo().catch(() => null);
      return { failed: said("review.refused"), row };
    }
    written.push(id);
  }
  recordAction({ groupId, label: said("display.saved", { count: written.length }), undo });
  return { ok: true };
}
