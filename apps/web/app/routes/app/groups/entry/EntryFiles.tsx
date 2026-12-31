import type { FileOwner } from "@caretook/data/domain";
import type { DocumentRow } from "~/lib/documents/documents.sync";

import { fileOwnerKey } from "@caretook/data/domain";
import { entryMembers, entrySections as sectionText } from "@caretook/data/i18n";
import { FileUp, ImagePlus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { DocumentList } from "~/components/documents/DocumentsSection";
import { FileStack } from "~/components/documents/FileStack";
import { RemovedFiles, useRemovedFiles } from "~/components/documents/RemovedFiles";
import { Button, ownPress } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { ownerFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { ENTRY_FILE_STATE } from "~/lib/documents/entryFileLink";
import { onDemo } from "~/lib/marketing/noindex";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";
import { storePaperFiles } from "~/lib/paperwork/storePaperFiles";
import { getSync } from "~/lib/sync";
import { PDF_ACCEPT } from "~/lib/scan/readStill";
import { recall, remember } from "~/lib/sync/remembered";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { EntrySection } from "./EntrySection";
import { useAddEntryFile } from "./useAddEntryFile";

/**
 * The Files of a stored entry or of a record (a provider, medication, care period or todo), a band that starts closed (its
 * summary a `FileStack` of the ready files; the person opens it), but for
 * coming back from one of its files, which finds it open (and a paper's, open from the start: `startOpen`): its ready,
 * not-removed files in the Documents list's display, each opening its sheet
 * (at `to`, by default over the owner's page),
 * then this user's files waiting to upload to it. Everyone who sees the owner
 * sees them; whoever may change its text (`canAdd`: not on a rescheduled
 * event, whose files stay as they were; nobody on the demo, `onDemo`)
 * gets Add (offline too: the file waits) and Retry on a refused one, and the band shows for them even with no
 * files: then it's no disclosure, just "None" and the compact Add on its
 * right. On a form's sheet the band takes `EntrySection`'s `sheet` look, under a
 * record's notes box its `flush` one.
 * After it, owners and admins have the files removed from it lately
 * (`RemovedFiles`), while its files may change.
 */
export function EntryFiles({
  owner,
  canAdd: mayChange,
  to,
  bare = false,
  look,
  startOpen = false,
  pdfOnly = false,
  ensureOwner,
}: {
  owner: FileOwner;
  canAdd: boolean;
  to?: (documentId: string) => string;
  /** Just Add and the list, with no band around them (a sheet of its own), and "None" when empty. */
  bare?: boolean;
  look?: "sheet" | "flush";
  /** The band starts open while it holds a file (a paper's, whose file is what it is). */
  startOpen?: boolean;
  /** It takes PDFs only (a paper's, on the website: `papersPdfOnly`). */
  pdfOnly?: boolean;
  /** Makes the owner before its first file, where it may not be there yet (`useAddEntryFile`). */
  ensureOwner?: () => Promise<boolean>;
}) {
  const t = useText(sectionText);
  const members = useText(entryMembers);
  const group = useGroup();
  const canAdd = mayChange && !onDemo();
  const query = ownerFilesQuery(owner);
  const { rows } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const files = useMemo(() => toDocuments(rows), [rows]);
  const waiting = useWaiting(group.id, owner);
  const picker = useFilePicker(owner, { pdfOnly, ensureOwner });
  const { returned, leaving } = useReturnFromFile(group, owner);
  const any = files.length > 0 || waiting.length > 0;
  const removedFiles = useRemovedFiles(group.id, owner);
  const removed = mayChange && <RemovedFiles files={removedFiles} />;
  if (!any && !canAdd && !bare) return removed || null;
  const add = (compact: boolean) => (
    <div className="flex items-center gap-2" data-add-file="">
      {picker.input}
      <AddFileButton compact={compact} pdfOnly={pdfOnly} disabled={picker.busy} onClick={picker.open} />
    </div>
  );
  if (bare)
    return (
      <div className="space-y-1.5" data-region="files">
        {canAdd && add(false)}
        {any ? (
          <DocumentList
            documents={files}
            waiting={waiting}
            mayRetry={canAdd}
            to={(file) => to?.(file.id) ?? appUrls.ownerFile(group.id, owner, file.id)}
            state={ENTRY_FILE_STATE}
          />
        ) : (
          <p className="text-faint text-sm">{members("sections.none")}</p>
        )}
        {removed}
      </div>
    );
  return (
    <>
      <EntrySection
        region="files"
        look={look}
        title={t("files.title")}
        empty={!any}
        showEmpty={canAdd}
        action={canAdd && add(true)}
        defaultOpen={returned || startOpen}
        summary={files.length ? <FileStack files={files} /> : undefined}
      >
        {canAdd && add(false)}
        {any && (
          <DocumentList
            documents={files}
            waiting={waiting}
            mayRetry={canAdd}
            to={(file) => to?.(file.id) ?? appUrls.ownerFile(group.id, owner, file.id)}
            state={ENTRY_FILE_STATE}
            onOpen={leaving}
          />
        )}
      </EntrySection>
      {removed}
    </>
  );
}

const NO_ROWS: DocumentRow[] = [];

/**
 * A file's sheet takes the place of the page or sheet its band is on, so
 * closing it mounts the band anew. `leaving` notes the history entry a file is
 * opened from, and `returned` says this band came back to it (any other visit
 * is a new one). In the tile cache: memory only, one per user and group.
 */
function useReturnFromFile({ id: groupId, userId }: { id: string; userId: string }, owner: FileOwner) {
  const { key } = useLocation();
  const slot = { groupId, name: "entryFiles:from" };
  const here = JSON.stringify([key, fileOwnerKey(owner)]);
  const [returned] = useState(() => recall<string>(userId, slot) === here);
  return { returned, leaving: () => remember(userId, slot, here) };
}

/**
 * Add a file to the owner: `open` opens the phone's picker (camera, library
 * or files; `input`, the hidden field to render beside the button) and the
 * chosen file goes up under its own name; with no connection it waits on the
 * device to upload, as the profile's Add does. `busy` while it's added.
 */
function useFilePicker(
  owner: FileOwner,
  { pdfOnly, ensureOwner }: { pdfOnly: boolean; ensureOwner?: () => Promise<boolean> },
) {
  const { id: groupId } = useGroup();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const addFile = useAddEntryFile(owner, { whenOffline: "wait", ensureOwner });

  const add = async (files: readonly File[]) => {
    setBusy(true);
    try {
      // A paper's go on as one batch, which signing out stops.
      if (pdfOnly && "entryId" in owner)
        await storePaperFiles(getSync(), { groupId, entryId: owner.entryId, files });
      else if (files[0]) await addFile(files[0]);
    } finally {
      setBusy(false);
    }
  };

  const input = (
    <input
      ref={ref}
      type="file"
      accept={pdfOnly ? PDF_ACCEPT : DOCUMENT_ACCEPT}
      multiple={pdfOnly}
      hidden
      data-file-input=""
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = "";
        if (files.length) void add(files);
      }}
    />
  );
  return { input, busy, open: () => ref.current?.click() };
}

/**
 * The Files band's Add: the notes editor's add-image icon (`ImagePlus`) with
 * "Add image" and the editor's button's `outlined` look, so the two read as one
 * control. `compact` is a bare (`ghost`) icon, like the Tags row's add beside it,
 * the words its name and tooltip. The picker behind it still
 * takes every kind `DOCUMENT_ACCEPT` does; `pdfOnly`, it is "Choose PDF" and takes no other. Its press is its own (`ownPress`): the second press of a
 * double click on Save that moves it under the pointer (the symptom gate opening) opens no picker.
 */
export function AddFileButton({
  compact = false,
  pdfOnly = false,
  disabled,
  onClick,
}: {
  compact?: boolean;
  pdfOnly?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const t = useText(sectionText);
  const label = t(pdfOnly ? "paperFiles.pdf" : "files.add");
  const shared = {
    variant: compact ? "ghost" : "outlined",
    size: "sm",
    icon: pdfOnly ? FileUp : ImagePlus,
    disabled,
    ...ownPress(onClick),
  } as const;
  return compact ? (
    <Button {...shared} label={label} data-add-document="" />
  ) : (
    <Button {...shared} data-add-document="">
      {label}
    </Button>
  );
}
