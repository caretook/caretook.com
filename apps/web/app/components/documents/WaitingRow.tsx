import type { WaitingEntry } from "~/lib/documents/uploadOutbox";

import { profilePages } from "@caretook/data/i18n";
import { CloudUpload, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/components/ui";
import { removeWaiting } from "~/lib/documents/removeDocument";
import { openWaitingPreview } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";
import { DocumentThumb } from "./DocumentThumb";

/** The refusals with words of their own; any other says only that it was refused. */
const REASONS = ["groupFull", "personFull", "notFound", "notAllowed"] as const;
type Reason = (typeof REASONS)[number] | "other";

/** Which words a refusal code takes: `notFound` only for a file on a note or event (the entry is gone). */
const reasonOf = (entry: WaitingEntry): Reason => {
  const code = entry.refused?.replace(/^documentService:/, "");
  const known = REASONS.find((reason) => reason === code);
  if (!known || (known === "notFound" && !("entryId" in entry.target))) return "other";
  return known;
};

/** A waiting file's preview, opened from this device's copy, as a blob URL; null while it opens or when it has none. */
function useWaitingPreview(id: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    openWaitingPreview(id)
      .then((bytes) => {
        if (!bytes || cancelled) return;
        made = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
        setUrl(made);
      })
      // Only the id and the error are logged, never a key or its bytes; the icon stays.
      .catch((e: unknown) => console.error(`Couldn't show waiting document ${id}'s preview`, e));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [id]);
  return url;
}

/**
 * A file added with no connection, in the documents' list: the shared row's
 * thumbnail (this device's preview), name and kind, marked waiting to upload;
 * once refused, the reason and Remove (no confirm, Undo in its toast). It
 * opens nothing until it has uploaded.
 */
export function WaitingRow({ entry }: { entry: WaitingEntry }) {
  const t = useText(profilePages);
  const preview = useWaitingPreview(entry.id);
  const kind = "kind" in entry.target ? entry.target.kind : null;
  const refused = entry.refused ? t(`documents.waiting.refused.${reasonOf(entry)}`) : null;
  const Mark = refused ? TriangleAlert : CloudUpload;
  return (
    <li
      className="flex items-center gap-3 px-3 py-2"
      data-waiting-document={entry.id}
      data-waiting-state={refused ? "refused" : "waiting"}
    >
      <DocumentThumb mime={entry.mime} preview={preview} alt={t("documents.preview", { name: entry.name })} />
      <span className="min-w-0 flex-1">
        <span className="font-medium wrap-break-word" data-document-name="">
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
      {refused && (
        <Button
          variant="ghost"
          size="sm"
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
