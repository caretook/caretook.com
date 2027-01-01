import { profilePages } from "@caretook/data/i18n";
import { useDocumentText } from "~/lib/documents/documentText.sync";
import { useText } from "~/lib/i18n/useText";

/**
 * The text read from a file, folded under it, for who sees the file: as it was read, never edited here. A
 * file read in part says so beside it. Nothing shows for a file with no text.
 */
export function DocumentText({ documentId }: { documentId: string }) {
  const t = useText(profilePages);
  const read = useDocumentText(documentId);
  if (!read) return null;
  const { text, pages, pagesRead, cut } = read;
  const notes = [
    ...(pages !== null && pagesRead !== null && pagesRead < pages
      ? [t("documents.view.pagesRead", { read: pagesRead, pages }), t("documents.view.searchPages")]
      : []),
    cut && t("documents.view.textCut"),
  ].filter(Boolean);
  return (
    <details className="border-base-300 border-t py-2" data-document-text="">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">
        {t("documents.view.readText")}
      </summary>
      {notes.length > 0 && (
        <p className="text-muted pb-2 text-sm" data-document-text-part="">
          {notes.join(" ")}
        </p>
      )}
      <p className="text-sm break-words whitespace-pre-wrap" data-document-words="">
        {text}
      </p>
    </details>
  );
}
