import type { LiveEntry } from "./useLiveEntry";

import { isPaperworkDetails } from "@caretook/data/schema";
import { lazy, Suspense, useEffect, useState } from "react";
import { dropReading, heldReading } from "~/lib/documents/readingHandover";
import { dayKeyIn } from "~/lib/timeline/timelineDays";

const EntryPaperCheck = lazy(() => import("./EntryPaperCheck"));
const LabReportScan = lazy(() => import("./LabReportScan"));

/**
 * The check of a file of this entry's that was read again on its own sheet (`readingHandover`): a paper's own
 * check, or a lab report's, on the stored entry. It only suggests: left, nothing saved has changed. The file is
 * the entry's already, so no Save stores it again.
 */
export function EntryReading({ live, groupId }: { live: LiveEntry; groupId: string }) {
  const { entry } = live;
  const [read, setRead] = useState(() => heldReading(entry.id));
  useEffect(dropReading, []);
  if (!read) return null;
  const close = () => setRead(null);
  if (entry.kind === "labResults")
    return (
      <Suspense fallback={null}>
        <LabReportScan live={live} groupId={groupId} given={read.file} onDone={close} />
      </Suspense>
    );
  if (entry.kind !== "paperwork") return null;
  const { occurredAt, allDay, timeZone } = entry;
  return (
    <Suspense fallback={null}>
      <EntryPaperCheck
        files={[{ id: read.documentId, file: read.file, stored: true }]}
        day={dayKeyIn(occurredAt, timeZone)}
        onto={{
          id: entry.id,
          title: entry.title ?? "",
          summary: isPaperworkDetails(entry.details) ? entry.details.summary : "",
          at: { occurredAt, allDay, timeZone },
        }}
        onFiles={() => undefined}
        onPlain={close}
        onSaving={() => undefined}
        onSaved={close}
      />
    </Suspense>
  );
}
