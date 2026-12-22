import type { FileOwner } from "@caretook/data/domain";
import type { DocumentRow, RemovedDocument } from "~/lib/documents/documents.sync";

import { profilePages } from "@caretook/data/i18n";
import { isManagerRole } from "@caretook/data/permissions";
import { RotateCcw } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";
import { useGroupPeople } from "~/components/members/people/useEntryPeople";
import { Button, Chevron, Collapse, GHOST_BG, List, Message, toast } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { removedDocumentsQuery, toRemovedDocuments, waitForDocument } from "~/lib/documents/documents.sync";
import { restoreDocument } from "~/lib/documents/removeDocument";
import { errorText } from "~/lib/i18n/errorText";
import { useFormat } from "~/lib/i18n/useFormat";
import { useText } from "~/lib/i18n/useText";
import { useNow } from "~/lib/live-notes/editors.sync";
import { getSync } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { useOnline } from "~/lib/sync/useOnline";
import { DocumentThumb } from "./DocumentThumb";

const NO_ROWS: DocumentRow[] = [];
/** How often a file past its 30 days is looked for. */
const TICK_MS = 60 * 60_000;

/**
 * The files an owner or admin may bring back where they were: removed in the
 * last 30 days from an entry or a record, or (`owner` null) from the profile, and theirs
 * to see. None for anyone else.
 */
export function useRemovedFiles(groupId: string, owner: FileOwner | null): RemovedDocument[] {
  const { role } = useGroup();
  // No group has an empty id: nothing to read for anyone else.
  const query = removedDocumentsQuery(isManagerRole(role) ? groupId : "", owner);
  const { rows } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const now = useNow(TICK_MS);
  return useMemo(() => toRemovedDocuments(rows, role, now), [rows, role, now]);
}

/**
 * "Removed files", a closed list under a file list (the profile's Documents,
 * an entry's Files): each file's name, who removed it and when, and Restore,
 * which needs a connection. Nothing when `files` (`useRemovedFiles`) is empty.
 * A restored file goes from here once its row is back on the device.
 */
export function RemovedFiles({ files }: { files: readonly RemovedDocument[] }) {
  const t = useText(profilePages);
  const { day } = useFormat();
  const { userId } = useGroup();
  const { nameOfMember } = useGroupPeople();
  const online = useOnline();
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!files.length) return null;

  const restore = async (file: RemovedDocument) => {
    if (restoring) return;
    setRestoring(file.id);
    setError(null);
    try {
      await restoreDocument(file, userId);
      await waitForDocument(getSync(), file.id);
      // Its button goes with the row.
      toggle.current?.focus({ preventScroll: true });
      toast({ message: t("documents.removed.restored", { name: file.name }) });
    } catch (e) {
      console.error(`Couldn't restore document ${file.id}`, e);
      setError(errorText(e));
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div data-removed-files="">
      <button
        ref={toggle}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className={`rounded-field text-muted flex min-h-9 items-center gap-1.5 pr-2 text-left text-sm ${GHOST_BG}`}
        onClick={() => setOpen(!open)}
        data-removed-toggle=""
      >
        <Chevron open={open} />
        {t("documents.removed.title")}
        <span className="tabular-nums">{files.length}</span>
      </button>
      <Collapse open={open} id={id}>
        <div className="space-y-1.5 pb-1.5">
          <p className="text-muted text-sm">
            {t("documents.removed.help")}
            {!online && ` ${t("documents.removed.offline")}`}
          </p>
          <List label={t("documents.removed.title")}>
            {files.map((file) => (
              <li key={file.id} className="flex items-center gap-3 px-3 py-2" data-removed-file={file.id}>
                <DocumentThumb mime={file.mime} preview={null} alt="" />
                <span className="min-w-0 flex-1">
                  <span className="font-medium wrap-break-word">{file.name}</span>
                  <span className="text-muted block text-sm">
                    {t("documents.removed.by", {
                      name: nameOfMember(file.removedBy),
                      day: day(file.removedAt),
                    })}
                  </span>
                </span>
                <Button
                  size="sm"
                  icon={RotateCcw}
                  disabled={!online || restoring !== null}
                  busy={restoring === file.id}
                  busyLabel={t("documents.removed.restoring")}
                  aria-label={t("documents.removed.restoreLabel", { name: file.name })}
                  onClick={() => void restore(file)}
                  data-restore-file=""
                >
                  {t("documents.removed.restore")}
                </Button>
              </li>
            ))}
          </List>
          {error && <Message tone="error">{error}</Message>}
        </div>
      </Collapse>
    </div>
  );
}
