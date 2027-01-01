import { profilePages } from "@caretook/data/i18n";
import { useMemo } from "react";
import { useRetryWaiting } from "~/components/documents/WaitingRow";
import { refusedWords } from "~/lib/documents/refusedWords";
import { useGroup } from "~/lib/app-shell/group";
import { refusalWhileRetried } from "~/lib/documents/refusalWhileRetried";
import { removeWaiting } from "~/lib/documents/removeDocument";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";
import { FileNotice, usePressedFocus } from "./FileNotice";

/**
 * On a symptom's, vital's or dose's row, for whoever holds them on this device: a notice per
 * file of the entry's the server refused, read live from the outbox, and
 * per one being tried again (with the refusal it had, busy). It names the
 * file and why, offers Retry when the person may change the entry
 * (`mayRetry`), and Remove (no confirm, Undo in its toast) always.
 */
export function RefusedFiles({ entryId, mayRetry }: { entryId: string; mayRetry: boolean }) {
  const { id: groupId } = useGroup();
  const t = useText(profilePages);
  const waiting = useWaiting(groupId, { entryId });
  const { trying, retry } = useRetryWaiting();
  const refused = useMemo(
    () =>
      waiting.flatMap((entry) => {
        const { code, busy } = refusalWhileRetried(entry, trying);
        return code ? [{ entry, code, busy }] : [];
      }),
    [waiting, trying],
  );
  const busyById = useMemo(() => new Map(refused.map((r) => [r.entry.id, r.busy])), [refused]);
  const press = usePressedFocus(busyById, "data-refused-file");

  return refused.map(({ entry, code, busy }) => (
    <FileNotice
      key={entry.id}
      data-refused-file={entry.id}
      text={t("documents.waiting.refusedFile", { name: entry.name, reason: t(refusedWords(code, entry)) })}
      retry={
        mayRetry
          ? {
              busy,
              onPress: (e) => {
                press(entry.id, e);
                void retry(entry);
              },
            }
          : undefined
      }
      other={{
        label: t("documents.waiting.remove"),
        disabled: busy,
        onPress: (e) => {
          press(entry.id, e);
          void removeWaiting(entry).catch((error: unknown) =>
            console.error(`Couldn't remove waiting document ${entry.id}`, error),
          );
        },
      }}
    />
  ));
}
