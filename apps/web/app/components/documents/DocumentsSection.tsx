import type { GroupContext } from "~/lib/app-shell/groupContext";
import type { LocalDocument } from "~/lib/documents/documents.sync";

import { ENTRY_FILE_KIND, documentVisibleTo } from "@caretook/data/domain";
import { profile as profileText, profilePages } from "@caretook/data/i18n";
import type { LucideProps } from "lucide-react";
import { ChevronRight, FileText, Image as ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, EmptyState, ICON, List, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { rpc } from "~/lib/core/rpc";
import { PREVIEW_AAD, open, unwrapFileKey } from "~/lib/documents/documentFile";
import { groupKeyFor } from "~/lib/documents/groupKey";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { useOnline } from "~/lib/sync/useOnline";

type PreviewDocument = Pick<LocalDocument, "id" | "groupId" | "previewKey" | "wrappedKey">;
type PreviewState = { url: string | null; settled: boolean };
const NOT_SETTLED: PreviewState = { url: null, settled: false };
const NO_PREVIEW: PreviewState = { url: null, settled: true };

/** The icon a file shows where it has no picture: a PDF's page, else an image's. */
export function DocumentIcon({ mime, ...rest }: { mime: LocalDocument["mime"] } & LucideProps) {
  return mime === "application/pdf" ? <FileText {...rest} /> : <ImageIcon {...rest} />;
}

/** A downloaded document's decrypted preview as a blob URL (images only), or null while it loads or can't. */
export function usePreview(document: PreviewDocument) {
  return usePreviewState(document).url;
}

/**
 * `usePreview`, and whether it has settled: the preview is there, or it
 * won't come (no preview, offline, a refused link, a wrong key), so the icon
 * stays. Print waits on it.
 */
export function usePreviewState(document: PreviewDocument): PreviewState {
  const { id, groupId, previewKey, wrappedKey } = document;
  const [state, setState] = useState(NOT_SETTLED);
  useEffect(() => {
    if (!previewKey) return;
    let cancelled = false;
    let made: string | null = null;
    void (async () => {
      try {
        const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
        if (!links.previewUrl) {
          if (!cancelled) setState(NO_PREVIEW);
          return;
        }
        const response = await fetch(links.previewUrl);
        if (!response.ok) throw new Error(`The preview's download answered ${response.status}`);
        const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
        const bytes = await open(fileKey, new Uint8Array(await response.arrayBuffer()), PREVIEW_AAD(id));
        if (cancelled) return;
        made = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
        setState({ url: made, settled: true });
      } catch (e) {
        // No preview (offline, expired link, wrong key): the icon stays. Only
        // the document's id and the error are logged, never a key or its bytes.
        if (cancelled) return;
        console.error(`Couldn't show document ${id}'s preview`, e);
        setState(NO_PREVIEW);
      }
    })();
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setState(NOT_SETTLED);
    };
  }, [id, groupId, previewKey, wrappedKey]);
  return previewKey ? state : NO_PREVIEW;
}

/**
 * The recipient's documents, after Conditions: each one's preview (a PDF's
 * icon), name and kind, opening its sheet. Only the kinds the role may see
 * show; writers get Add (online only), and a band with nothing to show is left out.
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
  if (!shown.length && !canWrite) return null;
  return (
    <Section
      id="documents"
      title={t("documents.title")}
      actions={canWrite && <AddDocument groupId={groupId} />}
    >
      {shown.length ? (
        <DocumentList
          documents={shown}
          to={(document) => appUrls.document(groupId, document.id)}
          state={PROFILE_SHEET_STATE}
        />
      ) : (
        <EmptyState data-no-documents="">{t("documents.none")}</EmptyState>
      )}
    </Section>
  );
}

/** Add a document: a link to its sheet; offline, disabled and saying it needs a connection. */
function AddDocument({ groupId }: { groupId: string }) {
  const online = useOnline();
  const shared = useText(profileText);
  const label = (
    <RichText of={profilePages} k="documents.add" parts={{ hidden: <span className="sr-only" /> }} />
  );
  if (!online)
    return (
      <div className="flex shrink-0 flex-col items-end gap-1 text-right">
        <Button
          variant="ghost"
          size="sm"
          disabled
          aria-describedby="documents-add-offline"
          data-add-document=""
        >
          {label}
        </Button>
        <p id="documents-add-offline" className="text-muted max-w-40 text-xs" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      </div>
    );
  return (
    <Button
      to={appUrls.newDocument(groupId)}
      state={PROFILE_SHEET_STATE}
      preventScrollReset
      variant="ghost"
      size="sm"
      data-add-document=""
    >
      {label}
    </Button>
  );
}

/**
 * The documents' rows, each a link to its sheet (`to`, with the router `state`
 * it carries): preview (a PDF's icon), name, and its kind, left out for a
 * note's or event's file, which has none for the person. One display for the
 * profile's Documents and an entry's Files.
 */
export function DocumentList({
  documents,
  to,
  state,
}: {
  documents: readonly LocalDocument[];
  to: (document: LocalDocument) => string;
  state?: unknown;
}) {
  return (
    <List data-document-list="">
      {documents.map((document) => (
        <DocumentRow key={document.id} document={document} to={to(document)} state={state} />
      ))}
    </List>
  );
}

function DocumentRow({ document, to, state }: { document: LocalDocument; to: string; state: unknown }) {
  const t = useText(profilePages);
  const preview = usePreview(document);
  return (
    <li data-document={document.id} data-document-kind={document.kind}>
      <Link
        to={to}
        state={state}
        preventScrollReset
        className="motion-colors hover:bg-base-200 flex items-center gap-3 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <span className="bg-base-300/40 flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg">
          {preview ? (
            <img
              src={preview}
              alt={t("documents.preview", { name: document.name })}
              className="size-full object-cover"
              data-document-preview=""
            />
          ) : (
            <DocumentIcon
              mime={document.mime}
              className={`text-faint ${ICON}`}
              aria-hidden="true"
              data-document-icon=""
            />
          )}
        </span>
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
        <ChevronRight className={`text-faint ${ICON} shrink-0`} aria-hidden="true" />
      </Link>
    </li>
  );
}
