import type { SyncDb } from "../sync/index";
import type { KeptSeriesLater } from "./series.sync";

import { frame } from "@caretook/data/i18n";
import { recordAction } from "../app-shell/recentActions";
import { textOf } from "../i18n/text";
import { restoreSeriesLater } from "./series.sync";

/**
 * Record a "This and later" change just made on this device, wherever it was
 * asked (the Planner, the Timeline, the event's page): "Deleted", "Cancelled"
 * or "Saved: <title> and later visits", with Undo (`restoreSeriesLater`).
 */
export const recordSeriesLater = (db: SyncDb, kept: KeptSeriesLater) => {
  const label = { delete: "deletedLater", cancel: "cancelledLater", edit: "savedLater" } as const;
  return recordAction({
    groupId: kept.groupId,
    label: textOf(frame)(label[kept.action], { title: kept.title }),
    undo: () => restoreSeriesLater(db, kept),
    toastData: {
      [kept.action === "delete" ? "data-series-removed" : "data-series-changed"]: kept.seriesId,
    },
  });
};
