import type { WaitingEntry } from "~/lib/documents/waitingFiles";

import { profilePages, timelineForms } from "@caretook/data/i18n";
import { CloudUpload, TriangleAlert } from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { Button, toast } from "~/components/ui";
import { ownerOf } from "~/lib/documents/addDocument";
import { refusalWhileRetried } from "~/lib/documents/refusalWhileRetried";
import { removeWaiting } from "~/lib/documents/removeDocument";
import { openWaitingPreview, retryWaiting } from "~/lib/documents/uploadOutbox";
import { textOf } from "~/lib/i18n/text";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { useBlobUrl } from "./blobUrl";
import { DocumentThumb } from "./DocumentThumb";

/** The refusals with words of their own; any other says only that it was refused. */
const REASONS = ["groupFull", "personFull", "notFound", "notAllowed"] as const;
type Reason = (typeof REASONS)[number] | "recordNotFound" | "other";

/** Which words a refusal code takes: `notFound` only for a file on an entry or a record (it is gone). */
const reasonOf = (code: string, entry: WaitingEntry): Reason => {
  const known = REASONS.find((reason) => reason === code.replace(/^documentService:/, ""));
  if (!known) return "other";
  if (known !== "notFound") return known;
  const owner = ownerOf(entry.target);
  if (!owner) return "other";
  return "entryId" in owner ? "notFound" : "recordNotFound";
};

/** The words' key for `entry`, refused with `code`: the same in the files' lists and on a symptom's row. */
export const refusedWords = (code: string, entry: WaitingEntry) =>
  `documents.waiting.refused.${reasonOf(code, entry)}` as const;

/**
 * A waiting file's preview, opened from this device's copy, as a blob URL; null while it opens, when it
 * has none, or with no `id`. It stays while `id` does, though the file has uploaded and gone from here.
 */
export function useWaitingPreview(id: string | null) {
  const load = useCallback(async () => (id ? openWaitingPreview(id) : null), [id]);
  return useBlobUrl(load, `waiting document ${id}`).url;
}

// The refused files being tried again, by id, each with the refusal it
// had (a retry clears it as it starts): one map for every screen, so a second
// tap anywhere asks nothing more while the first runs.
type Trying = ReadonlyMap<string, string | undefined>;
const NONE: Trying = new Map();
let trying: Trying = NONE;
const tryingReaders = new Set<() => void>();
const setTrying = (next: Trying) => {
  trying = next;
  for (const reader of tryingReaders) reader();
};
const subscribeTrying = (reader: () => void) => {
  tryingReaders.add(reader);
  return () => void tryingReaders.delete(reader);
};

/** Try a refused waiting file again, for screens; see `useRetryWaiting`. */
const retry = async (entry: WaitingEntry) => {
  if (trying.has(entry.id)) return;
  setTrying(new Map([...trying, [entry.id, entry.refused]]));
  const t = textOf(profilePages);
  try {
    if (await retryWaiting(getSync(), entry)) toast({ message: t("documents.waiting.saved") });
  } catch (error) {
    console.error(`Couldn't retry waiting document ${entry.id}`, error);
    toast({ message: t("errors.wentWrong") });
  } finally {
    setTrying(new Map([...trying].filter(([id]) => id !== entry.id)));
  }
};

/**
 * Retry for refused waiting files: `trying`, the ids being tried now, each with the refusal it had, and `retry(entry)`, which asks nothing for one
 * already being tried. A file that still waits after it (no connection) gets
 * the toast saying it will upload; a device store that fails, or a database
 * no longer the open one, is logged with the general toast.
 */
export function useRetryWaiting() {
  const now = useSyncExternalStore(
    subscribeTrying,
    () => trying,
    () => NONE,
  );
  return { trying: now, retry };
}

/**
 * Puts focus back on the button a press left (it's disabled while busy, which
 * drops focus) once it's usable again, unless focus moved on meanwhile.
 */
function useFocusBack(busy: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  const pressed = useRef(false);
  useLayoutEffect(() => {
    if (busy || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement && document.activeElement !== document.body) return;
    ref.current?.focus({ preventScroll: true });
  }, [busy]);
  const press = () => (pressed.current = document.activeElement === ref.current);
  return { ref, press };
}

/**
 * A file added with no connection, in the documents' list: the shared row's
 * thumbnail (this device's preview), name and kind, marked waiting to upload;
 * once refused, the reason, Retry when the person may add files there
 * (`mayRetry`), and Remove (no confirm, Undo in its toast). While its Retry
 * runs, the reason and the busy Retry stay. It opens nothing until it has uploaded.
 */
export function WaitingRow({ entry, mayRetry = false }: { entry: WaitingEntry; mayRetry?: boolean }) {
  const t = useText(profilePages);
  const forms = useText(timelineForms);
  const preview = useWaitingPreview(entry.id);
  const nameId = useId();
  const { trying, retry } = useRetryWaiting();
  const { code, busy } = refusalWhileRetried(entry, trying);
  const { ref: retryRef, press } = useFocusBack(busy);
  const kind = "kind" in entry.target ? entry.target.kind : null;
  const refused = code ? t(refusedWords(code, entry)) : null;
  const Mark = refused ? TriangleAlert : CloudUpload;
  return (
    <li
      className="flex items-center gap-3 px-3 py-2"
      data-waiting-document={entry.id}
      data-waiting-state={refused ? "refused" : "waiting"}
    >
      <DocumentThumb mime={entry.mime} preview={preview} alt={t("documents.preview", { name: entry.name })} />
      <span className="min-w-0 flex-1">
        <span id={nameId} className="font-medium wrap-break-word" data-document-name="">
          {entry.name}
        </span>
        {kind && <span className="text-muted block text-sm">{t(`documents.kinds.${kind}`)}</span>}
        <span
          className={`flex items-start gap-1 text-sm ${refused ? "text-error-ink" : "text-muted"}`}
          data-waiting-status=""
        >
          <Mark className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {refused ?? t("documents.waiting.label")}
        </span>
      </span>
      {refused && mayRetry && (
        <Button
          ref={retryRef}
          variant="ghost"
          size="sm"
          busy={busy}
          busyLabel={forms("actions.retryingFile")}
          aria-describedby={nameId}
          onClick={() => {
            press();
            void retry(entry);
          }}
          data-retry-waiting={entry.id}
        >
          {forms("actions.retryFile")}
        </Button>
      )}
      {refused && (
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          aria-label={t("documents.waiting.removeLabel", { name: entry.name })}
          onClick={() =>
            void removeWaiting(entry).catch((e: unknown) =>
              console.error(`Couldn't remove waiting document ${entry.id}`, e),
            )
          }
          data-remove-waiting={entry.id}
        >
          {t("documents.waiting.remove")}
        </Button>
      )}
    </li>
  );
}
