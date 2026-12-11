import type { DocumentRow } from "~/lib/documents/documents.sync";

import { entrySections as sectionText } from "@caretook/data/i18n";
import { ImagePlus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { DocumentList } from "~/components/documents/DocumentsSection";
import { FileStack } from "~/components/documents/FileStack";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { entryFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { ENTRY_FILE_STATE } from "~/lib/documents/entryFileLink";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { EntrySection } from "./EntrySection";
import { useAddEntryFile } from "./useAddEntryFile";

/**
 * A stored note's or event's Files, a band that starts closed with ready files (its summary a `FileStack`) and open with only waiting ones: its ready, not-removed files in the
 * Documents list's display, each opening its sheet, then this user's files
 * waiting to upload to it. Everyone who sees the entry sees them; whoever may
 * change its text (`canAdd`: not on a rescheduled event, whose files stay as
 * they were) gets Add (offline too: the file waits) and rename (online only),
 * and the band shows for them even with no files, open once the files are
 * read and there are none, so Add is one tap.
 */
export function EntryFiles({ entryId, canAdd }: { entryId: string; canAdd: boolean }) {
  const t = useText(sectionText);
  const group = useGroup();
  const query = entryFilesQuery(entryId);
  const { rows, fresh } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const files = useMemo(() => toDocuments(rows), [rows]);
  const waiting = useWaiting(group.id, { entryId });
  const any = files.length > 0 || waiting.length > 0;
  if (!any && !canAdd) return null;
  return (
    <EntrySection
      region="files"
      title={t("files.title")}
      empty={!any}
      showEmpty={canAdd}
      openEmpty={canAdd && fresh}
      defaultOpen={files.length === 0 && waiting.length > 0}
      summary={files.length ? <FileStack files={files} /> : undefined}
    >
      {canAdd && <AddFile entryId={entryId} />}
      {any && (
        <DocumentList
          documents={files}
          waiting={waiting}
          to={(file) => appUrls.entryFile(group.id, entryId, file.id)}
          state={ENTRY_FILE_STATE}
          canRename={canAdd}
        />
      )}
    </EntrySection>
  );
}

const NO_ROWS: DocumentRow[] = [];
const WAIT_OFFLINE = { whenOffline: "wait" } as const;

/**
 * Add a file to the entry: Add opens the phone's picker (camera, library or
 * files) and the chosen file goes up under its own name; with no connection
 * it waits on the device to upload, as the profile's Add does.
 */
function AddFile({ entryId }: { entryId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const addFile = useAddEntryFile(entryId, WAIT_OFFLINE);

  const add = async (file: File) => {
    setBusy(true);
    try {
      await addFile(file);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-2" data-add-file="">
      <input
        ref={input}
        type="file"
        accept={DOCUMENT_ACCEPT}
        hidden
        data-file-input=""
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void add(file);
        }}
      />
      <AddFileButton disabled={busy} onClick={() => input.current?.click()} />
    </div>
  );
}

/**
 * The Files band's Add: the notes editor's add-image icon (`ImagePlus`) with
 * "Add Image", so the editor's icon-only button reads the same. `compact` is
 * the icon alone, the words its name and tooltip. The picker behind it still
 * takes every kind `DOCUMENT_ACCEPT` does.
 */
export function AddFileButton({
  compact = false,
  disabled,
  onClick,
}: {
  compact?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const t = useText(sectionText);
  const label = t("files.add");
  const shared = { variant: "ghost", size: "sm", icon: ImagePlus, disabled, onClick } as const;
  return compact ? (
    <Button {...shared} label={label} data-add-document="" />
  ) : (
    <Button {...shared} data-add-document="">
      {label}
    </Button>
  );
}
