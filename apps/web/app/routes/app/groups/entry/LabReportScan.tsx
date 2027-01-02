import type { LabsInto, ListedLabs } from "~/components/entry/LabReportReview";
import type { LiveEntry } from "./useLiveEntry";

import { dayStart } from "@caretook/data/domain";
import { scan } from "@caretook/data/i18n";
import { isLabResultsDetails } from "@caretook/data/schema";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { SearchFullLine } from "~/components/documents/SearchFullLine";
import { LabReportReview } from "~/components/entry/LabReportReview";
import { useScanDoor } from "~/components/quick-entry/useScanDoor";
import { ScanDialog, ScanScreen } from "~/components/scan";
import { KeepDocument } from "~/components/scan/KeepDocument";
import { Button, toast } from "~/components/ui";
import { useFlag } from "~/lib/app-shell/flags";
import { recordAction } from "~/lib/app-shell/recentActions";
import { removeEntries } from "~/lib/assistant/quickEntry.sync";
import { textRead } from "~/lib/documents/fileText";
import { keepPdfs, pdfSaid } from "~/lib/documents/keepPdf";
import { useText } from "~/lib/i18n/useText";
import { onDemo } from "~/lib/marketing/noindex";
import { canCapture } from "~/lib/native/textCapture";
import { stillOnce } from "~/lib/paperwork/readPaper";
import { pagesOf, readingsOf } from "~/lib/scan/readStill";
import { scanFrom } from "~/lib/scan/scanFound";
import { isPdf } from "~/lib/scan/waitingScans";
import { getSync } from "~/lib/sync";
import { addLabReports, labsAddedText, labsHere } from "~/lib/timeline/labReports.sync";
import { labReader, labReportGrows, withoutScanned } from "~/lib/timeline/labScan";
import { existingEntry, updateEntry } from "~/lib/timeline/timeline.sync";
import { dayKeyIn } from "~/lib/timeline/timelineDays";

/** The entry's values, time and day as stored now; none for a draft not saved yet. */
const storedNow = async (id: string) => {
  const stored = await existingEntry(getSync(), id);
  return {
    occurredAt: stored?.occurredAt,
    allDay: !!stored?.allDay,
    results: isLabResultsDetails(stored?.details) ? stored.details.results : [],
  };
};

/**
 * The scan of a lab report into this entry's values: a PDF or pasted text on the website, a photo too in the
 * apps. What was found is checked row by row, each with its printed line; Save adds the ticked rows after the
 * values the entry has, and a new entry takes the report's day. A page with several dates is a report a date:
 * the entry in hand takes one, and each other date becomes a Lab results entry of its own. Save adds to the
 * values the entry has by then, and one Undo takes out those it added, where nobody changed them since, and
 * removes the entries made; the entry in hand stays. Nothing is saved before Save. The file picked for it (each PDF
 * of a report that grew) can go to this entry's Files with them, by Jot's own switch, and that Undo takes it back; a
 * picture just taken never does.
 * One page can follow another ("Done, scan another", `useScanDoor`): a page with no other day than the report's
 * grows the one report, which still goes into this entry; a report of another day is a second one, and then
 * they wait in Jot, which opens over the entry and makes each its own. Loaded only when it opens.
 */
