import type { VitalReading } from "@caretook/data/schema";
import type { SyncDb } from "../sync/index";

import { scan } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { removeEntries } from "../assistant/quickEntry.sync";
import { localTimeZone } from "../core/format";
import { textOf } from "../i18n/text";
import { errorKind } from "../scan/errorKind";
import { createEntries } from "./timeline.sync";

/**
 * Adds the checked readings of scanned devices (`DisplayScan`) as vital entries: one a photo, at the time its
 * photo was taken, all or none in one write on the device, so a Save that fails leaves nothing behind and is
 * tried again whole. One action with its Undo takes them all back. `row` of a refusal: which reading.
 */
export async function addScannedVitals(
  db: SyncDb,
  groupId: string,
  photos: readonly { readings: VitalReading[]; at: number }[],
  /** How many photos the check left out, for nobody finished them: said with what was saved. */
  left = 0,
): Promise<{ ok: true } | { failed: string; row?: number }> {
  const said = textOf(scan);
  const entries = photos.map(({ readings, at }) => ({
    id: crypto.randomUUID(),
    input: {
      kind: "vital",
      occurredAt: new Date(at).toISOString(),
      timeZone: localTimeZone(),
      details: { readings },
    },
  }));
  let saved: Awaited<ReturnType<typeof createEntries>>;
  try {
    saved = await createEntries(db, groupId, entries);
  } catch (error) {
    // The one write failed whole: nothing was written. Told apart from a refusal here; the person sees the same.
    console.warn("Scanned readings weren't written", errorKind(error));
    return { failed: said("review.refused") };
  }
  if (!saved.ok) return { failed: said("review.refused"), row: saved.row };
  const ids = entries.map((entry) => entry.id);
  recordAction({
    groupId,
    label: [said("display.saved", { count: ids.length }), left && said("labs.notAdded", { count: left })]
      .filter(Boolean)
      .join(" · "),
    undo: () => removeEntries(db, ids),
  });
  return { ok: true };
}
