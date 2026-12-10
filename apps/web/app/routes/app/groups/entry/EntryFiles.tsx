import { entrySections as sectionText, profile as profileText, profilePages } from "@caretook/data/i18n";
import { DOCUMENT_NAME_MAX } from "@caretook/data/schema";
import { useRef, useState } from "react";
import { DocumentList } from "~/components/documents/DocumentsSection";
import { Button, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { addDocument } from "~/lib/documents/addDocument";
import { useEntryFiles } from "~/lib/documents/documents.sync";
import { errorText } from "~/lib/i18n/errorText";
import { RichText } from "~/lib/i18n/RichText";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { useOnline } from "~/lib/sync/useOnline";
import { DOCUMENT_ACCEPT } from "../profile/documents/DocumentForm";
import { EntrySection } from "./EntrySection";

/** The router state a file's link carries, so closing its sheet goes back to the entry. */
export const ENTRY_FILE_STATE = { fromEntry: true } as const;

/** Whether a file's sheet was opened from its entry's page (so closing goes back). */
export const openedFromEntry = (state: unknown) =>
  typeof state === "object" && state !== null && "fromEntry" in state && state.fromEntry === true;

/**
 * A stored note's or event's Files: its ready, not-removed files in the
 * Documents list's display, each opening its sheet. Everyone who sees the
 * entry sees them; whoever may change it (`canAdd`) gets Add, online only,
 * and the band shows for them even with no files.
 */
export function EntryFiles({ entryId, canAdd }: { entryId: string; canAdd: boolean }) {
  const t = useText(sectionText);
  const group = useGroup();
  const files = useEntryFiles(entryId);
  if (!files.length && !canAdd) return null;
  return (
    <EntrySection
      region="files"
      title={t("files.title")}
      empty={!files.length}
      showEmpty={canAdd}
      defaultOpen
      summary={files.length ? <span className="text-muted">{files.length}</span> : undefined}
    >
      {canAdd && <AddFile entryId={entryId} />}
      {!!files.length && (
        <DocumentList
          documents={files}
          to={(file) => appUrls.entryFile(group.id, entryId, file.id)}
          state={ENTRY_FILE_STATE}
        />
      )}
    </EntrySection>
  );
}

/**
 * Add a file to the entry: Add opens the phone's picker (camera, library or
 * files) and the chosen file goes up under its own name. Offline it is
 * disabled and says it needs a connection, as the profile's Add does.
 */
function AddFile({ entryId }: { entryId: string }) {
  const t = useText(profilePages);
  const shared = useText(profileText);
  const group = useGroup();
  const online = useOnline();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const add = async (file: File) => {
    setBusy(true);
    try {
      const db = getSync();
      const name = file.name.trim().slice(0, DOCUMENT_NAME_MAX).trim() || t("documents.kinds.other");
      const added = await addDocument(db, {
        groupId: group.id,
        target: { entryId },
        name,
        file,
        forUser: db.userId,
      });
      if (added.ok) {
        if (!added.arrived) toast({ message: t("documents.sheet.notYetHere") });
      } else if (added.refusal === "failed") {
        toast({ message: errorText(added.error) });
      } else {
        if (added.refusal === "uploadFailed")
          console.error(`Couldn't upload document ${added.id}: the store answered ${added.status}`);
        toast({ message: t(`documents.refused.${added.refusal}`) });
      }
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
