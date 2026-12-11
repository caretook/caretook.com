import type { GroupContext } from "~/lib/app-shell/groupContext";
import type { LocalDocument } from "~/lib/documents/documents.sync";
import type { WaitingEntry } from "~/lib/documents/uploadOutbox";

import { ENTRY_FILE_KIND, documentVisibleTo } from "@caretook/data/domain";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { common, profilePages } from "@caretook/data/i18n";
import { ChevronRight, Pencil, Smartphone } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, EmptyState, Field, ICON, IconButton, List, Message, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { rpc } from "~/lib/core/rpc";
import { PREVIEW_AAD, open, unwrapFileKey } from "~/lib/documents/documentFile";
import { groupKeyFor } from "~/lib/documents/groupKey";
import { useKeptIds } from "~/lib/documents/keptFiles";
import { keptCopy } from "~/lib/documents/openDocument";
import { updateDocument } from "~/lib/documents/updateDocument";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";
import { failedSaveText } from "~/lib/profiles/profileSave";
import { useOnline } from "~/lib/sync/useOnline";
import { DisturbingWarning } from "./DisturbingWarning";
import { DocumentThumb } from "./DocumentThumb";
import { WaitingRow } from "./WaitingRow";

export { DocumentIcon } from "./DocumentThumb";

type PreviewDocument = Pick<LocalDocument, "id" | "groupId" | "previewKey" | "wrappedKey">;
type PreviewState = { url: string | null; settled: boolean };
const NOT_SETTLED: PreviewState = { url: null, settled: false };
const NO_PREVIEW: PreviewState = { url: null, settled: true };

/** A downloaded document's decrypted preview as a blob URL (images only), or null while it loads or can't. */
export function usePreview(document: PreviewDocument) {
  return usePreviewState(document).url;
}

/** A thumbnail's preview: none for a picture marked disturbing (the warning stands in, so it isn't fetched). */
export function useThumbnail(document: PreviewDocument & Pick<LocalDocument, "disturbingReason">) {
  return usePreview(document.disturbingReason ? { ...document, previewKey: null } : document);
}

/** The type of every preview's blob URL (previews are stored as JPEG). */
export const PREVIEW_TYPE = "image/jpeg";

/**
 * A blob URL of `PREVIEW_TYPE` for the bytes `load` gives (null: none), and
 * whether it has settled. Revoked on unmount or when `load` changes, so pass
 * a stable `load` (`useCallback`). A `load` that throws settles with no URL;
 * the error is its caller's to log (with the document's id, never its bytes).
 */
export function useBlobUrl(load: () => Promise<Uint8Array<ArrayBuffer> | null>): PreviewState {
  const [state, setState] = useState(NOT_SETTLED);
  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    load()
      .then((bytes) => {
        if (cancelled) return;
        if (!bytes) return setState(NO_PREVIEW);
        made = URL.createObjectURL(new Blob([bytes], { type: PREVIEW_TYPE }));
        setState({ url: made, settled: true });
      })
      .catch(() => {
        if (!cancelled) setState(NO_PREVIEW);
      });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setState(NOT_SETTLED);
    };
  }, [load]);
  return state;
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
    try {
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
    } catch (e) {
      // No preview (offline, expired link, wrong key): the icon stays. Only
      // the document's id and the error are logged, never a key or its bytes.
      console.error(`Couldn't show document ${id}'s preview`, e);
      return null;
    }
  }, [id, groupId, previewKey, wrappedKey]);
  const state = useBlobUrl(load);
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
          to={(document) => appUrls.document(groupId, document.id)}
          state={PROFILE_SHEET_STATE}
          canRename={canWrite}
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
 * profile's Documents and an entry's Files. `canRename` (whoever may change
 * the files) gives each row a Rename, online only. `waiting` (this user's
 * files added offline, `useWaiting`) follow as rows marked waiting, or
 * refused with the reason and Remove; one whose document has arrived is left out.
 */
export function DocumentList({
  documents,
  waiting = [],
  to,
  state,
  canRename = false,
}: {
  documents: readonly LocalDocument[];
  waiting?: readonly WaitingEntry[];
  to: (document: LocalDocument) => string;
  state?: unknown;
  canRename?: boolean;
}) {
  const arrived = new Set(documents.map((document) => document.id));
  return (
    <List data-document-list="">
      {documents.map((document) => (
        <DocumentRow
          key={document.id}
          document={document}
          to={to(document)}
          state={state}
          canRename={canRename}
        />
      ))}
      {waiting
        .filter((entry) => !arrived.has(entry.id))
        .map((entry) => (
          <WaitingRow key={entry.id} entry={entry} />
        ))}
    </List>
  );
}

function DocumentRow({
  document,
  to,
  state,
  canRename,
}: {
  document: LocalDocument;
  to: string;
  state: unknown;
  canRename: boolean;
}) {
  const t = useText(profilePages);
  const online = useOnline();
  const preview = useThumbnail(document);
  const onDevice = useKeptIds().has(document.id);
  const [renaming, setRenaming] = useState(false);
  if (renaming)
    return (
      <li data-document={document.id} data-document-kind={document.kind}>
        <RenameDocument document={document} onDone={() => setRenaming(false)} />
      </li>
    );
  return (
    <li
      className={canRename ? "flex items-center" : undefined}
      data-document={document.id}
      data-document-kind={document.kind}
    >
      <Link
        to={to}
        state={state}
        preventScrollReset
        className={`motion-colors hover:bg-base-200 flex items-center gap-3 px-3 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 ${canRename ? "min-w-0 flex-1" : ""}`}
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
      {canRename && (
        <IconButton
          label={t("documents.rename.label", { name: document.name })}
          icon={Pencil}
          disabled={!online}
          onPress={() => setRenaming(true)}
          className="mr-2 shrink-0"
          data-rename-document={document.id}
        />
      )}
    </li>
  );
}

/** A file's name in place of its row: a box with Save and Cancel; a refusal shows under it. */
function RenameDocument({ document, onDone }: { document: LocalDocument; onDone: () => void }) {
  const t = useText(profilePages);
  const shared = useText(common);
  const { userId } = useGroup();
  const [name, setName] = useState(document.name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError(t("errors.enterName"));
    if (trimmed === document.name) return onDone();
    setBusy(true);
    setError(null);
    try {
      await updateDocument(document, { name: trimmed }, userId);
      onDone();
    } catch (e) {
      setError(await failedSaveText(e, userId));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 px-3 py-2" data-document-rename="">
      <Field label={t("documents.rename.field")} kind="input">
        {(control) => (
          <input
            {...control}
            // eslint-disable-next-line jsx-a11y/no-autofocus -- the box opens from its pencil, so focus belongs in it
            autoFocus
            autoComplete="off"
            enterKeyHint="done"
            maxLength={DOCUMENT_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              } else if (e.key === "Escape") {
                e.preventDefault();
                onDone();
              }
            }}
            data-document-rename-input=""
          />
        )}
      </Field>
      {error && (
        <Message tone="error" data-document-rename-error="">
          {error}
        </Message>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={busy} onClick={() => void save()} data-rename-save="">
          {t("documents.rename.save")}
        </Button>
        <Button size="sm" onClick={onDone} data-rename-cancel="">
          {shared("kit.cancel")}
        </Button>
      </div>
    </div>
  );
}