export default function LabReportScan({
  live,
  groupId,
  given,
  onDone,
}: {
  live: Pick<LiveEntry, "entry" | "isNew" | "stored" | "commitResults" | "changeSchedule">;
  groupId: string;
  /** A file of this entry's to read, in place of the scan's screen: what it says is checked at once. */
  given?: { documentId: string; file: File; searchFull: boolean };
  /** Saved or called off: the scan is over. */
  onDone: () => void;
}) {
  const said = useText(scan);
  const { entry } = live;
  // As the scan opened: what it calls "already here" doesn't change under the person.
  const [into] = useState<LabsInto>(() => ({
    isNew: live.isNew,
    results: isLabResultsDetails(entry.details) ? entry.details.results : [],
    day: dayKeyIn(entry.occurredAt, entry.timeZone),
  }));
  const [listed, setListed] = useState<ListedLabs | null>(null);
  // The page is read, what the group has not yet: the review's rows are ticked once, as it opens, so it waits.
  const [waiting, setWaiting] = useState(false);
  // The files picked on the scan's screen, which may be kept on this entry, and whether they are: as in Jot, a photo
  // only where files are documents, and on at first there.
  const papers = useFlag("paperwork");
  const [picked, setPicked] = useState<readonly File[]>([]);
  const [chosen, setChosen] = useState<boolean>();
  const keep = chosen ?? papers;
  const waitId = useId();
  /** Called off while the file was read or weighed: what comes of it then does nothing. */
  const calledOff = useRef(false);
  const weigh = (read: Omit<ListedLabs, "onDays">) => {
    setWaiting(true);
    void labsHere(getSync(), groupId, entry.id).then(
      (onDays) => setListed({ ...read, onDays }),
      (error: unknown) => {
        // The review opens all the same, and says nothing was checked against what is here.
        console.error("Couldn't read the group's lab results for a scan", error);
        setListed({ ...read, onDays: new Set(), unchecked: true });
      },
    );
  };
  const readGiven = useEffectEvent(async (file: File) => {
    try {
      const still = await stillOnce(file, await canCapture());
      const [report] = "text" in still ? await readingsOf(still, [labReader]) : [];
      if (calledOff.current) return;
      if (report?.rows === "many" && report.found.length && "text" in still)
        return weigh({
          found: report.found,
          pages: pagesOf(still.text),
          pictures: still.picture && [still.picture],
          files: [file],
        });
    } catch (error) {
      console.error("Couldn't read a lab report's file again", error);
      if (calledOff.current) return;
    }
    toast({ message: said("labs.nothing") });
    onDone();
  });
  const started = useRef(false);
  useEffect(() => {
    if (!given || started.current) return;
    started.current = true;
    void readGiven(given.file);
  }, [given]);
  const door = useScanDoor<"labResults">({
    // More of the same report: no day on the page that the report so far doesn't have (a second page has none).
    grows: labReportGrows,
    onOne: (found, grown) => {
      const first = found.readings[0];
      if (first?.rows !== "many") return onDone();
      const own = found.file && (papers || isPdf(found)) ? [found.file] : [];
      if (!onDemo()) setPicked(grown?.pdfs ?? own);
      weigh({
        found: first.found,
        ...scanFrom(
          found,
          first,
          grown?.files?.map(({ file }) => file),
        ),
      });
    },
    onMany: onDone,
    onCancel: onDone,
  });

  if ((waiting || given) && !listed) {
    const callOff = () => {
      calledOff.current = true;
      onDone();
    };
    return (
      <ScanDialog titleId={waitId} modal data-lab-history-wait="" onCancel={callOff}>
        <div className="space-y-4 p-6">
          <p id={waitId} role="status">
            {said(waiting ? "labs.checking" : "labs.reading")}
          </p>
          <div className="flex justify-end">
            <Button onClick={callOff}>{said("cancel")}</Button>
          </div>
        </div>
      </ScanDialog>
    );
  }

  if (door.away) return null;
  if (!listed)
    return (
      <ScanScreen
        readers={[labReader]}
        pdfFirst
        words={{
          title: said("labs.title"),
          sheet: said("labs.sheet"),
          how: said("labs.how"),
          nothing: said("labs.nothing"),
        }}
        another={door.another}
        onDone={door.done}
        onCancel={onDone}
      />
    );

  return (
    <LabReportReview
      listed={listed}
      into={into}
      today={into.day}
      resultsNow={async () => (await storedNow(entry.id)).results}
      save={async (plan, left) => {
        // When the entry was, before the report's day moved it: an Undo and a refused save put it back.
        const before = { occurredAt: entry.occurredAt, endsAt: entry.endsAt ?? null, allDay: !!entry.allDay };
        if (plan.day)
          live.changeSchedule({
            occurredAt: new Date(dayStart(plan.day, entry.timeZone)).toISOString(),
            endsAt: null,
            allDay: true,
          });
        // The save's one Undo is recorded here: the field save's own would be a second line.
        if (plan.mineAdded && !(await live.commitResults(plan.mine, { undo: false, quiet: true }))) {
          if (plan.day) live.changeSchedule(before);
          return { failed: said("review.refused") };
        }
        // Each other date on the page is a report of its own.
        const reports = plan.others.map((report) => ({ ...report, id: crypto.randomUUID() }));
        const added = plan.mineAdded ? plan.mine.slice(-plan.mineAdded) : [];
        // Read again: the values and the day may have been changed since the save.
        const putBack = async () => {
          const now = await storedNow(entry.id);
          const results = withoutScanned(now.results, added);
          const dayStands =
            !!plan.day &&
            now.allDay &&
            now.occurredAt !== undefined &&
            dayKeyIn(now.occurredAt, entry.timeZone) === plan.day;
          return updateEntry(
            getSync(),
            entry.id,
            {
              details: results.length ? { results } : null,
              ...(dayStands && { occurredAt: before.occurredAt, allDay: before.allDay }),
            },
            { detach: true },
          );
        };
        if (reports.length) {
          const saved = await addLabReports(getSync(), { groupId, timeZone: entry.timeZone, reports });
          if (!saved.ok) {
            // Nobody is told that nothing was added while something stays.
            const back = plan.mineAdded ? await putBack() : { ok: true };
            return { failed: said("kept" in saved || !back.ok ? "labs.keptSome" : "review.refused") };
          }
        }
        const entries = reports.length + (plan.mineAdded ? 1 : 0);
        // A draft none of the rows went into isn't there to keep it: the first report made is.
        const keeper = plan.mineAdded || live.stored ? entry.id : reports[0]?.id;
        const kept =
          keep && keeper
            ? await keepPdfs(getSync(), {
                groupId,
                entryId: keeper,
                files: picked,
                textOf: papers ? textRead : undefined,
              })
            : undefined;
        recordAction({
          groupId,
          label: [
            labsAddedText({ added: plan.added, reports: reports.length ? entries : undefined, left }),
            ...pdfSaid(kept),
          ].join(" · "),
          toastData: { "data-labs-scanned": String(plan.added), "data-lab-reports": String(entries) },
          undo: async () => {
            const back = await kept?.takeBack();
            if (back && !back.ok) return back;
            // An entry made for another date goes whole, unless somebody changed its values since: then the
            // scan's own go, and theirs stay on it.
            const made = await Promise.all(
              reports.map(async (report) => {
                const now = (await storedNow(report.id)).results;
                const theirs = withoutScanned(now, report.results);
                return { id: report.id, theirs };
              }),
            );
            for (const { id, theirs } of made)
              if (theirs.length) {
                const kept = await updateEntry(
                  getSync(),
                  id,
                  { details: { results: theirs } },
                  { detach: true },
                );
                if (!kept.ok) return kept;
              }
            const gone = made.filter(({ theirs }) => !theirs.length);
            const removed = gone.length
              ? await removeEntries(
                  getSync(),
                  gone.map(({ id }) => id),
                )
              : null;
            if (removed && !removed.ok) return removed;
            return plan.mineAdded ? putBack() : { ok: true };
          },
        });
        return { ok: true };
      }}
      extra={
        given ? (
          <SearchFullLine stored={given.documentId} refused={given.searchFull} />
        ) : (
          picked.length > 0 && (
            <>
              <KeepDocument keep={keep} pdf={!papers} onChange={setChosen} />
              {keep && <SearchFullLine />}
            </>
          )
        )
      }
      onSaved={onDone}
      onCancel={onDone}
    />
  );
}
