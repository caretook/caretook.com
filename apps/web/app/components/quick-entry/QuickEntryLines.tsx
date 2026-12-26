import type { ScanKind, ScannedMedication } from "@caretook/data/domain";
import type { ListedLabs } from "~/components/entry/LabReportReview";
import type { ListedMedications } from "~/components/medications/MedicationListReview";
import type { ListedContacts } from "~/components/providers/ContactsReview";
import type { PassRow } from "~/lib/medications/passRows.sync";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { Given, ReadAs, WaitingScan } from "~/lib/scan/waitingScans";

import { common, scan } from "@caretook/data/i18n";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { DisplayScan } from "~/components/display-scan/DisplayScan";
import { leaveDisplaysFor } from "~/lib/scan/displayQueue";
import { LabReportReview } from "~/components/entry/LabReportReview";
import { MedicationLabelCheck } from "~/components/medications/MedicationLabelCheck";
import { listedMedications, MedicationListReview } from "~/components/medications/MedicationListReview";
import { useMedicationReaders } from "~/components/medications/useMedicationReaders";
import { ContactsReview, listedContacts } from "~/components/providers/ContactsReview";
import { ReaderNotice, readerNoticeDue, ScanDialog, ScanScreen, useCanScan } from "~/components/scan";
import { Button } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { useFlag } from "~/lib/app-shell/flags";
import { useGroup } from "~/lib/app-shell/group";
import { recordAction } from "~/lib/app-shell/recentActions";
import { noteWords, plainParts } from "~/lib/assistant/plainNote";
import { removeEntries, runActions } from "~/lib/assistant/quickEntry.sync";
import { withoutDraft } from "~/lib/assistant/quickEntryDraft";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { localTimeZone } from "~/lib/core/format";
import { keepPdf, pdfSaid } from "~/lib/documents/keepPdf";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { MEDICATION_SHEET_STATE } from "~/lib/medications/medicationSheets";
import { passesQuery, toPasses } from "~/lib/medications/passRows.sync";
import { contactReaderBesideOthers } from "~/lib/providers/contactReader";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { hasText, pastedStill, readingsOf, readStill, stillFrom } from "~/lib/scan/readStill";
import { isOne } from "~/lib/scan/scanFound";
import { useDisplayKinds } from "~/lib/scan/displayRead";
import { handScan } from "~/lib/scan/scanHandover";
import {
  endScan,
  keepRows,
  keepScan,
  leaveForForm,
  markAdded,
  pdfToKeep,
  readScanAs,
  refuseScan,
  startNamed,
  startScan,
  takeAskedCheck,
  endAskedCheck,
  onAskedCheck,
} from "~/lib/scan/waitingScans";
import { getSync, useLiveQuery } from "~/lib/sync";
import { addScannedLabs } from "~/lib/timeline/addScannedLabs";
import { addScannedVitals } from "~/lib/timeline/addScannedVitals";
import { labsHere } from "~/lib/timeline/labReports.sync";
import { labReader } from "~/lib/timeline/labScan";
import { readRows } from "~/lib/timeline/timeline.sync";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { ReadAsMenu } from "~/components/scan/ReadAsMenu";
import { lineIcon, QuickEntryLine, toCheck, useLineWords } from "./QuickEntryLine";

/** Until the device has answered. */
const NOT_YET: PassRow[] = [];

/** A line whose check is open, with what the group has at that moment. */
type Checking = { id: number } & (
  | {
      kind: "medicationLabel";
      scanned: ScannedMedication;
      current: ListedMedications["current"];
      providers: LocalProvider[];
    }
  | { kind: "medicationList"; listed: ListedMedications }
  | { kind: "contacts"; listed: ListedContacts; providers: LocalProvider[] }
  | { kind: "labResults"; listed: ListedLabs; timeZone: string; today: string }
);
/** Several checked in a row ("Check 3"): which lines, and which one is up. */
type Walk = { ids: readonly number[]; at: number };

