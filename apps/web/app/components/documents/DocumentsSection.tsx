import type { GroupContext } from "~/lib/app-shell/groupContext";
import type { LocalDocument } from "~/lib/documents/documents.sync";

import { documentVisibleTo } from "@caretook/data/domain";
import { profilePages } from "@caretook/data/i18n";
import { ChevronRight, FileText, Image as ImageIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Button, EmptyState, ICON, List, Section } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { rpc } from "~/lib/core/rpc";
import { fromBase64Url, PREVIEW_AAD, open, unwrapFileKey } from "~/lib/documents/documentFile";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { PROFILE_SHEET_STATE } from "~/lib/profiles/profileSheetLink";

/** A group's key, fetched once per group while the page lives (memory only, never stored). */
const groupKeys = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

/**
 * The group's file key: asked of the server the first time, then kept in
 * memory. A failed ask is forgotten, so the next call tries again.
 */
export const groupKeyFor = (groupId: string) => {
  let key = groupKeys.get(groupId);
  if (!key) {
    key = rpc.documents.groupKey({ groupId }).then(({ key: encoded }) => fromBase64Url(encoded));
    groupKeys.set(groupId, key);
    key.catch(() => groupKeys.delete(groupId));
  }
  return key;
};

/** A downloaded document's decrypted preview as a blob URL (images only), or null while it loads or can't. */
export function usePreview(document: Pick<LocalDocument, "id" | "groupId" | "previewKey" | "wrappedKey">) {
  const { id, groupId, previewKey, wrappedKey } = document;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!previewKey) return;
    let cancelled = false;
    let made: string | null = null;
    void (async () => {
      try {
        const [groupKey, links] = await Promise.all([groupKeyFor(groupId), rpc.documents.links({ id })]);
        if (!links.previewUrl) return;
        const response = await fetch(links.previewUrl);
        if (!response.ok) throw new Error(`The preview's download answered ${response.status}`);
        const fileKey = await unwrapFileKey(groupKey, wrappedKey, id);
        const bytes = await open(fileKey, new Uint8Array(await response.arrayBuffer()), PREVIEW_AAD(id));
        if (cancelled) return;
        made = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
        setUrl(made);
      } catch (e) {
        // No preview (offline, expired link, wrong key): the icon stays. Only
        // the document's id and the error are logged, never a key or its bytes.
        if (!cancelled) console.error(`Couldn't show document ${id}'s preview`, e);
      }
    })();
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [id, groupId, previewKey, wrappedKey]);
  return url;
}

/**
 * The recipient's documents, after Conditions: each one's preview (a PDF's
 * icon), name and kind, opening its sheet. Only the kinds the role may see
 * show; writers get Add, and a band with nothing to show is left out.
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
      actions={
        canWrite && (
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
        )
      }
    >
      {shown.length ? (
        <List data-document-list="">
          {shown.map((document) => (
            <DocumentRow key={document.id} groupId={groupId} document={document} />
          ))}
        </List>
      ) : (
        <EmptyState data-no-documents="">{t("documents.none")}</EmptyState>
      )}
    </Section>
  );
}

function DocumentRow({ groupId, document }: { groupId: string; document: LocalDocument }) {
  const t = useText(profilePages);
  const preview = usePreview(document);
  const Icon = document.mime === "application/pdf" ? FileText : ImageIcon;
  return (
    <li data-document={document.id} data-document-kind={document.kind}>
      <Link
        to={appUrls.document(groupId, document.id)}
        state={PROFILE_SHEET_STATE}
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
            <Icon className={`text-faint ${ICON}`} aria-hidden="true" data-document-icon="" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="font-medium wrap-break-word" data-document-name="">
            {document.name}
          </span>
          <span className="text-muted block text-sm" data-document-kind-label="">
            {t(`documents.kinds.${document.kind}`)}
          </span>
        </span>
        <ChevronRight className={`text-faint ${ICON} shrink-0`} aria-hidden="true" />
      </Link>
    </li>
  );
}
