import type { SyncDb } from "~/lib/sync";
import type { EntryRow } from "~/lib/timeline/timeline.sync";
import type { EntryFileRefusal } from "../entry/useAddEntryFile";

import { common, timelineForms } from "@caretook/data/i18n";
import { useMemo, useSyncExternalStore } from "react";
import { useGroup } from "~/lib/app-shell/group";
import { wipesBegun } from "~/lib/documents/deviceFiles";
import { errorText } from "~/lib/i18n/errorText";
import { useText } from "~/lib/i18n/useText";
import { getSync, syncUserId } from "~/lib/sync";
import { recall, remember } from "~/lib/sync/remembered";
import { liveEntryQuery, readRows } from "~/lib/timeline/timeline.sync";
import { addFileToEntry } from "../entry/useAddEntryFile";
import { FileNotice, usePressedFocus } from "./FileNotice";

// The files picked with a new symptom, vital or dose that couldn't be attached. The device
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
 * Attach `file` to an entry just logged, kept on the device until the entry
 * is sent. One that can't be is remembered with its reason, for the entry's
 * row (`FailedFiles`). With `id` it tries that failed file again: only once at
 * a time, and only while the entry is there. Nothing is remembered once `db`
 * is no longer the open database, nor by a retry whose notice was dismissed.
 */
export async function attachEntryFile(
  db: SyncDb,
  groupId: string,
  entryId: string,
  file: File,
  id?: string,
): Promise<void> {
  // A sign-out from here on keeps the file out of the outbox, a retry's read of its entry included.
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
      owner: { entryId },
      file,
      whenOffline: "wait",
      hold: true,
      since,
      onRefused: (refusal, reason) => (failed = { file, refusal, reason, busy: false }),
    });
    settle(failed);
  } catch (error) {
    console.error("Couldn't attach a file to an entry", error);
    settle(
      before
        ? { ...before, busy: false }
        : { file, refusal: "failed", reason: errorText(error), busy: false },
    );
  }
}

/**
 * On its entry's row, for whoever may change it: a notice per file that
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
  const busyById = useMemo(() => failed && new Map([...failed].map(([id, f]) => [id, f.busy])), [failed]);
  const press = usePressedFocus(busyById, "data-failed-file");

  if (!failed) return null;
  return [...failed].map(([id, { file, refusal, reason, busy }]) => (
    <FileNotice
      key={id}
      data-failed-file={id}
      text={`${t("issues.file", { name: file.name })} ${reason}`}
      retry={
        refusal === "failed"
          ? {
              busy,
              onPress: (e) => {
                if (syncUserId() !== userId) return;
                press(id, e);
                void attachEntryFile(getSync(), groupId, entryId, file, id);
              },
            }
          : undefined
      }
      other={{
        label: kit("kit.dismiss"),
        onPress: (e) => {
          press(id, e);
          keep(userId, groupId, entryId, id);
        },
      }}
    />
  ));
}
