import type { PickedPaper } from "~/components/paperwork/PaperFiles";
import type { ReactNode } from "react";
import type { DocumentRow } from "~/lib/documents/documents.sync";
import type EntryPaperCheck from "./EntryPaperCheck";

import { entrySections } from "@caretook/data/i18n";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useRemovedFiles } from "~/components/documents/RemovedFiles";
import { PaperFiles } from "~/components/paperwork/PaperFiles";
import { TITLE_SUB, toast } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { wipesBegun } from "~/lib/documents/deviceFiles";
import { ownerFilesQuery } from "~/lib/documents/documents.sync";
import { useWaiting } from "~/lib/documents/uploadOutbox";
import { useText } from "~/lib/i18n/useText";
import { storePaperFiles } from "~/lib/paperwork/storePaperFiles";
import { getSync } from "~/lib/sync";
import { useLiveRows } from "~/lib/sync/useLiveRows";
import { entryDeleted } from "~/lib/timeline/entryPage.sync";

/** The reading of a paper and its check, loaded once files are chosen. */
type Check = typeof EntryPaperCheck;
const NO_ROWS: DocumentRow[] = [];

/**
 * A new paper's Files, while it is a draft: the paper's own way to choose
 * them (`PaperFiles`). For who may add medications, what is chosen is read
 * first, and where medicines were read the paper's check opens over the page
 * (`EntryPaperCheck`): its Save makes the entry, and the page goes to it. Else,
 * or with that check left, choosing a file is a real change, so the draft is
 * saved by it (a paper may be its file alone), and what was chosen is then
 * stored on the entry, each leaving the chosen list as it is stored. A paper
 * stored by its title or summary first keeps this way until it has a file, and
 * the check's Save writes on it. With a file, the page's Files band stands in
 * this one's place (`stored`), where they are listed and managed. A save that is refused keeps the chosen files
 * here (the page says why), for the next pick to try again.
 */
export function EntryPaperFiles({
  entryId,
  day,
  at,
  title,
  summary,
  deleted,
  stored,
  ensureStored,
}: {
  entryId: string;
  /** The day the draft stands on. */
  day: string;
  /** When it is, where a person set its day: that day stands over what the paper prints. */
  at?: { occurredAt: string; allDay: boolean; timeZone: string };
  /** The paper's title and summary, as typed on its page: the check opens with them. */
  title: string;
  summary: string;
  /** The paper was stored and is gone: only a check already begun stays, whose Save makes a new paper. */
  deleted: boolean;
  /** The Files band of the paper once it is stored (`EntryFiles`); null on a draft. */
  stored: ReactNode;
  /** Saves the draft; resolves true once it's stored, false where it can't be, or is deleted. */
  ensureStored: () => Promise<boolean>;
}) {
  const t = useText(entrySections);
  const { id: groupId, canWrite } = useGroup();
  const reads = useFlag("paperwork") && canWrite;
  const query = ownerFilesQuery({ entryId });
  const { rows, fresh } = useLiveRows<DocumentRow>(query.sql, query.params, NO_ROWS);
  const waiting = useWaiting(groupId, { entryId });
  const removed = useRemovedFiles(groupId, { entryId });
  // A paper given its title or summary first has no file yet: the first ones are read as a new paper's are.
  const awaits = reads && fresh && !rows.length && !waiting.length && !removed.length;
  const navigate = useNavigate();
  const here = useLocation();
  const [picked, setPicked] = useState<readonly PickedPaper[]>([]);
  /** What is chosen, as of now: the storing reads it, never a render's copy (it outlives this band). */
  const chosen = useRef<readonly PickedPaper[]>([]);
  const storing = useRef(false);
  /** The check of what is chosen, while it is read and checked. */
  const [Check, setCheck] = useState<{ it: Check } | null>(null);
  const checking = useRef(false);
  /** The check's own Save is storing them. */
  const saving = useRef(false);
  /** Taken as they are chosen: signing out from then on stops all of them. */
  const since = useRef(0);

  const change = (next: (now: readonly PickedPaper[]) => PickedPaper[]) => {
    chosen.current = next(chosen.current);
    setPicked(chosen.current);
  };
  const store = async () => {
    if (storing.current || !chosen.current.length) return;
    storing.current = true;
    try {
      // Until none is left: a Remove's Undo may put one back while these are stored.
      for (let next = chosen.current[0]; next; next = chosen.current[0]) {
        // Asked for each: the paper may be deleted on another phone at any moment.
        if (!(await ensureStored())) {
          if (await entryDeleted(getSync(), entryId)) {
            // On it, they would stay on this device with no page to show them.
            toast({ message: t("files.paperDeleted", { count: chosen.current.length }) });
            change(() => []);
          }
          return;
        }
        const { id, file } = next;
        change((now) => now.filter((p) => p.id !== id));
        await storePaperFiles(getSync(), { groupId, entryId, files: [file], since: since.current });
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

  // The page left while its files are read or checked: they are kept as they are, as the check's Cancel keeps them.
  // A Save under way keeps them itself; one refused once the page is gone has nobody to press it again.
  const gone = useRef(false);
  const keepLeft = () => {
    if (gone.current && checking.current && !saving.current)
      store().catch((error: unknown) => console.error("Couldn't keep a paper's files", error));
  };
  const left = useEffectEvent(() => keepLeft());
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      left();
    };
  }, []);

  if (deleted && !Check) return null;
  if (stored && !awaits && !Check) return stored;
  return (
    <section aria-label={t("files.title")} className="space-y-1.5 pb-1.5" data-region="files">
      {!deleted && (
        <h2 className={`${TITLE_SUB} text-muted flex min-h-9 items-center pl-5.5`}>{t("files.title")}</h2>
      )}
      <PaperFiles
        files={picked}
        disabled={!!Check}
        onChange={(next) => {
          change(next);
          if (!checking.current && !storing.current) since.current = wipesBegun();
          void chose();
        }}
      />
      {Check && (
        <Check.it
          files={picked}
          day={day}
          onto={{ id: entryId, title, summary, at }}
          onFiles={(files) => change(() => [...files])}
          onPlain={plain}
          onSaving={(now) => {
            saving.current = now;
            keepLeft();
          }}
          onSaved={(saved) => {
            // Saved onto this very paper, the page stays: the check closes, and what was chosen is on the paper.
            change(() => []);
            setCheck(null);
            checking.current = false;
            saving.current = false;
            if (gone.current) return;
            void navigate(appUrls.entry(groupId, saved), { replace: true, state: here.state as unknown });
          }}
        />
      )}
    </section>
  );
}
