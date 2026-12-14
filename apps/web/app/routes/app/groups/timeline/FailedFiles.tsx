import type { MouseEvent } from "react";
import type { SyncDb } from "~/lib/sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { EntryFileRefusal } from "../entry/useAddEntryFile";

import { common, timelineForms } from "@caretook/data/i18n";
import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Button, Notice } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { wipesBegun } from "~/lib/documents/deviceFiles";
import { errorText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { getSync, syncUserId } from "~/lib/sync";
import { recall, remember } from "~/lib/sync/remembered";
import { liveEntryQuery, readRows } from "~/lib/timeline/timeline.sync";
import { addFileToEntry } from "../entry/useAddEntryFile";

// The files picked with a new symptom that couldn't be attached. The device
// never stored them, so they're only in this tab's memory: in the tile memory
// (`remembered.ts`), per person, group and entry, which a sign-out or another
// person's sign-in clears.

type FailedFile = {
  file: File;
  refusal: EntryFileRefusal;
  /** The words the toast said. */
  reason: string;
  /** Being tried again. */
  busy: boolean;
};
type FailedFileMap = ReadonlyMap<string, FailedFile>;

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const keyOf = (groupId: string, entryId: string) => ({ groupId, name: `failed-files/${entryId}` });

/** An entry's failed files by id, or undefined for none: a new map after each change. */
export const failedFiles = (userId: string, groupId: string, entryId: string) =>
  recall<FailedFileMap>(userId, keyOf(groupId, entryId));

/** Keep `failed` as the entry's file `id`, or with none drop that file. */
const keep = (userId: string, groupId: string, entryId: string, id: string, failed?: FailedFile) => {
  const next = new Map(failedFiles(userId, groupId, entryId));
  if (failed) next.set(id, failed);
  else next.delete(id);
  remember(userId, keyOf(groupId, entryId), next.size ? next : undefined);
  for (const listener of listeners) listener();
};

/**
 * Attach `file` to a symptom just logged, kept on the device until the symptom
 * is sent. One that can't be is remembered with its reason, for the symptom's
 * row (`FailedFiles`). With `id` it tries that failed file again: only once at
 * a time, and only while the symptom is there. Nothing is remembered once `db`
 * is no longer the open database, nor by a retry whose notice was dismissed.
 */
export async function attachSymptomFile(
  db: SyncDb,
  groupId: string,
  entryId: string,
  file: File,
  id?: string,
): Promise<void> {
  // A sign-out from here on keeps the file out of the outbox, a retry's read of its symptom included.
  const since = wipesBegun();
  const isOpen = () => syncUserId() === db.userId && getSync() === db;
  const before = id === undefined ? undefined : failedFiles(db.userId, groupId, entryId)?.get(id);
  // A second tap: the first is still trying, or has attached it.
  if (id !== undefined && (!before || before.busy)) return;
  const fileId = id ?? crypto.randomUUID();
  const wanted = () => isOpen() && (!before || !!failedFiles(db.userId, groupId, entryId)?.has(fileId));
  const settle = (failed?: FailedFile) => {
    if (wanted()) keep(db.userId, groupId, entryId, fileId, failed);
  };

  if (before) settle({ ...before, busy: true });
  try {
    if (before) {
      const [live] = await readRows<EntryRow>(db, liveEntryQuery(entryId, groupId));
      if (!live) return settle();
      if (!wanted()) return;
    }
    let failed: FailedFile | undefined;
    await addFileToEntry(db, {
      groupId,
      entryId,
      file,
      whenOffline: "wait",
      hold: true,
      since,
      onRefused: (refusal, reason) => (failed = { file, refusal, reason, busy: false }),
    });
    settle(failed);
  } catch (error) {
    console.error("Couldn't attach a file to a symptom", error);
    settle(
      before
        ? { ...before, busy: false }
        : { file, refusal: "failed", reason: errorText(error), busy: false },
    );
  }
}

/**
 * Keeps focus on the row when a press takes its button away: a retry turns
 * Retry off and it goes with its notice, as Dismiss does. Focus then goes to
 * the notice's first button if it's still there, else to the row's link.
 * Returns what to call with the file's id on each press.
 */
function usePressedFocus(failed: FailedFileMap | undefined) {
  const pressed = useRef<{ id: string; row: HTMLElement | null } | null>(null);
  const press = (id: string, e: MouseEvent<HTMLElement>) => {
    const had = document.activeElement === e.currentTarget;
    pressed.current = had ? { id, row: e.currentTarget.closest("li") } : null;
  };
  useLayoutEffect(() => {
    const was = pressed.current;
    if (!was || failed?.get(was.id)?.busy) return;
    pressed.current = null;
    // Moved on meanwhile: leave it there.
    if (document.activeElement && document.activeElement !== document.body) return;
    const to = failed?.has(was.id) ? `[data-failed-file="${was.id}"] button` : ":scope > a";
    was.row?.querySelector<HTMLElement>(to)?.focus({ preventScroll: true });
  }, [failed]);
  return press;
}

/**
 * On a symptom's row, for whoever may change it: a notice per file that
 * couldn't be attached, saying why. Retry only when the device couldn't store
 * it (the other reasons fail every time), Dismiss always. The toast speaks, so
 * the notice is no live region.
 */
export function FailedFiles({ entryId }: { entryId: string }) {
  const { id: groupId, userId } = useGroup();
  const t = useText(timelineForms);
  const kit = useText(common);
  const failed = useSyncExternalStore(
    subscribe,
    () => failedFiles(userId, groupId, entryId),
    () => undefined,
  );
  const press = usePressedFocus(failed);

  if (!failed) return null;
  return [...failed].map(([id, { file, refusal, reason, busy }]) => (
    <Notice key={id} tone="error" role="none" className="relative z-10 mt-2" data-failed-file={id}>
      <p id={`failed-file-${id}`} className="wrap-anywhere">
        {t("issues.file", { name: file.name })} {reason}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {refusal === "failed" && (
          <Button
            size="sm"
            busy={busy}
            busyLabel={t("actions.retryingFile")}
            aria-describedby={`failed-file-${id}`}
            onClick={(e) => {
              if (syncUserId() !== userId) return;
              press(id, e);
              void attachSymptomFile(getSync(), groupId, entryId, file, id);
            }}
          >
            {t("actions.retryFile")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          aria-describedby={`failed-file-${id}`}
          onClick={(e) => {
            press(id, e);
            keep(userId, groupId, entryId, id);
          }}
        >
          {kit("kit.dismiss")}
        </Button>
      </div>
    </Notice>
  ));
}