/**
 * Jot's lines: everything pasted, picked or scanned into it, the newest right under the box, each until it is
 * saved or removed (`waitingScans`). Each is read here, on the device, by every reader (a medicine's label, a
 * medication list, a page of contacts, a lab report) and shown the likeliest way, a note when no reader knows it; "Read as"
 * reads the same text another way. Check opens the kind's shared review over Jot, never by itself, and comes back
 * to it; a note is saved as it stands, in one tap. With two or more to check one button walks them. "More
 * details" on a label opens the Add medication form in Jot's place, and Jot is back when that closes. Loaded only
 * once Jot holds something.
 */
export default function QuickEntryLines({
  lines: oldestFirst,
  onBack,
  onClose,
}: {
  lines: readonly WaitingScan[];
  /** A check closed, or a note was added: the focus goes to the next scan's button. */
  onBack: () => void;
  /** Closes Jot, where a note was all it held: a pasted note is a paste and one tap. */
  onClose?: () => void;
}) {
  const t = useText(scan);
  const c = useText(common);
  const group = useGroup();
  const { userId } = group;
  /** Whose the devices' photos are, where they wait while Jot is away at a form. */
  const devicesOf = `${group.id} ${userId}`;
  const navigate = useNavigate();
  const location = useLocation();
  const headingId = useId();
  const noticeId = useId();
  const words = useLineWords();
  // A proposed schedule names the group's med times: the readers wait for them.
  const query = passesQuery(group.id, { includeDeleted: true });
  const passRows = useLiveQuery<PassRow>(query.sql, query.params, NOT_YET);
  const passes = useMemo(() => toPasses(passRows), [passRows]);
  const readers = useMedicationReaders(passes);
  // A label is read here only where the label scan is on.
  const labelScan = useFlag("labelScan");
  const labScan = useFlag("labScan");
  const all = useMemo<ScreenReader<ScanKind>[]>(
    () => [
      ...(labelScan ? [readers.label] : []),
      readers.list,
      contactReaderBesideOthers,
      ...(labScan ? [labReader] : []),
    ],
    [labelScan, labScan, readers],
  );
  const ways: ReadAs[] = [
    "note",
    "medicationList",
    ...(labelScan ? (["medicationLabel"] as const) : []),
    "contacts",
    ...(labScan ? (["labResults"] as const) : []),
  ];
  /** The ways a line can be read, in words. A saved note's is a note already. */
  const waysOf = (line: WaitingScan) =>
    ways.filter((as) => as !== "note" || !line.saved).map((as) => ({ id: as, label: t(`jot.kind.${as}`) }));
  const loading = useDrugNamesLoading();
  const canScan = useCanScan();
  // The devices whose screens this phone reads: none, and the scanner knows no device.
  const displayKinds = useDisplayKinds();
  const lines = [...oldestFirst].reverse();
  const camera = lines.find((one) => !one.given && !one.found && !one.refused);
  const shown = lines.filter((one) => one !== camera);
  const checkable = shown.filter((one) => toCheck(one));
  const newest = shown[0];

  const [checking, setChecking] = useState<Checking | null>(null);
  const [walk, setWalk] = useState<Walk | null>(null);
  /** The lines at work, each till its own work ends (B-3728), and one that couldn't be: said on it. */
  const [busy, setBusy] = useState<readonly number[]>([]);
  const [atWork] = useState(() => new Set<number>());
  const [failed, setFailed] = useState<{ id: number; why: string } | null>(null);
  /** Said for a screen reader as it happens: what a paste was read as, and what was added. */
  const [said, setSaid] = useState("");

  // Android's notice comes before Google's reader does, which every file there goes through.
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const asksNotice =
    noticeDue && canScan === true ? lines.filter((one) => one.given && "file" in one.given) : [];

  const read = async (id: number, given: Given) => {
    const still = "text" in given ? pastedStill(given.text) : await stillFrom(given.file, canScan === true);
    if (!("text" in still)) return refuseScan(id, still);
    if (!hasText(still)) return refuseScan(id, { kind: "noWords" });
    try {
      keepScan(id, await readStill(still, all));
    } catch (error) {
      // Its words are never lost to a reader's fault: they stay, as a note.
      console.error("Couldn't sort what was put into Jot", error);
      keepScan(id, { text: still.text.lines.map((one) => one.text).join("\n"), readings: [], still });
    }
  };
  const reading = useRef(new Set<number>());
  const ready = passRows !== NOT_YET && !loading && canScan !== null;
  useEffect(() => {
    if (!ready) return;
    for (const { id, given } of oldestFirst) {
      if (!given || reading.current.has(id)) continue;
      if ("file" in given && noticeDue && canScan) continue;
      reading.current.add(id);
      void read(id, given);
    }
  });
  // Said once each is read; a line there as Jot opens is not news.
  const known = useRef(new Set(oldestFirst.filter((one) => one.found).map((one) => one.id)));
  useEffect(() => {
    for (const line of oldestFirst) {
      if (!line.found || known.current.has(line.id)) continue;
      known.current.add(line.id);
      const { title, under } = words(line);
      setSaid(`${title}. ${under}`);
    }
  }, [oldestFirst, words]);

  const work = async (id: number, what: () => Promise<string | void>) => {
    // A line still at work takes no second press: its save would be written twice.
    if (atWork.has(id)) return false;
    atWork.add(id);
    setBusy([...atWork]);
    setFailed(null);
    try {
      const why = await what();
      if (why) setFailed({ id, why });
      return !why;
    } catch (error) {
      console.error("Couldn't do that with a line of Jot's", error);
      setFailed({ id, why: c("errors.generic") });
      return false;
    } finally {
      atWork.delete(id);
      setBusy([...atWork]);
    }
  };

  /** What a note's words name read as a list (`readMentions`), where no reader took them; null with under two. */
  const namedIn = (line: WaitingScan) => {
    const list = all.find(({ kind }) => kind === "medicationList");
    if (line.as !== "note" || !line.found || !list || isOne(list)) return null;
    const still = line.found.still ?? pastedStill(line.found.text);
    const rows = list.target.readMentions?.(still.text) ?? [];
    if (rows.length < 2) return null;
    const found: ScanFound<ScanKind> = {
      text: line.found.text,
      still,
      readings: [{ kind: "medicationList", rows: "many", found: rows }],
    };
    return { found, count: rows.length };
  };
  /** The line of a note's medicines, once asked for: the note's own line stays a note beside it. */
  const namedLine = (line: WaitingScan) => lines.find((one) => one.of === line.id && !one.removed);
  /** That line's check, opened from the note's: cancelled, the line goes and the note offers it again. */
  const offered = useRef<number | null>(null);
  const checkNamed = (line: WaitingScan) => {
    const was = namedLine(line);
    const found = namedIn(line)?.found;
    if (was) return void check(was, null);
    if (!found) return;
    const id = startNamed(group.id, userId, found, line.id);
    offered.current = id;
    void check(
      { id, groupId: group.id, userId, found, as: "medicationList", saved: true, of: line.id },
      null,
    );
  };

  /** The line read another way: the same words or file, by that one reader; nothing is pasted or picked twice. */
  const readAs = async (line: WaitingScan, as: ReadAs): Promise<WaitingScan | undefined> => {
    const found = line.found;
    const reader = all.find(({ kind }) => kind === as);
    if (as === "note" || !found || !reader || found.readings.some(({ kind }) => kind === as)) {
      setFailed(null);
      return readScanAs(line.id, as);
    }
    let read: WaitingScan | undefined;
    await work(line.id, async () => {
      const [one] = await readingsOf(found.still ?? pastedStill(found.text), [reader]);
      read = readScanAs(line.id, as, one);
    });
    return read;
  };

  const addNote = (line: WaitingScan) =>
    void work(line.id, async () => {
      // The only thing in Jot: saved, there is nothing to come back to, so it closes as a typed line's Save does.
      const last = !!onClose && lines.length === 1;
      const { words: text } = noteWords(line.found?.text ?? "");
      const actions = plainParts(text, new Date()).flatMap((part) => part.readings[0]!.actions);
      const saved = await runActions(getSync(), group.id, actions);
      if (!saved.ok) return saved.issues[0]?.message ?? saved.error;
      const pdf = pdfToKeep(line);
      const file =
        pdf &&
        saved.ids[0] &&
        (await keepPdf(getSync(), { groupId: group.id, entryId: saved.ids[0], file: pdf }));
      const action = recordAction({
        groupId: group.id,
        label: [t("jot.noteAdded"), ...pdfSaid(file || undefined)].join(" · "),
        quiet: !last,
        undo: async () => {
          const removed = await removeEntries(getSync(), saved.ids);
          if (removed.ok && file) await file.drop();
          return removed;
        },
      });
      if (last) {
        endScan(line.id);
        return onClose();
      }
      markAdded(line.id, action);
      setSaid(action.label);
      onBack();
    });

  /** Opens a line's check, its rows weighed against what the group has at this moment. */
  const check = (line: WaitingScan, on: Walk | null) => {
    const match = toCheck(line);
    if (!match) return setWalk(null);
    const pages = line.found?.pages;
    return work(line.id, async () => {
      const contacts = async () =>
        toProviders(await readRows<ProviderRow>(getSync(), providersQuery(group.id)));
      if (match.rows === "one") {
        const [{ current }, providers] = await Promise.all([listedMedications(group.id, []), contacts()]);
        setChecking({
          id: line.id,
          kind: "medicationLabel",
          scanned: match.draft as ScannedMedication,
          current,
          providers,
        });
      } else if (match.kind === "contacts")
        setChecking({
          id: line.id,
          kind: "contacts",
          listed: listedContacts(match.found, pages),
          providers: await contacts(),
        });
      else if (match.kind === "labResults") {
        const timeZone = localTimeZone();
        setChecking({
          id: line.id,
          kind: "labResults",
          listed: { found: match.found, pages, onDays: await labsHere(getSync(), group.id) },
          timeZone,
          today: dayKeyIn(new Date().toISOString(), timeZone),
        });
      } else
        setChecking({
          id: line.id,
          kind: "medicationList",
          listed: await listedMedications(group.id, match.found, pages),
        });
      setWalk(on);
    });
  };
  const leave = () => {
    setChecking(null);
    setWalk(null);
    // Asked for by a form's scanner (`askCheck`): left, Jot closes and the scanner is back.
    if (endAskedCheck()) return closeQuickEntry();
    onBack();
  };
  const openAsked = useEffectEvent(() => {
    const was = takeAskedCheck();
    if (!was) return;
    const line = lines.find((one) => one.id === was.id);
    if (!line || !toCheck(line)) return void endAskedCheck();
    void check(line, null);
  });
  useEffect(() => {
    if (!ready) return;
    const open = () => openAsked();
    // One asked for before Jot was ready is opened now, and any later as it is asked.
    queueMicrotask(open);
    return onAskedCheck(open);
  }, [ready]);
  /** This one is saved or skipped: the walk's next opens, or Jot is back. */
  const next = () => {
    const at = walk ? walk.at + 1 : 0;
    const line = walk && lines.find((one) => one.id === walk.ids[at]);
    if (!line) return leave();
    setChecking(null);
    void check(line, { ...walk, at });
  };

  /** Read another way from inside its check: that way's check takes this one's place, or, with none, Jot is back. */
  const readOver = async (line: WaitingScan, as: ReadAs) => {
    setChecking(null);
    const read = await readAs(line, as);
    if (read && toCheck(read)) return void check(read, walk);
    leave();
  };

  const more = async (id: number, scanned: ScannedMedication) => {
    handScan(scanned, id);
    // A form's scanner that asked for this check isn't come back to: the full form is where this goes.
    endAskedCheck()?.gone();
    leaveForForm();
    // The devices' photos still to check wait too, for Jot to come back from the form (B-3986).
    leaveDisplaysFor(devicesOf);
    closeQuickEntry();
    const form = appUrls.newMedication(group.id, "list");
    // Over that very form, already open: its entry is taken, not a second one pushed, or leaving the form would
    // come back to it (B-3729).
    // It keeps that entry's own state, which says how the form was come to and so how it is left, but for a draft
    // Jot handed that form before: another medicine's values must not fill what this label lacks.
    const over = form.split("?")[0] === location.pathname;
    await navigate(
      form,
      over ? { state: withoutDraft(location.state), replace: true } : { state: MEDICATION_SHEET_STATE },
    );
  };

  const inCheck = checking && lines.find((one) => one.id === checking.id);
  const review = inCheck && {
    key: `${checking.id}-${checking.kind}`,
    step: walk ? { at: walk.at + 1, of: walk.ids.length } : undefined,
    keep: (rows: readonly ReviewRow<string>[], day?: string) =>
      keepRows(checking.id, checking.kind, rows, day),
    shown: (action: { id: string; label: string }) => {
      offered.current = null;
      markAdded(checking.id, action);
      setSaid(action.label);
    },
    onSaved: next,
    onSkip: walk && walk.at + 1 < walk.ids.length ? next : undefined,
    onCancel: (worked?: boolean) => {
      // A list of what a note names, asked for and not wanted: the note's line offers it again. One whose
      // rows were ticked or typed in is the person's work: its line waits as it was left.
      if (offered.current === checking.id && !worked) endScan(checking.id);
      offered.current = null;
      leave();
    },
    // Asked for by a note's "Check them", it is read that one way: as a note it would be the note beside it twice.
    readAs:
      inCheck.of !== undefined
        ? undefined
        : {
            as: inCheck.as,
            ways: waysOf(inCheck),
            onChange: (as: string) => void readOver(inCheck, as as ReadAs),
          },
  };
  /** The rows this kind's check was left with: kept by its own kind, so they are that kind's. */
  const kept = <Key extends string>() =>
    checking ? (inCheck?.kept?.[checking.kind] as readonly ReviewRow<Key>[] | undefined) : undefined;

  return (
    <div className="space-y-2">
      {checkable.length > 1 && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <p id={headingId} className="text-sm font-semibold">
            {t("jot.waiting", { count: checkable.length })}
          </p>
          <Button
            variant="primary"
            busy={busy.length > 0}
            data-quick-check-all=""
            onClick={() => void check(checkable[0]!, { ids: checkable.map((one) => one.id), at: 0 })}
          >
            {t("jot.checkAll", { count: checkable.length })}
          </Button>
        </div>
      )}
      {/*
        Devices' screens are read by their own reader, which outlives the scanner: photos taken there wait in its
        strip, in the scanner while it is up and here once it has closed, until their one check saves them.
      */}
      <DisplayScan
        kinds={displayKinds}
        save={(readings) => addScannedVitals(getSync(), group.id, readings)}
        aside={devicesOf}
        // From the strip in Jot's lines no camera is up: "Take another" opens the scanner (B-3991).
        onAnother={() => void (camera ?? startScan(group.id, userId))}
      >
        {(_open, door) => (
          <>
            {!camera && door.count > 0 && <div data-quick-devices="">{door.strip}</div>}
            {/*
              A check opened from the scanner, a line's or the devices', takes its place; closed, the scanner is
              back. Beside a running camera the check would not be seen: the page is hidden but for the scanner.
            */}
            {camera && !checking && !door.checking && passRows !== NOT_YET && (
              <ScanScreen
                // One screen for the scans made one after another: the camera stays on between them.
                key="camera"
                readers={all}
                takesWords
                pastes={false}
                words={{
                  title: t("jot.title"),
                  sheet: t("jot.sheet"),
                  how: t("jot.how"),
                  nothing: t("jot.nothing"),
                  loading: t("medication.loading"),
                }}
                loading={loading}
                device={displayKinds.length > 0 ? { ...door, kinds: displayKinds } : undefined}
                another={{
                  // Jot's own waiting lines, made compact: the same words, the same icon, one tap to the same check.
                  kept: shown
                    .filter((one) => one.found && !one.added && !one.removed)
                    .map((one) => ({
                      id: one.id,
                      icon: lineIcon(one.as, "sm"),
                      name: words(one).title,
                      under: words(one).under,
                      says: t(`another.kept.${one.as}`),
                      onOpen: () => void check(one, null),
                    })),
                  onAll: () => {
                    endScan(camera.id);
                    onBack();
                  },
                  readAs: newest?.found && (
                    <ReadAsMenu
                      as={newest.as}
                      ways={waysOf(newest)}
                      disabled={busy.includes(newest.id)}
                      onChange={(as) => void readAs(newest, as as ReadAs)}
                    />
                  ),
                  onRetake: () => newest && endScan(newest.id),
                  onDone: (found) => {
                    // The next one's line first: the camera's screen never finds itself without one.
                    startScan(group.id, userId);
                    keepScan(camera.id, found);
                  },
                }}
                onDone={(found) => {
                  keepScan(camera.id, found);
                  onBack();
                }}
                onCancel={() => {
                  // The devices' photos go with it, behind a toast whose Undo opens the scanner on them again
                  // (B-3989).
                  door.onCancel(() => void startScan(group.id, userId));
                  endScan(camera.id);
                  onBack();
                }}
              />
            )}
          </>
        )}
      </DisplayScan>
      {shown.length > 0 && (
        <ul className="space-y-2" aria-label={t("jot.lines")} data-quick-lines="">
          {shown.map((line) => (
            <QuickEntryLine
              key={line.id}
              line={line}
              ways={waysOf(line)}
              busy={busy.includes(line.id)}
              primary={checkable.length < 2}
              failed={failed?.id === line.id ? failed.why : undefined}
              onReadAs={(as) => void readAs(line, as)}
              onCheck={() => void check(line, null)}
              onAddNote={() => addNote(line)}
              onReadNote={() =>
                startScan(group.id, userId, { text: line.found?.text ?? "" }, { saved: true })
              }
              named={namedLine(line) ? 0 : (namedIn(line)?.count ?? 0)}
              onList={() => checkNamed(line)}
            />
          ))}
        </ul>
      )}
      <p role="status" className="sr-only" data-quick-lines-said="">
        {said}
      </p>
      {asksNotice.length > 0 && (
        <ScanDialog titleId={noticeId} onCancel={() => asksNotice.forEach((one) => endScan(one.id))}>
          <ReaderNotice
            titleId={noticeId}
            onStart={() => setNoticeDue(false)}
            onCancel={() => asksNotice.forEach((one) => endScan(one.id))}
          />
        </ScanDialog>
      )}
      {review && checking.kind === "medicationLabel" && (
        <MedicationLabelCheck
          {...review}
          key={review.key}
          kept={kept()}
          scanned={checking.scanned}
          current={checking.current}
          providers={checking.providers}
          readers={readers}
          passes={passes}
          onMore={(checked) => void more(checking.id, checked)}
        />
      )}
      {review && checking.kind === "medicationList" && (
        <MedicationListReview
          {...review}
          key={review.key}
          kept={kept()}
          listed={checking.listed}
          readers={readers}
          passes={passes}
        />
      )}
      {review && checking.kind === "labResults" && (
        <LabReportReview
          {...review}
          key={review.key}
          kept={kept()}
          keptDay={inCheck.keptDay?.labResults}
          listed={checking.listed}
          today={checking.today}
          save={(plan, left) =>
            addScannedLabs(getSync(), group.id, plan, {
              timeZone: checking.timeZone,
              today: checking.today,
              left,
              pdf: pdfToKeep(inCheck),
              shown: review.shown,
            })
          }
        />
      )}
      {review && checking.kind === "contacts" && (
        <ContactsReview
          {...review}
          key={review.key}
          kept={kept()}
          listed={checking.listed}
          providers={checking.providers}
        />
      )}
    </div>
  );
}
