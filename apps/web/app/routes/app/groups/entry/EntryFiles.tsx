import { entrySections as sectionText } from "@caretook/data/i18n";
import { DocumentList } from "~/components/documents/DocumentsSection";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useGroup } from "~/lib/app-shell/group";
import { useEntryFiles } from "~/lib/documents/documents.sync";
import { useText } from "~/lib/i18n/useText";
import { EntrySection } from "./EntrySection";

/** The router state a file's link carries, so closing its sheet goes back to the entry. */
export const ENTRY_FILE_STATE = { fromEntry: true } as const;

/** Whether a file's sheet was opened from its entry's page (so closing goes back). */
export const openedFromEntry = (state: unknown) =>
  typeof state === "object" && state !== null && "fromEntry" in state && state.fromEntry === true;

/**
 * A stored note's or event's Files: its ready, not-removed files in the
 * Documents list's display, each opening its sheet. Everyone who sees the
 * entry sees them; a band with no files is left out.
 */
export function EntryFiles({ entryId }: { entryId: string }) {
  const t = useText(sectionText);
  const group = useGroup();
  const files = useEntryFiles(entryId);
  if (!files.length) return null;
  return (
    <EntrySection
      region="files"
      title={t("files.title")}
      empty={false}
      defaultOpen
      summary={<span className="text-muted">{files.length}</span>}
    >
      <DocumentList
        documents={files}
        to={(file) => appUrls.entryFile(group.id, entryId, file.id)}
        state={ENTRY_FILE_STATE}
      />
    </EntrySection>
  );
}
