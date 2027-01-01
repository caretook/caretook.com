import type { ReactNode, Ref } from "react";
import type { ScanRow } from "@caretook/data/domain";
import type { ReadingOn } from "~/components/paperwork/PaperPages";
import type { PageKind } from "~/lib/paperwork/pagesSorted";
import type { PaperSources } from "~/lib/paperwork/paperSorted";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { PagesRead, ScanFrom } from "~/lib/scan/scanFound";
import type { ReviewStand } from "./ScanReview";

import { scan } from "@caretook/data/i18n";
import { Fragment, useEffect, useRef, useState } from "react";
import { PaperPages } from "~/components/paperwork/PaperPages";
import { useText } from "~/lib/i18n/useText";
import { pagesHeld, pagesLeft, readFurther, readPaper } from "~/lib/paperwork/readPaper";
import { sortPages } from "~/lib/paperwork/sortPaper";
import { fieldsLeft } from "~/lib/scan/fieldsLeft";
import { furtherRows, standingOver } from "~/lib/scan/furtherRows";
import { pagesOf } from "~/lib/scan/readStill";
import { useCanScan } from "./ScanButton";

/** More of the file was read: for a caller that holds the rows, to open with again. */
export type OnGrown = (found: readonly ScanRow[], pages: PagesRead | undefined) => void;

/** What a check read on is drawn from: its rows now, and what its `ScanReview` takes as it stands. */
export type Read<Key extends string> = {
  found: readonly ScanRow<Key>[];
  /** The day picked for the page, to open with again. */
  keptDay?: string;
  /** Pages are on their way, which may add rows nobody has seen yet: why Save waits, in words. */
  waits: string | null;
  walk: {
    pages?: PagesRead;
    first?: ReactNode;
    kept?: readonly ReviewRow<Key>[];
    keep?: (rows: readonly ReviewRow<Key>[], day?: string) => void;
    grown?: { worked: boolean; before: number };
    standNow: Ref<() => ReviewStand<Key>>;
  };
};

/**
 * The check of a long file's rows, with a paper's own line and button over them (`PaperPages`): "Read the other 14
 * pages" reads on in the file while the person goes on with the check. Then every row stands where it stood, with its
 * tick and what was typed, and the new ones come last (`furtherRows`); the review opens anew over them. Stop keeps
 * what was read. Only the check in hand gets these rows: the words stored with a kept file stay the first pages'.
 * With nothing to read on in (a photo, pasted words, a file read whole) the check is as it always was.
 */
export function ReadOn<Key extends string>({
  kind,
  name,
  apart,
  sources,
  fit,
  found: opened,
  pages,
  files,
  kept,
  keptDay,
  keep,
  onGrown,
  children,
}: {
  kind: PageKind;
  /** The field a row is told by, and the one its tick doesn't stand for (`ReviewRules`). */
  name: Key;
  apart?: Key;
  /** What the medicines' reader is built from, for a medication list. */
  sources?: PaperSources;
  /** The rows fitted to their fields, as `found` are. */
  fit: (found: readonly ScanRow[]) => readonly ScanRow<Key>[];
  found: readonly ScanRow<Key>[];
  kept?: readonly ReviewRow<Key>[];
  keptDay?: string;
  keep?: (rows: readonly ReviewRow<Key>[], day?: string) => void;
  onGrown?: OnGrown;
  children: (read: Read<Key>) => ReactNode;
} & Pick<ScanFrom, "pages" | "files">) {
  const t = useText(scan);
  const canScan = useCanScan() === true;
  /** The page as last read: `version` grows with each reading that changed a row, and the review opens anew. */
  const [now, setNow] = useState(() => ({
    version: 0,
    found: opened,
    kept,
    day: keptDay,
    worked: !!kept,
    before: 0,
    text: pages && { pages: pages.pages, pagesRead: pages.read, unread: pages.unread },
    added: undefined as number | undefined,
  }));
  /** What is still to read: pages nobody read yet, and those another check of this file did. */
  const restOf = (read: number) => {
    const { left, beyond } = pagesLeft(files ?? []);
    return { left: left + Math.max(0, pagesHeld(files ?? []) - read), beyond };
  };
  const [rest, setRest] = useState(() => restOf(pages?.read ?? 0));
  const [reading, setReading] = useState<ReadingOn | null>(null);
  const [failed, setFailed] = useState(false);
  const stand = useRef<() => ReviewStand<Key>>(null);
  const enough = useRef<AbortController>(null);
  /** Ends as the check is left: nothing waits for a field any longer, and what is still read is given back. */
  const left = useRef(new AbortController());
  useEffect(() => {
    left.current = new AbortController();
    return () => {
      left.current.abort();
      enough.current?.abort();
    };
  }, []);
  /** The review opens anew over the last one, which nobody left, so it keeps nothing. */
  const reopens = useRef(false);
  useEffect(() => {
    reopens.current = false;
  }, [now.version]);

  const readOn = async () => {
    if (!files || !now.text) return;
    const [stop, gone] = [new AbortController(), left.current.signal];
    enough.current = stop;
    const from = now.text.pagesRead;
    const to = from + rest.left;
    setFailed(false);
    setReading({ from, to, page: from + 1 });
    let takeBack: (() => void) | undefined;
    try {
      takeBack = await readFurther(files, canScan, {
        onPage: (page) => !stop.signal.aborted && setReading({ from, to, page }),
        enough: stop.signal,
      });
      if (gone.aborted) return takeBack();
      setReading({ from, to, page: null });
      const { still } = await readPaper(files, canScan);
      if (!still) throw new Error("A file read before gave no words");
      const rows = fit(await sortPages(still, kind, sources));
      await fieldsLeft(gone);
      if (gone.aborted) return takeBack();
      const stood = stand.current?.();
      const next = furtherRows(now.found, rows, name);
      const isMore = next.added > 0 || next.changed.size > 0;
      if (isMore && stood) reopens.current = true;
      setNow((was) => ({
        ...was,
        text: { pages: still.text.pages, pagesRead: still.text.pagesRead, unread: still.text.unread },
        added: (was.added ?? 0) + next.added,
        ...(isMore &&
          stood && {
            version: was.version + 1,
            before: was.found.length,
            found: next.found,
            kept: standingOver(stood.rows, stood.worked, was.found, next, apart),
            day: stood.day,
            worked: was.worked || stood.worked.size > 0,
          }),
      }));
      setRest(restOf(still.text.pagesRead));
      onGrown?.(next.found, pagesOf(still.text));
    } catch (error) {
      takeBack?.();
      if (gone.aborted) return;
      console.error("Couldn't read a file's other pages in its check", error);
      setFailed(true);
    } finally {
      if (!gone.aborted) setReading(null);
    }
  };

  const shows = !!now.text && (rest.left > 0 || now.added !== undefined);
  return (
    <Fragment key={now.version}>
      {children({
        found: now.found,
        keptDay: now.day,
        waits: reading && t("paper.pages.still"),
        walk: {
          // Said once: by the line with the button, where there is one.
          pages: shows ? undefined : pages,
          first: shows && now.text && (
            <div className="pb-2">
              <PaperPages
                text={now.text}
                {...rest}
                found={now.added}
                reading={reading}
                failed={failed}
                onRead={() => void readOn()}
                onStop={() => {
                  enough.current?.abort();
                  setReading((was) => was && { ...was, page: null });
                }}
              />
            </div>
          ),
          kept: now.kept,
          keep: keep && ((rows, day) => void (reopens.current || keep(rows, day))),
          grown: now.version ? { worked: now.worked, before: now.before } : undefined,
          standNow: stand,
        },
      })}
    </Fragment>
  );
}
