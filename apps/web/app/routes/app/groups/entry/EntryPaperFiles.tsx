import type { PickedPaper } from "~/components/paperwork/PaperFiles";
import type { SyncDb } from "~/lib/sync";

import { entrySections } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { PaperFiles } from "~/components/paperwork/PaperFiles";
import { TITLE_SUB } from "~/components/ui";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { getSync } from "~/lib/sync";
import { addFileToEntry } from "./useAddEntryFile";

/**
 * Stores a paper's chosen files on its written entry, one after another, in
 * the order chosen: each is kept on the device first (so a closed tab loses
 * none, and with no connection it waits to upload), then goes up by itself.
 * A refused one says so in a toast and the rest go on; the entry stays.
 * Resolves to the ids of the files stored.
 */
export async function storePaperFiles(
  db: SyncDb,
  { groupId, entryId, files }: { groupId: string; entryId: string; files: readonly File[] },
): Promise<string[]> {
  const stored: string[] = [];
  for (const file of files) {
    const id = await addFileToEntry(db, {
      groupId,
      owner: { entryId },
      file,
      whenOffline: "wait",
      hold: true,
    });
    if (id) stored.push(id);
  }
  return stored;
}

/**
 * A new paper's Files, while it is a draft: the paper's own way to choose
 * them (`PaperFiles`). Choosing a file is a real change, so the draft is
 * saved by it (a paper may be its file alone), and what was chosen is then
 * stored on the entry, each leaving the chosen list as it is stored; once the
 * entry is stored the page shows its Files band in this one's place, where
 * they are listed and managed. A save that is refused keeps the chosen files
 * here (the page says why), for the next pick to try again.
 */
export function EntryPaperFiles({
  entryId,
  ensureStored,
}: {
  entryId: string;
  /** Saves the draft; resolves true once it's stored. */
  ensureStored: () => Promise<boolean>;
}) {
  const t = useText(entrySections);
  const { id: groupId } = useGroup();
  const [picked, setPicked] = useState<readonly PickedPaper[]>([]);
  /** What is chosen, as of now: the storing reads it, never a render's copy (it outlives this band). */
  const chosen = useRef<readonly PickedPaper[]>([]);
  const storing = useRef(false);

  const change = (next: (now: readonly PickedPaper[]) => PickedPaper[]) => {
    chosen.current = next(chosen.current);
    setPicked(chosen.current);
  };
  const store = async () => {
    if (storing.current) return;
    storing.current = true;
    try {
      if (!(await ensureStored())) return;
      // Until none is left: a Remove's Undo may put one back while these are stored.
      for (let next = chosen.current[0]; next; next = chosen.current[0]) {
        const { id, file } = next;
        change((now) => now.filter((p) => p.id !== id));
        await storePaperFiles(getSync(), { groupId, entryId, files: [file] });
      }
    } finally {
      storing.current = false;
    }
  };

  return (
    <section aria-label={t("files.title")} className="space-y-1.5 pb-1.5" data-region="files">
      <h2 className={`${TITLE_SUB} text-muted flex min-h-9 items-center pl-5.5`}>{t("files.title")}</h2>
      <PaperFiles
        files={picked}
        onChange={(next) => {
          change(next);
          void store();
        }}
      />
    </section>
  );
}
