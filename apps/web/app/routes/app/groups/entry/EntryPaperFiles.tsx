import type { PickedPaper } from "~/components/paperwork/PaperFiles";
import type EntryPaperCheck from "./EntryPaperCheck";

import { entrySections } from "@caretook/data/i18n";
import { useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { PaperFiles } from "~/components/paperwork/PaperFiles";
import { TITLE_SUB } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { wipesBegun } from "~/lib/documents/deviceFiles";
import { useText } from "~/lib/i18n/useText";
import { storePaperFiles } from "~/lib/paperwork/storePaperFiles";
import { getSync } from "~/lib/sync";

/** The reading of a paper and its check, loaded once files are chosen. */
type Check = typeof EntryPaperCheck;

/**
 * A new paper's Files, while it is a draft: the paper's own way to choose
 * them (`PaperFiles`). For who may add medications, what is chosen is read
 * first, and where medicines were read the paper's check opens over the page
 * (`EntryPaperCheck`): its Save makes the entry, and the page goes to it. Else,
 * or with that check left, choosing a file is a real change, so the draft is
 * saved by it (a paper may be its file alone), and what was chosen is then
 * stored on the entry, each leaving the chosen list as it is stored; once the
 * entry is stored the page shows its Files band in this one's place, where
 * they are listed and managed. A save that is refused keeps the chosen files
 * here (the page says why), for the next pick to try again.
 */
export function EntryPaperFiles({
  entryId,
  day,
  ensureStored,
}: {
  entryId: string;
  /** The day the draft stands on. */
  day: string;
  /** Saves the draft; resolves true once it's stored. */
  ensureStored: () => Promise<boolean>;
}) {
  const t = useText(entrySections);
  const { id: groupId, canWrite } = useGroup();
  const reads = useFlag("paperwork") && canWrite;
  const navigate = useNavigate();
  const here = useLocation();
  const [picked, setPicked] = useState<readonly PickedPaper[]>([]);
  /** What is chosen, as of now: the storing reads it, never a render's copy (it outlives this band). */
  const chosen = useRef<readonly PickedPaper[]>([]);
  const storing = useRef(false);
  /** The check of what is chosen, while it is read and checked. */
  const [Check, setCheck] = useState<{ it: Check } | null>(null);
  const checking = useRef(false);

  const change = (next: (now: readonly PickedPaper[]) => PickedPaper[]) => {
    chosen.current = next(chosen.current);
    setPicked(chosen.current);
  };
  const store = async () => {
    if (storing.current) return;
    storing.current = true;
    // Signing out while these are stored stops the rest of them too.
    const since = wipesBegun();
    try {
      if (!(await ensureStored())) return;
      // Until none is left: a Remove's Undo may put one back while these are stored.
      for (let next = chosen.current[0]; next; next = chosen.current[0]) {
        const { id, file } = next;
        change((now) => now.filter((p) => p.id !== id));
        await storePaperFiles(getSync(), { groupId, entryId, files: [file], since });
      }
    } finally {
      storing.current = false;
    }
  };

  const chose = async () => {
    // One pick is read at a time: what is chosen while it is read is stored with it, or asked for in its check.
    if (!reads || !chosen.current.length || checking.current) return void store();
    checking.current = true;
    try {
      const { default: it } = await import("./EntryPaperCheck");
      setCheck({ it });
    } catch (error) {
      // Not on this device yet (no connection): the paper is kept unread.
      console.error("Couldn't load the paper's check", error);
      plain();
    }
  };
  /** The paper as it is: its files on the draft, nothing read of them. */
  const plain = () => {
    setCheck(null);
    void store().finally(() => (checking.current = false));
  };

  return (
    <section aria-label={t("files.title")} className="space-y-1.5 pb-1.5" data-region="files">
      <h2 className={`${TITLE_SUB} text-muted flex min-h-9 items-center pl-5.5`}>{t("files.title")}</h2>
      <PaperFiles
        files={picked}
        disabled={!!Check}
        onChange={(next) => {
          change(next);
          void chose();
        }}
      />
      {Check && (
        <Check.it
          files={picked}
          day={day}
          onFiles={(files) => change(() => [...files])}
          onPlain={plain}
          onSaved={(saved) =>
            void navigate(appUrls.entry(groupId, saved), { replace: true, state: here.state as unknown })
          }
        />
      )}
    </section>
  );
}
