import type { ComponentProps } from "react";
import type { PickedPaper } from "~/components/paperwork/PaperFiles";
import type { PassRow } from "~/lib/medications/passRows.sync";
import type { PaperChecked } from "~/lib/paperwork/paperCheck";

import { scan } from "@caretook/data/i18n";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { useMedicationReaders } from "~/components/medications/useMedicationReaders";
import { PaperReview } from "~/components/paperwork/PaperReview";
import { ReaderNotice, readerNoticeDue, ScanDialog, useCanScan } from "~/components/scan";
import { useGroup } from "~/lib/app-shell/group";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { passesQuery, toPasses } from "~/lib/medications/passRows.sync";
import { paperChecked } from "~/lib/paperwork/paperCheck";
import { readPaper } from "~/lib/paperwork/readPaper";
import { getSync, useLiveQuery } from "~/lib/sync";

/** Until the device has answered. */
const NOT_YET: PassRow[] = [];
/** The contacts tell a bottle's names apart, and no bottle is read here. */
const NO_CONTACTS: readonly never[] = [];

/**
 * The files chosen for a new paper, read on the device, and the paper's check over the page (`PaperReview`),
 * also where nothing could be read of them, which it says: its Save makes the entry itself, or writes on the one a
 * title typed first stored. With the check left, the files are the page's to keep as they are (`onPlain`). Loaded
 * only once files are chosen.
 */
export default function EntryPaperCheck({
  files,
  searchFull,
  day,
  onto,
  onFiles,
  onPlain,
  onSaving,
  onSaved,
}: {
  files: readonly PickedPaper[];
  /** The server took no more words for search, as a stored file was read again. */
  searchFull?: boolean;
  /** The draft's day, for a paper that says none. */
  day: string;
  /** The paper's own page: what stands there already, its files read before or again. */
  onto: ComponentProps<typeof PaperReview>["onto"];
  /** A file was added or taken out in the check. */
  onFiles: (files: readonly PickedPaper[]) => void;
  /** The check was left, or couldn't be made: the paper is kept with these files and no more. */
  onPlain: () => void;
  /** Its Save was pressed (true), or it was refused or failed (false). */
  onSaving: (now: boolean) => void;
  onSaved: (entryId: string) => void;
}) {
  const t = useText(scan);
  const { id: groupId } = useGroup();
  const query = passesQuery(groupId, { includeDeleted: true });
  const passRows = useLiveQuery<PassRow>(query.sql, query.params, NOT_YET);
  const passes = useMemo(() => toPasses(passRows), [passRows]);
  const readers = useMedicationReaders(passes, NO_CONTACTS);
  const loading = useDrugNamesLoading();
  const canScan = useCanScan();
  const noticeId = useId();
  // Android's notice comes before Google's reader does.
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const asks = noticeDue && canScan === true;
  const [checked, setChecked] = useState<PaperChecked | null>(null);

  const started = useRef(false);
  const read = useEffectEvent(async () => {
    try {
      const still = await readPaper(
        files.map(({ file }) => file),
        canScan === true,
      );
      const now = await paperChecked(getSync(), groupId, files, still, readers);
      return setChecked(now);
    } catch (error) {
      // The paper is never lost to a reader's fault.
      console.error("Couldn't read a paper's files", error);
    }
    onPlain();
  });
  const ready = passRows !== NOT_YET && !loading && canScan !== null && !asks;
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void read();
  }, [ready]);

  if (asks)
    return (
      <ScanDialog titleId={noticeId} onCancel={onPlain}>
        <ReaderNotice titleId={noticeId} onStart={() => setNoticeDue(false)} onCancel={onPlain} />
      </ScanDialog>
    );
  if (!checked)
    return (
      <p role="status" className="text-muted text-sm" data-paper-reading="">
        {t("paper.reading")}
      </p>
    );
  return (
    <PaperReview
      checked={checked}
      searchFull={searchFull}
      readers={readers}
      passes={passes}
      day={day}
      onto={onto}
      onFiles={onFiles}
      onSaving={onSaving}
      // Read on its own page, the paper is always kept.
      onSaved={(id) => id && onSaved(id)}
      onCancel={onPlain}
    />
  );
}
