import type { SyncDb } from "~/lib/sync";
import { timelineForms } from "@caretook/data/i18n";
import { useSyncExternalStore } from "react";
import { Notice } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync, syncUserId } from "~/lib/sync";
import { recall, remember } from "~/lib/sync/remembered";
import { liveEntryQuery, readRows } from "~/lib/timeline/timeline.sync";
import { addFileToEntry } from "../entry/useAddEntryFile";

// Only files that could not enter the outbox. The device clears these on sign-out.
type Failure = { file: File; reason: string; busy: boolean };
type Pending = Map<string, Failure>;
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};
const key = (groupId: string, entryId: string) => ({ groupId, name: `failed-files/${entryId}` });
const pending = (userId: string, groupId: string, entryId: string) =>
  recall<Pending>(userId, key(groupId, entryId));

export async function attachSymptomFile(
  db: SyncDb,
  groupId: string,
  entryId: string,
  file: File,
  id: string = crypto.randomUUID(),
) {
  const update = (failure?: Failure) => {
    if (syncUserId() !== db.userId || getSync() !== db) return;
    const next = new Map(pending(db.userId, groupId, entryId));
    if (failure) next.set(id, failure);
    else next.delete(id);
    remember(db.userId, key(groupId, entryId), next.size ? next : undefined);
    for (const notify of listeners) notify();
  };
  const previous = pending(db.userId, groupId, entryId)?.get(id);
  if (previous?.busy) return;
  if (previous) update({ ...previous, busy: true });
  let reason = "";
  try {
    if (previous && !(await readRows(db, liveEntryQuery(entryId, groupId))).length) return update();
    const added = await addFileToEntry(db, {
      groupId,
      entryId,
      file,
      whenOffline: "wait",
      hold: true,
      onFailure: (message) => {
        reason = message;
      },
    });
    if (!added) update({ file, reason, busy: false });
    else if (previous) update();
  } catch (error) {
    console.error("Could not attach the symptom file", error);
    update({ file, reason, busy: false });
  }
}

export function SymptomFileRetry({ entryId }: { entryId: string }) {
  const { id: groupId, userId } = useGroup();
  const t = useText(timelineForms);
  const failures = useSyncExternalStore(
    subscribe,
    () => pending(userId, groupId, entryId),
    () => undefined,
  );
  if (!failures) return null;
  return (
    <>
      {[...failures].map(([id, { file, reason, busy }]) => (
        <Notice
          key={id}
          className="relative z-10 mt-2 wrap-anywhere"
          tone="error"
          action={
            busy
              ? undefined
              : {
                  label: t("actions.retryFile"),
                  onAction: () => {
                    if (syncUserId() === userId && pending(userId, groupId, entryId)?.has(id))
                      void attachSymptomFile(getSync(), groupId, entryId, file, id);
                  },
                }
          }
        >
          {t("issues.file", { name: file.name })} {reason}
        </Notice>
      ))}
    </>
  );
}
