import type { GroupContext } from "~/lib/app-shell/groupContext";
import type { LocalDocument } from "~/lib/documents/documents.sync";
import type { WaitingEntry } from "~/lib/documents/uploadOutbox";
import type { PreviewState } from "./blobUrl";

import { ENTRY_FILE_KIND, documentVisibleTo } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { ChevronRight, Smartphone } from "lucide-react";
import { useCallback } from "react";
import { Link } from "react-router";
import { Button, EmptyState, ICON, List, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { rpc } from "~/lib/core/rpc";
import { PREVIEW_AAD, open, unwrapFileKey } from "~/lib/documents/documentFile";
import { groupKeyFor } from "~/lib/documents/groupKey";
import { useKeptIds } from "~/lib/documents/keptFiles";
import { keptCopy } from "~/lib/documents/openDocument";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { DisturbingWarning } from "./DisturbingWarning";
import { DocumentThumb } from "./DocumentThumb";
import { WaitingRow } from "./WaitingRow";
import { NO_PREVIEW, useBlobUrl } from "./blobUrl";

export { DocumentIcon } from "./DocumentThumb";

type PreviewDocument = Pick<LocalDocument, "id" | "groupId" | "previewKey" | "wrappedKey">;

/** A downloaded document's decrypted preview as a blob URL (images only), or null while it loads or can't. */
export function usePreview(document: PreviewDocument) {
  return usePreviewState(document).url;
}

/** A thumbnail's preview: none for a picture marked disturbing (the warning stands in, so it isn't fetched). */
export function useThumbnail(document: PreviewDocument & Pick<LocalDocument, "disturbingReason">) {
  return usePreview(document.disturbingReason ? { ...document, previewKey: null } : document);
}

/**
 * `usePreview`, and whether it has settled: the preview is there (the
 * device's kept copy first, else the server's), or it won't come (no
 * preview, offline, a refused link, a wrong key), so the icon stays. Print
 * waits on it.
 */
export function usePreviewState(document: PreviewDocument): PreviewState {
  const { id, groupId, previewKey, wrappedKey } = document;
  const load = useCallback(async () => {
    if (!previewKey) return null;
    // A preview this device keeps shows first, with no connection; a kept
    // copy that won't open is logged by `keptCopy` and the server's is tried.
    const kept = (await keptCopy(id))?.preview;
    if (kept) return kept;
    const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
    if (!links.previewUrl) return null;
    const response = await fetch(links.previewUrl);
    if (!response.ok) throw new Error(`The preview's download answered ${response.status}`);
    const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
    return await open(fileKey, new Uint8Array(await response.arrayBuffer()), PREVIEW_AAD(id));
  }, [id, groupId, previewKey, wrappedKey]);
  const state = useBlobUrl(load, `document ${id}`);
  return previewKey ? state : NO_PREVIEW;
}

/**
 * The recipient's documents, after Conditions: each one's preview (a PDF's
 * icon), name and kind, opening its sheet, then this user's files waiting to
 * upload. Only the kinds the role may see show; writers get Add (offline too:
 * the file waits), and a band with nothing to show is left out.
 */
export function DocumentsSection({
  groupId,
  documents,
  role,
  canWrite,
}: {
  groupId: string;
  documents: LocalDocument[];
  role: GroupContext["role"];
  canWrite: boolean;
}) {
  const t = useText(profilePages);
  const shown = documents.filter((d) => documentVisibleTo(d.kind, role));
  const waiting = useWaiting(groupId, "profile");
  if (!shown.length && !waiting.length && !canWrite) return null;
  return (
    <Section
      id="documents"
      title={t("documents.title")}
      actions={canWrite && <AddDocument groupId={groupId} />}
    >
      {shown.length || waiting.length ? (
        <DocumentList
          documents={shown}
          waiting={waiting}
          mayRetry={canWrite}
          to={(document) => appUrls.document(groupId, document.id)}
          state={PROFILE_SHEET_STATE}
        />
      ) : (
        <EmptyState data-no-documents="">{t("documents.none")}</EmptyState>
      )}
    </Section>
  );
}

/** Add a document: a link to its sheet, online or not (offline, the file waits to upload). */
function AddDocument({ groupId }: { groupId: string }) {
  return (
    <Button
      to={appUrls.newDocument(groupId)}
      state={PROFILE_SHEET_STATE}
      preventScrollReset
      variant="ghost"
      size="sm"
      data-add-document=""
    >
      <RichText of={profilePages} k="documents.add" parts={{ hidden: <span className="sr-only" /> }} />
    </Button>
  );
}

/**
 * The documents' rows, each a link to its sheet (`to`, with the router `state`
 * it carries): preview (a PDF's icon), name, and its kind, left out for a
 * note's or event's file, which has none for the person. One display for the
 * profile's Documents and an entry's Files; a file is renamed from its sheet. `waiting` (this user's
 * files added offline, `useWaiting`) follow as rows marked waiting, or
 * refused with the reason, Retry for whoever may add files there (`mayRetry`)
 * and Remove; one whose document has arrived is left out. Each is keyed by
 * its first id, so a file sealed again under a new id stays the same row.
 * `onOpen` hears a tap on a row, before its sheet opens.
 */
export function DocumentList({
  documents,
  waiting = [],
  mayRetry = false,
  to,
  state,
  onOpen,
}: {
  documents: readonly LocalDocument[];
  waiting?: readonly WaitingEntry[];
  mayRetry?: boolean;
  to: (document: LocalDocument) => string;
  state?: unknown;
  onOpen?: () => void;
}) {
  const arrived = new Set(documents.map((document) => document.id));
  return (
    <List data-document-list="">
      {documents.map((document) => (
        <DocumentRow key={document.id} document={document} to={to(document)} state={state} onOpen={onOpen} />
      ))}
      {waiting
        .filter((entry) => !arrived.has(entry.id))
        .map((entry) => (
          <WaitingRow key={entry.firstId} entry={entry} mayRetry={mayRetry} />
        ))}
    </List>
  );
}

function DocumentRow({
  document,
  to,
  state,
  onOpen,
}: {
  document: LocalDocument;
  to: string;
  state: unknown;
  onOpen?: () => void;
}) {
  const t = useText(profilePages);
  const preview = useThumbnail(document);
  const onDevice = useKeptIds().has(document.id);
  return (
    <li data-document={document.id} data-document-kind={document.kind}>
      <Link
        to={to}
        state={state}
        onClick={onOpen}
        preventScrollReset
        className="motion-colors hover:bg-base-200 flex items-center gap-3 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <DocumentThumb
          mime={document.mime}
          preview={preview}
          alt={t("documents.preview", { name: document.name })}
        >
          {document.disturbingReason ? (
            <DisturbingWarning reason={document.disturbingReason} compact>
              {null}
            </DisturbingWarning>
          ) : undefined}
        </DocumentThumb>
        <span className="min-w-0 flex-1">
          <span className="font-medium wrap-break-word" data-document-name="">
            {document.name}
          </span>
          {document.kind !== ENTRY_FILE_KIND && (
            <span className="text-muted block text-sm" data-document-kind-label="">
              {t(`documents.kinds.${document.kind}`)}
            </span>
          )}
        </span>
        {onDevice && (
          <Smartphone
            className={`text-faint ${ICON} shrink-0`}
            role="img"
            aria-label={t("documents.view.onDevice")}
            data-on-device=""
          />
        )}
        <ChevronRight className={`text-faint ${ICON} shrink-0`} aria-hidden="true" />
      </Link>
    </li>
  );
}
