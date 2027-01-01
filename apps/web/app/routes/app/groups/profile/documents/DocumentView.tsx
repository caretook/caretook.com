import type { FileAudience } from "@caretook/data/domain";
import type { LocalDocument } from "~/lib/documents/documents.sync";
import type { OpenedDocument } from "~/lib/documents/openDocument";
import type { DocumentRenaming } from "./useDocumentRename";
import type { ReactNode } from "react";

import { DISTURBING_REASON_MAX, ENTRY_FILE_KIND, isImageMime, NOTE_FILE_KIND } from "@caretook/data/domain";
import { common, profile as profileText, profilePages } from "@caretook/data/i18n";
import { FileText, Pencil, Share2, Smartphone, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { AudienceField, DisturbingWarning } from "~/components/documents";
import { DocumentText } from "~/components/documents/DocumentText";
import { Enlarge } from "~/components/documents/Enlarge";
import { PdfView } from "~/components/documents/PdfPages";
import { RenameDocument } from "~/components/documents/RenameDocument";
import { PhotoFull } from "~/components/scan/PhotoFull";
import { Button, Field, IconButton, Loading, Message, ToggleField } from "~/components/ui";
import { keptByDefault, setKept, useKept } from "~/lib/documents/keptFiles";
import { openDocument } from "~/lib/documents/openDocument";
import { updateDocument } from "~/lib/documents/updateDocument";
import { useText } from "~/lib/i18n/useText";
import { isNativeApp, saveFile } from "~/lib/native/platform";
import { failedSaveText } from "~/lib/profiles/profileSave";

/**
 * The document opened for this sheet: null while it opens, then its blob URL
 * or why not. The URL is revoked when the sheet closes or the document changes.
 */
function useOpenedDocument(document: LocalDocument) {
  const { id, groupId, mime, wrappedKey, sealedAs } = document;
  const [opened, setOpened] = useState<{ id: string; result: OpenedDocument } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    void openDocument({ id, groupId, mime, wrappedKey, sealedAs }).then((result) => {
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
  }, [id, groupId, mime, wrappedKey, sealedAs]);
  return opened?.id === id ? opened.result : null;
}

/**
 * Mark a document's picture disturbing with `reason`, or clear the mark
 * (null), as `forUser`, with Undo: null when done, else why not, as text.
 */
export async function markDocument(
  document: LocalDocument,
  reason: string | null,
  forUser: string,
): Promise<string | null> {
  try {
    await updateDocument(document, { disturbingReason: reason }, forUser);
    return null;
  } catch (e) {
    return failedSaveText(e, forUser);
  }
}

/**
 * Change a document's audience to `audience` as `forUser`, with Undo: null
 * when done, else why not, as text.
 */
export async function changeAudience(
  document: LocalDocument,
  audience: FileAudience,
  forUser: string,
): Promise<string | null> {
  try {
    await updateDocument(document, { audience }, forUser);
    return null;
  } catch (e) {
    return failedSaveText(e, forUser);
  }
}

/**
 * One document's view: its kind, then the photo or the PDF's first page, shown
 * alike. A tap on it opens it over the whole screen, to be enlarged; on the
 * website a PDF opens in a new tab, whose reader is better there (decrypted when
 * the sheet opens, so at once: a tab opened after a wait is blocked as a
 * pop-up). In the apps Share stands under it. A photo marked disturbing shows
 * the warning in its place until Show. Whoever may remove it renames it (its
 * pencil opens the name in a box, online only, with Undo), gets Remove (online
 * only, no confirm: its toast has Undo) and, on a photo, Mark disturbing (a
 * reason, then Save) or Remove disturbing mark, online, with Undo, and changes who can see
 * it; everyone who sees it is shown that audience.
 */
export function DocumentView({
  document,
  canRemove,
  online,
  busy,
  refusal,
  removed,
  onRemove,
  rename,
  onMark,
  choices,
  onAudience,
  readAgain,
  onClose,
}: {
  document: LocalDocument;
  /** Whoever may remove the file also marks it. */
  canRemove: boolean;
  online: boolean;
  busy: boolean;
  /** Why the remove didn't happen. */
  refusal: string | null;
  /** Removed here: the sheet is closing, and nothing half written in it is worth asking about. */
  removed: boolean;
  onRemove: () => void;
  /** Rename, for whoever may remove the file. */
  rename: DocumentRenaming;
  /** Mark (a reason) or clear (null): resolves null when done, else why not. */
  onMark: (reason: string | null) => Promise<string | null>;
  /** The levels this member may give the file. */
  choices: readonly FileAudience[];
  /** Change who can see it: resolves null when done, else why not. */
  onAudience: (audience: FileAudience) => Promise<string | null>;
  /** "Read again", for an entry's file and who may change it. */
  readAgain?: ReactNode;
  onClose: () => void;
}) {
  const t = useText(profilePages);
  const kit = useText(common);
  const shared = useText(profileText);
  const opened = useOpenedDocument(document);
  const pdf = document.mime === "application/pdf";
  const reason = document.disturbingReason;

  return (
    <div
      className="space-y-4"
      data-document-view={document.id}
      data-sheet-aside={removed ? "" : undefined}
      data-sheet-done={removed ? "" : undefined}
    >
      {canRemove ? (
        <Rename document={document} online={online} rename={rename} />
      ) : (
        <KindLabel kind={document.kind} />
      )}
      {!opened ? (
        <Loading label={t("documents.view.opening")} data-document-opening="" />
      ) : !opened.ok ? (
        <Message tone="error" data-document-refused={opened.refusal}>
          {t(`documents.view.${opened.refusal}`)}
        </Message>
      ) : pdf ? (
        <div className="space-y-2">
          <PdfView
            file={opened.file}
            name={document.name}
            newTab={isNativeApp() ? null : opened.url}
            unread={
              <div
                className="bg-base-300/40 flex flex-col items-center gap-3 rounded-lg p-6 text-center"
                data-document-unread=""
              >
                <FileText className="text-faint size-10" aria-hidden="true" />
                <p>{t("documents.view.notShown")}</p>
                {!isNativeApp() && (
                  <Button href={opened.url} target="_blank" data-open-document="">
                    {t("documents.view.open")}
                  </Button>
                )}
              </div>
            }
          />
          <ShareFile file={opened.file} document={document} />
        </div>
      ) : (
        <ShownUnlessMarked reason={reason}>
          <div className="space-y-2">
            <Photo url={opened.url} name={document.name} />
            <ShareFile file={opened.file} document={document} />
          </div>
        </ShownUnlessMarked>
      )}
      <DocumentText documentId={document.id} />
      {readAgain}
      {canRemove && isImageMime(document.mime) && (
        // Keyed by the mark, so a mark set or cleared elsewhere starts it afresh.
        <DisturbingMark key={reason ?? ""} reason={reason} online={online} onMark={onMark} />
      )}
      {canRemove ? (
        <AudienceChange
          audience={document.audience}
          choices={choices}
          online={online}
          onAudience={onAudience}
        />
      ) : (
        <p className="text-muted" data-document-audience={document.audience}>
          {t("documents.audience.label")} {t(`documents.audience.${document.audience}`)}
        </p>
      )}
      <KeepOnDevice document={document} />
      {refusal && <Message tone="error">{refusal}</Message>}
      <div className="flex flex-wrap items-start justify-end gap-2">
        {canRemove && (
          <div className="mr-auto flex flex-col items-start gap-1">
            <Button
              variant="dangerQuiet"
              onClick={onRemove}
              busy={busy}
              disabled={!online}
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

/** A photo, and over the whole screen on a tap. */
function Photo({ url, name }: { url: string; name: string }) {
  const t = useText(profilePages);
  const [full, setFull] = useState(false);
  return (
    <>
      <Enlarge label={t("documents.view.enlarge", { name })} onOpen={() => setFull(true)}>
        <img
          src={url}
          alt={name}
          className="bg-base-300/40 max-h-[70vh] w-full rounded-lg object-contain"
          data-document-image=""
        />
      </Enlarge>
      {full && (
        <PhotoFull
          url={url}
          alt={name}
          close={t("documents.view.closeFull")}
          onClose={() => setFull(false)}
        />
      )}
    </>
  );
}

const ENDINGS: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

/** In the apps: the opened file to the phone's share sheet, under its name and its type's ending. */
function ShareFile({ file, document }: { file: Blob; document: LocalDocument }) {
  const t = useText(profilePages);
  const [busy, setBusy] = useState(false);
  if (!isNativeApp()) return null;
  const share = async () => {
    const { name, mime } = document;
    const ending = ENDINGS[mime] ?? "";
    const ended = name
      .toLowerCase()
      .replace(/\.jpeg$/, ".jpg")
      .endsWith(ending);
    setBusy(true);
    try {
      await saveFile(ended ? name : `${name}${ending}`, file);
    } catch (error) {
      console.error("Couldn't hand the document to the share sheet", error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button
      variant="ghost"
      className="-ml-4"
      icon={Share2}
      busy={busy}
      onClick={() => void share()}
      data-share-document=""
    >
      {t("documents.view.share")}
    </Button>
  );
}

function KindLabel({ kind }: { kind: LocalDocument["kind"] }) {
  const t = useText(profilePages);
  if (kind === ENTRY_FILE_KIND || kind === NOTE_FILE_KIND) return null;
  return (
    <p className="text-muted" data-document-kind-label="">
      {t(`documents.kinds.${kind}`)}
    </p>
  );
}

/**
 * The kind, with a pencil (online only) that swaps it for the name in a box;
 * a save closes the box, a refusal shows under it.
 */
function Rename({
  document,
  online,
  rename,
}: {
  document: LocalDocument;
  online: boolean;
  rename: DocumentRenaming;
}) {
  const t = useText(profilePages);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { result } = rename;
  // Each answer is a new object: a save closes the box, a refusal shows in it.
  const [answered, setAnswered] = useState(result);
  if (result !== answered) {
    setAnswered(result);
    if (result?.ok) setEditing(false);
    else if (result) setError(result.error);
  }
  if (editing)
    return (
      <RenameDocument
        name={document.name}
        busy={rename.busy}
        offline={!online}
        error={error}
        onSave={rename.save}
        onDone={() => setEditing(false)}
      />
    );
  return (
    <div className="flex items-center justify-between gap-2">
      <KindLabel kind={document.kind} />
      <IconButton
        label={t("documents.rename.label", { name: document.name })}
        icon={Pencil}
        disabled={!online}
        onPress={() => {
          setError(null);
          setEditing(true);
        }}
        className="ml-auto shrink-0"
        data-rename-document={document.id}
      />
    </div>
  );
}

/**
 * "Keep on this device" for a file not of a default kind (device-local, so it
 * works offline); a default kind is kept anyway and says so.
 */
function KeepOnDevice({ document }: { document: LocalDocument }) {
  const t = useText(profilePages);
  const kept = useKept(document.id);
  if (keptByDefault(document))
    return (
      <p className="text-muted flex items-center gap-2" data-document-on-device="">
        <Smartphone className="size-4 shrink-0" aria-hidden="true" />
        {t("documents.view.onDevice")}
      </p>
    );
  return (
    <ToggleField
      label={t("documents.view.keep")}
      help={t("documents.view.keepHelp")}
      checked={kept}
      onChange={(e) => {
        setKept(document.id, e.target.checked).catch((error: unknown) =>
          console.error(`Couldn't change keeping document ${document.id}`, error),
        );
      }}
      data-keep-on-device=""
    />
  );
}

/**
 * Who can see the file, for whoever may change it: the shared audience
 * control, online only; a refusal shows under it.
 */
function AudienceChange({
  audience,
  choices,
  online,
  onAudience,
}: {
  audience: FileAudience;
  choices: readonly FileAudience[];
  online: boolean;
  onAudience: (audience: FileAudience) => Promise<string | null>;
}) {
  const t = useText(profilePages);
  const shared = useText(profileText);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = async (next: FileAudience) => {
    setBusy(true);
    setError(null);
    try {
      setError(await onAudience(next));
    } catch (e) {
      console.error("Couldn't change the audience", e);
      setError(t("errors.wentWrong"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2" data-document-audience-change="" aria-busy={busy || undefined}>
      <AudienceField
        name="audience"
        choices={choices}
        value={audience}
        onChange={(next) => void change(next)}
        disabled={!online || busy}
      />
      {!online && (
        <p className="text-muted text-xs" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      )}
      {error && <Message tone="error">{error}</Message>}
    </div>
  );
}

/**
 * The picture, or the warning in its place while it is marked. Keyed by the
 * reason, so a reason changed elsewhere hides a shown picture again.
 */
function ShownUnlessMarked({ reason, children }: { reason: string | null; children: ReactNode }) {
  return reason ? (
    <DisturbingWarning key={reason} reason={reason}>
      {children}
    </DisturbingWarning>
  ) : (
    children
  );
}

/**
 * A photo's mark: unmarked, "Mark disturbing" opens a reason box with Save and
 * Cancel; marked, "Remove disturbing mark". Both online only; a refusal shows under them.
 */
function DisturbingMark({
  reason,
  online,
  onMark,
}: {
  reason: string | null;
  online: boolean;
  onMark: (reason: string | null) => Promise<string | null>;
}) {
  const t = useText(profilePages);
  const kit = useText(common);
  const shared = useText(profileText);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (next: string | null) => {
    setBusy(true);
    setError(null);
    try {
      const failed = await onMark(next);
      if (failed) setError(failed);
      else setEditing(false);
    } catch (e) {
      console.error("Couldn't change the mark", e);
      setError(t("errors.wentWrong"));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    const trimmed = draft.trim();
    if (trimmed) void save(trimmed);
  };

  return (
    <div
      className="space-y-2"
      data-disturbing-mark=""
      data-sheet-unsaved={editing && draft.trim() ? "" : undefined}
    >
      {editing ? (
        <>
          <Field
            label={t("documents.disturbing.reason")}
            help={t("documents.disturbing.reasonHelp")}
            kind="input"
          >
            {(control) => (
              <input
                {...control}
                // eslint-disable-next-line jsx-a11y/no-autofocus -- the box opens from its button, so focus belongs in it
                autoFocus
                autoComplete="off"
                enterKeyHint="done"
                maxLength={DISTURBING_REASON_MAX}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submit();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setEditing(false);
                  }
                }}
                data-disturbing-reason-input=""
              />
            )}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              busy={busy}
              disabled={!online || !draft.trim()}
              onClick={submit}
              data-disturbing-save=""
            >
              {t("documents.disturbing.save")}
            </Button>
            <Button size="sm" onClick={() => setEditing(false)} data-disturbing-cancel="">
              {kit("kit.cancel")}
            </Button>
          </div>
        </>
      ) : (
        <Button
          size="sm"
          icon={TriangleAlert}
          busy={busy}
          disabled={!online}
          aria-describedby={online ? undefined : "document-mark-offline"}
          onClick={() => (reason ? void save(null) : setEditing(true))}
          data-disturbing-toggle={reason ? "clear" : "mark"}
        >
          {t(reason ? "documents.disturbing.clear" : "documents.disturbing.mark")}
        </Button>
      )}
      {!online && (
        <p id="document-mark-offline" className="text-muted text-xs">
          {shared("needsConnection")}
        </p>
      )}
      {error && <Message tone="error">{error}</Message>}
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
