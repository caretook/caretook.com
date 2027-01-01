import type { LocalDocument } from "~/lib/documents/documents.sync";

import { profile as profileText, profilePages } from "@caretook/data/i18n";
import { ScanText } from "lucide-react";
import { useId, useState } from "react";
import { ReaderNotice, readerNoticeDue, useCanScan } from "~/components/scan";
import { Button, Message } from "~/components/ui";
import { useDocumentText } from "~/lib/documents/documentText.sync";
import { readAgain } from "~/lib/documents/readAgain";
import { useText } from "~/lib/i18n/useText";
import { failedSaveText } from "~/lib/profiles/profileSave";

/**
 * "Read again" under an entry's file ("Read this file" while it has no text), for who may change the entry: the
 * device reads it and its text is replaced, online only. A picture is read on a phone alone, so the website has no
 * button for one. `onRead`: the file, once it is read, for the entry's check, and whether the server took no more
 * words for search.
 */
export function ReadAgain({
  document,
  online,
  forUser,
  onRead,
}: {
  document: LocalDocument;
  online: boolean;
  forUser: string;
  onRead?: (file: File, searchFull: boolean) => void;
}) {
  const t = useText(profilePages);
  const shared = useText(profileText);
  const canScan = useCanScan();
  const has = !!useDocumentText(document.id);
  const noticeId = useId();
  const offlineId = useId();
  const [state, setState] = useState<"notice" | "reading" | "done" | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (canScan === null || (!canScan && document.mime !== "application/pdf")) return null;

  const read = async () => {
    setError(null);
    setState("reading");
    try {
      const result = await readAgain(document, { canCapture: canScan, forUser });
      // A check that opens says itself that search is full.
      const unsaid = result.ok && !onRead && result.full;
      setState(result.ok && !unsaid ? "done" : null);
      if (unsaid) setError(unsaid);
      else if (result.ok) onRead?.(result.file, !!result.full);
      else setError(t(result.why === "noWords" ? "documents.view.noWords" : "documents.view.failed"));
    } catch (e) {
      setState(null);
      setError(await failedSaveText(e, forUser));
    }
  };

  // Android's notice comes before Google's reader does.
  if (state === "notice")
    return <ReaderNotice titleId={noticeId} onStart={() => void read()} onCancel={() => setState(null)} />;
  return (
    <div className="space-y-1" data-read-again="">
      <Button
        size="sm"
        icon={ScanText}
        disabled={!online}
        busy={state === "reading"}
        aria-describedby={online ? undefined : offlineId}
        onClick={() => (canScan && readerNoticeDue() ? setState("notice") : void read())}
        data-read-file={has ? "again" : "first"}
      >
        {t(has ? "documents.view.readAgain" : "documents.view.readFile")}
      </Button>
      {!online && (
        <p id={offlineId} className="text-muted text-xs" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      )}
      <p role="status" className="text-muted text-sm empty:hidden" data-read-status="">
        {state === "reading" && t("documents.view.reading")}
        {state === "done" && t("documents.view.readDone")}
      </p>
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}
