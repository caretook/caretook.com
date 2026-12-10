import type { LocalDocument } from "~/lib/documents/documents.sync";
import type { OpenedDocument } from "~/lib/documents/openDocument";

import { ENTRY_FILE_KIND } from "@caretook/data/domain";
import { common, profile as profileText, profilePages } from "@caretook/data/i18n";
import { FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, Loading, Message } from "~/components/ui";
import { openDocument } from "~/lib/documents/openDocument";
import { useText } from "~/lib/i18n/useText";

/**
 * The document opened for this sheet: null while it opens, then its blob URL
 * or why not. The URL is revoked when the sheet closes or the document changes.
 */
function useOpenedDocument(document: LocalDocument) {
  const { id, groupId, mime, wrappedKey } = document;
  const [opened, setOpened] = useState<{ id: string; result: OpenedDocument } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    void openDocument({ id, groupId, mime, wrappedKey }).then((result) => {
      // Only the document's id and the error are logged, never a key or its bytes.
      if (!result.ok && result.refusal === "failed")
        console.error(`Couldn't open document ${id}`, result.error);
      if (result.ok) {
        if (cancelled) return URL.revokeObjectURL(result.url);
        made = result.url;
      }
      if (!cancelled) setOpened({ id, result });
    });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, groupId, mime, wrappedKey]);
  return opened?.id === id ? opened.result : null;
}

/**
 * One document's view: its kind, then a photo shown in the sheet, or a PDF
 * behind Open, which hands it to the phone's own viewer in a new tab. The PDF
 * is decrypted when the sheet opens, so the tap opens it at once (a tab opened
 * after a wait is blocked as a pop-up). Writers get Remove (online only, no
 * confirm: its toast has Undo).
 */
export function DocumentView({
  document,
  canRemove,
  online,
  busy,
  refusal,
  onRemove,
  onClose,
}: {
  document: LocalDocument;
  canRemove: boolean;
  online: boolean;
  busy: boolean;
  /** Why the remove didn't happen. */
  refusal: string | null;
  onRemove: () => void;
  onClose: () => void;
}) {
  const t = useText(profilePages);
  const kit = useText(common);
  const shared = useText(profileText);
  const opened = useOpenedDocument(document);
  const pdf = document.mime === "application/pdf";

  return (
    <div className="space-y-4" data-document-view={document.id}>
      {document.kind !== ENTRY_FILE_KIND && (
        <p className="text-muted" data-document-kind-label="">
          {t(`documents.kinds.${document.kind}`)}
        </p>
      )}
      {!opened ? (
        <Loading label={t("documents.view.opening")} data-document-opening="" />
      ) : !opened.ok ? (
        <Message tone="error" data-document-refused={opened.refusal}>
          {t(`documents.view.${opened.refusal}`)}
        </Message>
      ) : pdf ? (
        <div className="bg-base-300/40 flex flex-col items-center gap-3 rounded-lg p-6">
          <FileText className="text-faint size-10" aria-hidden="true" />
          <Button variant="primary" href={opened.url} target="_blank" data-open-document="">
            {t("documents.view.open")}
          </Button>
        </div>
      ) : (
        <img
          src={opened.url}
          alt={document.name}
          className="bg-base-300/40 max-h-[70vh] w-full rounded-lg object-contain"
          data-document-image=""
        />
      )}
      {refusal && <Message tone="error">{refusal}</Message>}
      <div className="flex flex-wrap items-start justify-end gap-2">
        {canRemove && (
          <div className="mr-auto flex flex-col items-start gap-1">
            <Button
              variant="dangerQuiet"
              onClick={onRemove}
              disabled={!online || busy}
              aria-describedby={online ? undefined : "document-remove-offline"}
              data-remove-document=""
            >
              {t("documents.view.remove")}
            </Button>
            {!online && (
              <p id="document-remove-offline" className="text-muted text-xs" data-needs-connection="">
                {shared("needsConnection")}
              </p>
            )}
          </div>
        )}
        <Button variant="primary" onClick={onClose} data-document-done="">
          {kit("actions.done")}
        </Button>
      </div>
    </div>
  );
}

/** Removed while open, on another device. */
export function DocumentGone({ onClose }: { onClose: () => void }) {
  const t = useText(profilePages);
  const kit = useText(common);
  return (
    <div className="space-y-3" data-document-gone="">
      <p>{t("documents.view.gone")}</p>
      <div className="flex justify-end">
        <Button onClick={onClose}>{kit("kit.close")}</Button>
      </div>
    </div>
  );
}
