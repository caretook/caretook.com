import type { DocumentRow } from "~/lib/documents/documents.sync";

import { entrySections as sectionText, profile as profileText, profilePages } from "@caretook/data/i18n";
import { useMemo, useRef, useState } from "react";
import { DocumentList } from "~/components/documents/DocumentsSection";
import { FileStack } from "~/components/documents/FileStack";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { entryFilesQuery, toDocuments } from "~/lib/documents/documents.sync";
import { ENTRY_FILE_STATE } from "~/lib/documents/entryFileLink";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { useOnline } from "~/lib/sync/useOnline";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { EntrySection } from "./EntrySection";
import { useAddEntryFile } from "./useAddEntryFile";

/**
 * A stored note's or event's Files, a band that starts closed with files (its summary a `FileStack`): its ready, not-removed files in the
 * Documents list's display, each opening its sheet. Everyone who sees the
 * entry sees them; whoever may change its text (`canAdd`: not on a rescheduled
 * event, whose files stay as they were) gets Add and rename, online only, and
 * the band shows for them even with no files, open once the files are read
 * and there are none, so Add is one tap.
 */
export function EntryFiles({ entryId, canAdd }: { entryId: string; canAdd: boolean }) {
  const t = useText(sectionText);
  const group = useGroup();
  const query = entryFilesQuery(entryId);
  const { rows, fresh } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const files = useMemo(() => toDocuments(rows), [rows]);
  if (!files.length && !canAdd) return null;
  return (
    <EntrySection
      region="files"
      title={t("files.title")}
      empty={!files.length}
      showEmpty={canAdd}
      openEmpty={canAdd && fresh}
      summary={files.length ? <FileStack files={files} /> : undefined}
    >
      {canAdd && <AddFile entryId={entryId} />}
      {!!files.length && (
        <DocumentList
          documents={files}
          to={(file) => appUrls.entryFile(group.id, entryId, file.id)}
          state={ENTRY_FILE_STATE}
          canRename={canAdd}
        />
      )}
    </EntrySection>
  );
}

const NO_ROWS: DocumentRow[] = [];

/**
 * Add a file to the entry: Add opens the phone's picker (camera, library or
 * files) and the chosen file goes up under its own name. Offline it is
 * disabled and says it needs a connection, as the profile's Add does.
 */
function AddFile({ entryId }: { entryId: string }) {
  const shared = useText(profileText);
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const addFile = useAddEntryFile(entryId);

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
      <Button
        variant="ghost"
        size="sm"
        disabled={!online || busy}
        aria-describedby={online ? undefined : "entry-files-add-offline"}
        onClick={() => input.current?.click()}
        data-add-document=""
      >
        <RichText of={profilePages} k="documents.add" parts={{ hidden: <span className="sr-only" /> }} />
      </Button>
      {!online && (
        <p id="entry-files-add-offline" className="text-muted text-xs" data-needs-connection="">
          {shared("needsConnection")}
        </p>
      )}
    </div>
  );
}
