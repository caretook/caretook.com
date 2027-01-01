import type { LiveEntry } from "./useLiveEntry";

import { isPaperworkDetails } from "@caretook/data/schema";
import { lazy, Suspense, useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { appUrls } from "~/lib/app-shell/appUrls";
import { dropReading, heldReading } from "~/lib/documents/readingHandover";
import { dayKeyIn } from "~/lib/timeline/timelineDays";

const EntryPaperCheck = lazy(() => import("./EntryPaperCheck"));
const LabReportScan = lazy(() => import("./LabReportScan"));

/**
 * The check of a file of this entry's that was read again on its own sheet (`readingHandover`): a paper's own
 * check, or a lab report's, on the stored entry. It only suggests: left, nothing saved has changed. The file is
 * the entry's already, so no Save stores it again. A paper deleted meanwhile leaves its check open: its Save makes
 * a new paper of it, with the file, and the page goes there.
 */
export function EntryReading({ live, groupId }: { live: LiveEntry; groupId: string }) {
  const { entry } = live;
  const [read, setRead] = useState(() => heldReading(entry.id));
  const navigate = useNavigate();
  useEffect(dropReading, []);
  if (!read) return null;
  const close = () => setRead(null);
  if (entry.kind === "labResults")
    return live.deleted ? null : (
      <Suspense fallback={null}>
        <LabReportScan live={live} groupId={groupId} given={read} onDone={close} />
      </Suspense>
    );
  if (entry.kind !== "paperwork") return null;
  const { occurredAt, allDay, timeZone } = entry;
  return (
    <Suspense fallback={null}>
      <EntryPaperCheck
        files={[{ id: read.documentId, file: read.file, stored: true }]}
        searchFull={read.searchFull}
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
        onSaved={(saved) => {
          close();
          if (saved !== entry.id) void navigate(appUrls.entry(groupId, saved), { replace: true });
        }}
      />
    </Suspense>
  );
}
