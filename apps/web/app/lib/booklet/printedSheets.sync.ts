import type { PrintedSheetCreateInput } from "@caretook/data/schema";
import type { ActionResult } from "../core/api";
import type { SyncDb } from "../sync/index";

import { isEasyRole } from "@caretook/data/permissions";
import { printedSheetCreateZSchema } from "@caretook/data/schema";
import { invalid } from "../core/api";
import { printedSheets } from "../sync/schema";
import { forbidden, groupFor, nowTimestamp } from "../timeline/timeline.sync";

// What each printed sheet showed, on this device: a print saves a row a page
// (`printed_sheet`), queued for upload, where printedSheetService checks it
// again. Nothing changes or removes one.

/** One printed page: its kind, the code on it, its layout and what it showed. */
export type PrintedSheetSave = Omit<PrintedSheetCreateInput, "id" | "groupId">;

/**
 * Save the records of one print, all in one write or none. For anyone who can
 * open the booklet: a viewer too, never the easy roles.
 */
export const savePrintedSheets = async (
  db: SyncDb,
  groupId: string,
  sheets: readonly PrintedSheetSave[],
): Promise<ActionResult> => {
  const role = (await groupFor(db, groupId))?.role;
  if (!role || isEasyRole(role)) return forbidden;
  const now = nowTimestamp();
  const rows: (typeof printedSheets.$inferInsert)[] = [];
  for (const sheet of sheets) {
    const parsed = printedSheetCreateZSchema.safeParse({ ...sheet, id: crypto.randomUUID(), groupId });
    if (!parsed.success) return invalid("The printed sheet's record is invalid", parsed.error);
    rows.push({
      ...parsed.data,
      shown: JSON.stringify(parsed.data.shown),
      createdAt: now,
      updatedAt: now,
      createdBy: db.userId,
      updatedBy: db.userId,
    });
  }
  await db.drizzle.transaction(async (tx) => {
    for (const row of rows) await tx.insert(printedSheets).values(row);
  });
  return { ok: true };
};
