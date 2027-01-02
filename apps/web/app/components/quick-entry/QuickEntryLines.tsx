import type { ScanKind, ScannedMedication, ScannedNutrition, ScanRow } from "@caretook/data/domain";
import type { ListedLabs } from "~/components/entry/LabReportReview";
import type { ListedMedications } from "~/components/medications/MedicationListReview";
import type { ListedContacts } from "~/components/providers/ContactsReview";
import type { PassRow } from "~/lib/medications/passRows.sync";
import type { LocalProvider, ProviderRow } from "~/lib/providers/providers.sync";
import type { ReviewRow } from "~/lib/scan/reviewRows";
import type { PagesRead, ScanFound, ScreenReader } from "~/lib/scan/scanFound";
import type { Given, ReadAs, WaitingScan } from "~/lib/scan/waitingScans";

import { deviceKindSaid, fileKind } from "@caretook/data/domain";
import { common, scan } from "@caretook/data/i18n";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import type { PaperChecked } from "~/lib/paperwork/paperCheck";
import type { PaperSaid, PickedPaper } from "~/components/paperwork/PaperFiles";
import type { DisplayKind } from "@caretook/data/domain";
import type { DisplayDoor, DisplayRow } from "~/components/display-scan/DisplayScan";
import type { ScanKept } from "~/components/scan/ScanScreen";
import type { GuideKind } from "~/components/scan/ScanStartGuide";

import { DisplayScan } from "~/components/display-scan/DisplayScan";
import { SearchFullLine } from "~/components/documents/SearchFullLine";
import { KeepDocument } from "~/components/scan/KeepDocument";
import { PhotoLead, ScanRow as KeptRow, ScanRowGone } from "~/components/scan/ScanRow";
import { onDemo } from "~/lib/marketing/noindex";
import { QuickEntryNote } from "./QuickEntryNote";
import { leaveDisplaysFor } from "~/lib/scan/displayQueue";
import { displaysKey } from "~/lib/scan/displaysWaiting";
import { LabReportReview } from "~/components/entry/LabReportReview";
// store-build:
import { NutritionLabelCheck } from "~/components/entry/NutritionLabelCheck";
// store-build end
import { MedicationLabelCheck } from "~/components/medications/MedicationLabelCheck";
import { listedMedications, MedicationListReview } from "~/components/medications/MedicationListReview";
import { useMedicationReaders } from "~/components/medications/useMedicationReaders";
import { ContactsReview, listedContacts } from "~/components/providers/ContactsReview";
import { PaperFiles } from "~/components/paperwork/PaperFiles";
import { PaperReview } from "~/components/paperwork/PaperReview";
import {
  ReaderNotice,
  readerNoticeDue,
  RetakeScan,
  ScanDialog,
  ScanScreen,
  useCanScan,
} from "~/components/scan";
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
import { holdText, textRead } from "~/lib/documents/fileText";
import { keepPdfs, pdfSaid } from "~/lib/documents/keepPdf";
import { useText } from "~/lib/i18n/useText";
import { useDrugNamesLoading } from "~/lib/medications/drugNames";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";
import { MEDICATION_SHEET_STATE } from "~/lib/medications/medicationSheets";
import { type CheckField, retakenLabel } from "~/lib/medications/labelCheck";
import { passesQuery, toPasses } from "~/lib/medications/passRows.sync";
import { contactReaderBesideOthers } from "~/lib/providers/contactReader";
import { providersQuery, toProviders } from "~/lib/providers/providers.sync";
import { paperChecked } from "~/lib/paperwork/paperCheck";
import { papersPdfOnly } from "~/lib/paperwork/pdfOnly";
import { firstStill, readPaper, stillOnce } from "~/lib/paperwork/readPaper";
import { ofDevice } from "~/lib/scan/devicePhoto";
import {
  hasText,
  pageReading,
  pagesOf,
  pastedStill,
  readingsOf,
  readStill,
  type Still,
  type StillRefusal,
} from "~/lib/scan/readStill";
import { isOne, scanFrom } from "~/lib/scan/scanFound";
import { useDisplayMissing, useDisplayReads } from "~/lib/scan/displayRead";
import { handScan } from "~/lib/scan/scanHandover";
import {
  canKeepPdf,
  removeScan,
  scansNow,
  tickPdf,
  endScan,
  keepPaper,
  keepRetaken,
  rereadWords,
  keepRows,
  keepScan,
  leaveForForm,
  markAdded,
  pdfsToKeep,
  pickedFile,
  readScanAs,
  refuseScan,
  readOnIn,
  startNamed,
  startScan,
  takeAskedCheck,
  checkIsAsked,
  endAskedCheck,
  onAskedCheck,
} from "~/lib/scan/waitingScans";
import { getSync, useLiveQuery } from "~/lib/sync";
import { addScannedLabs } from "~/lib/timeline/addScannedLabs";
import { addScannedVitals } from "~/lib/timeline/addScannedVitals";
import { labsHere } from "~/lib/timeline/labReports.sync";
import { labReader } from "~/lib/timeline/labScan";
// store-build:
import { type FoodField, retakenFood } from "~/lib/timeline/nutritionCheck";
import { useNutritionReader } from "~/lib/timeline/nutritionReader";
// store-build end
import { readRows } from "~/lib/timeline/timeline.sync";
import { dayKeyIn } from "~/lib/timeline/timelineDays";
import { ReadAsMenu } from "~/components/scan/ReadAsMenu";
import { lineDoubt, lineFailed, lineLead, QuickEntryLine, toCheck, useLineWords } from "./QuickEntryLine";

/** Until the device has answered. */
const NOT_YET: PassRow[] = [];
const NO_CONTACTS: ProviderRow[] = [];
/** Whether the cursor is in a box with words in it. */
const isTyping = () => {
  const at = document.activeElement;
  return (at instanceof HTMLTextAreaElement || at instanceof HTMLInputElement) && !!at.value;
};
/** Left with a page of it still being read, a paper's words are those before: another reading waits for its files. */
const filesFirst = ({ reread, files }: WaitingScan, as: ReadAs) =>
  reread === "all" && as !== "paperwork" ? files : undefined;

/**
 * What was read of a paper's files, as its line holds it: a paper, with these rows or none. `still`: the files' first
 * reading (`firstStill`), for the line may be read as a note, whose words are stored.
 */
const paperFound = (
  still: PaperChecked["still"],
  rows: readonly ScanRow[],
  pages?: ScanFound["pages"],
): ScanFound<ScanKind> => ({
  text: still ? still.text.lines.map(({ text }) => text).join("\n") : "",
  readings: [{ kind: "paperwork", rows: "many", found: rows }],
  ...(still && { still }),
  ...(pages && { pages }),
});

/** A line whose check is open, with what the group has at that moment. */
type Checking = { id: number } & (
  | {
      kind: "medicationLabel";
      scanned: ScannedMedication;
      pictures?: ScanFound<ScanKind>["pictures"];
      current: ListedMedications["current"];
      providers: LocalProvider[];
    }
  | { kind: "nutritionLabel"; scanned: ScannedNutrition; found: WaitingScan["found"] }
  | { kind: "medicationList"; listed: ListedMedications }
  | { kind: "contacts"; listed: ListedContacts; providers: LocalProvider[] }
  | { kind: "labResults"; listed: ListedLabs; timeZone: string; today: string }
  | { kind: "paperwork"; checked: PaperChecked }
  /** Words no reader takes: the note's small step (`QuickEntryNote`). */
  | { kind: "note" }
);
/** One step of a walk: every device reading together, or one line. */
type Step = "devices" | number;
/** A photo from the scanner still being read behind its camera. */
const stillRead = (one: WaitingScan) => !!one.shot && !!one.given && !one.removed;
/** Several checked in a row ("Check all"): the steps, and which one is up. */
type Walk = { steps: readonly Step[]; at: number };

/**
 * Jot's lines: everything pasted, picked or scanned into it, the newest right under the box, each until it is
 * saved or removed (`waitingScans`). Each is read here, on the device, by every reader (a medicine's label, a
 * medication list, a page of contacts, a lab report) and shown the likeliest way, a note when no reader knows it; "Read as"
 * reads the same text another way. Check opens the kind's shared review over Jot, never by itself, and comes back
 * to it; a note is saved as it stands, in one tap. With two or more to check one button walks them. "More
 * details" on a label opens the Add medication form in Jot's place, and Jot is back when that closes. Loaded only
 * once Jot holds something.
 */
type Props = {
  lines: readonly WaitingScan[];
  /** A check closed, or a note was added: the focus goes to the next scan's button. */
  onBack: () => void;
  /** Closes Jot, where a note was all it held: a pasted note is a paste and one tap. */
  onClose?: () => void;
  /** The box has a typed line to save: its button is the filled one, so Check all is outlined (only ever one). */
  typed: boolean;
};

/**
 * Devices' screens are read by their own reader (`DisplayScan`), which holds their photos and their one check:
 * it stands round the lines, which draw its photos as rows among their own.
 */
export default function QuickEntryLines(props: Props) {
  const group = useGroup();
  // The devices whose screens this phone reads. With none a device's photo is taken all the same, to type from.
  const reads = useDisplayReads();
  const camera = props.lines.find((one) => !one.given && !one.found && !one.refused);
  return (
    <DisplayScan
      save={(readings, left) => addScannedVitals(getSync(), group.id, readings, left)}
      aside={displaysKey(group.id, group.userId)}
      // Rows of Jot's list, they wait as its other rows do while Jot is closed.
      stays
      // From a row in Jot's list no camera is up: "Take another" opens the scanner (B-3991).
      onAnother={() => void (camera ?? startScan(group.id, group.userId))}
    >
      {(_open, door) => <Lines {...props} door={door} reads={reads} />}
    </DisplayScan>
  );
}

function Lines({
  lines: oldestFirst,
  onBack,
  onClose,
  typed,
  door,
  reads,
}: Props & { door: DisplayDoor; reads: readonly DisplayKind[] }) {
  const t = useText(scan);
  const c = useText(common);
  const group = useGroup();
  const { userId } = group;
  /** Whose the devices' photos are, where they wait while Jot is away at a form. */
  const devicesOf = displaysKey(group.id, userId);
  const navigate = useNavigate();
  const location = useLocation();
  const headingId = useId();
  const noticeId = useId();
  const words = useLineWords();
  // A proposed schedule names the group's med times: the readers wait for them.
  const query = passesQuery(group.id, { includeDeleted: true });
  const passRows = useLiveQuery<PassRow>(query.sql, query.params, NOT_YET);
  const passes = useMemo(() => toPasses(passRows), [passRows]);
  // A label's prescriber and pharmacy may be the group's own contacts.
  const contactsQuery = providersQuery(group.id);
  const contactRows = useLiveQuery<ProviderRow>(contactsQuery.sql, contactsQuery.params, NO_CONTACTS);
  const groupContacts = useMemo(() => toProviders(contactRows), [contactRows]);
  const readers = useMedicationReaders(passes, groupContacts);
  // A label is read here only where the label scan is on.
  const labelScan = useFlag("labelScan");
  const labScan = useFlag("labScan");
  // Papers from a visit or a stay, kept with their files.
  const papers = useFlag("paperwork");
  // A food's package, by its Nutrition Facts panel.
  // store-build: const foodScan = false;
  const foodScan = useFlag("nutritionScan");
  // store-build end
  // store-build:
  const nutritionReader = useNutritionReader(group.id, foodScan);
  // store-build end
  const all = useMemo<ScreenReader<ScanKind>[]>(
    () => [
      ...(papers ? [readers.paper] : []),
      ...(labelScan ? [readers.label] : []),
      // store-build:
      ...(foodScan ? [nutritionReader] : []),
      // store-build end
      readers.list,
      contactReaderBesideOthers,
      ...(labScan ? [labReader] : []),
    ],
    [
      foodScan,
      labelScan,
      labScan,
      papers,
      readers,
      // store-build:
      nutritionReader,
      // store-build end
    ],
  );
  // Why this phone reads no device, where saying so helps: said in the opening screen, where a device would be.
  const displayMissing = useDisplayMissing();
  // The scanner's opening screen: each kind it takes here. A list that takes one more.
  const guide = useMemo<GuideKind[]>(
    () => [
      ...(labelScan ? (["label"] as const) : []),
      "device",
      // store-build:
      ...(foodScan ? (["food"] as const) : []),
      // store-build end
      "list",
      ...(labScan ? (["labs"] as const) : []),
      ...(papers ? (["paper"] as const) : []),
    ],
    [foodScan, labelScan, labScan, papers],
  );
  const ways: ReadAs[] = [
    "note",
    "medicationList",
    ...(labelScan ? (["medicationLabel"] as const) : []),
    // store-build:
    ...(foodScan ? (["nutritionLabel"] as const) : []),
    // store-build end
    "contacts",
    ...(labScan ? (["labResults"] as const) : []),
    ...(papers ? (["paperwork"] as const) : []),
  ];
  /** The ways a line can be read, in words. A saved note's is a note already. */
  const waysOf = (line: WaitingScan) =>
    ways
      .filter((as) => (as !== "note" || !line.saved) && (as !== "paperwork" || !!line.files))
      .map((as) => ({ id: as, label: t(`jot.kind.${as}`) }));
  const loading = useDrugNamesLoading();
  const canScan = useCanScan();
  const lines = [...oldestFirst].reverse();
  const camera = lines.find((one) => !one.given && !one.found && !one.refused);
  const shown = lines.filter((one) => one !== camera);
  /** A line with something to open: its check, or for words no reader takes the note's step. */
  const opens = (one: WaitingScan) =>
    !!one.found && !one.added && !one.removed && !one.refused && (!!toCheck(one) || !one.saved);
  const newest = shown[0];
  /**
   * The one list (B-4059): every line and every device's photo, the newest on top, whatever its kind.
   */
  const listed: { at: number; line?: WaitingScan; device?: DisplayRow }[] = [
    ...shown.map((line) => ({ at: line.at ?? 0, line })),
    ...door.rows.map((device) => ({ at: device.at, device })),
  ].sort((a, b) => b.at - a.at);
  /**
   * What "Check all" walks: all the devices' readings first, as one step, then each line that opens, from the
   * top of the list (the newest) down. As the lines stand this moment: a handler may have just kept one. A photo
   * still being read comes last, so it holds up nothing that is read.
   */
  const stepsNow = (): Step[] => {
    const mine = scansNow()
      .filter((one) => one.groupId === group.id && one.userId === userId)
      .reverse();
    return [
      ...(door.count > 0 ? (["devices"] as const) : []),
      ...[...mine.filter(opens), ...mine.filter(stillRead)].map((one) => one.id),
    ];
  };
  /** How many rows wait: a device's photo is a row as a line is. */
  const waits = door.count + shown.filter(opens).length;

  const [checking, setChecking] = useState<Checking | null>(null);
  /** The check's panel is being photographed again: its row as the person left it. And how often one was. */
  const [retaking, setRetaking] = useState<{ row: ReviewRow<string> } | null>(null);
  const [retakes, setRetakes] = useState(0);
  const [walk, setWalk] = useState<Walk | null>(null);
  /** A walk come to a photo still being read: its check opens by itself once it is, for Done asked for it. */
  const [awaited, setAwaited] = useState<Walk | null>(null);
  /** The scanner's photos that turned out a device's: its photos' check is their step. */
  const [turned] = useState(() => new Set<number>());
  /** The lines at work, each till its own work ends (B-3728), and one that couldn't be: said on it. */
  const [busy, setBusy] = useState<readonly number[]>([]);
  const [atWork] = useState(() => new Set<number>());
  const [failed, setFailed] = useState<{ id: number; why: string } | null>(null);
  /** Said for a screen reader as it happens: what a paste was read as, and what was added. */
  const [said, setSaid] = useState("");

  // Android's notice comes before Google's reader does, which every file there goes through.
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const asksNotice =
    noticeDue && canScan === true
      ? lines.filter((one) => one.given && !("text" in one.given) && !one.shot)
      : [];

  /** One paper's files, read: a paper whatever they hold, with the rows of all of them together. */
  const foundIn = async (files: readonly PickedPaper[]) => {
    const blobs = files.map(({ file }) => file);
    await readPaper(blobs, canScan === true);
    const still = firstStill(blobs);
    const [reading] = still ? await readingsOf(still, [readers.paper]) : [];
    return paperFound(
      still,
      reading?.rows === "many" ? reading.found : [],
      still ? pagesOf(still.text) : undefined,
    );
  };
  const readPapers = async (id: number, files: readonly PickedPaper[]) => keepScan(id, await foundIn(files));
  /** What a file is kept as: a paper, but for a clear lab report where those are read. */
  const kindOf = ({ text }: Still) =>
    labScan
      ? fileKind({
          labs: labReader.weigh(text),
          medicines: readers.list.weigh(text),
          paper: readers.paper.weigh(text),
        })
      : "paperwork";
  /** Whether files picked together are lab reports, each alone, and not the pages of one paper. */
  const areReports = async (files: readonly PickedPaper[]) => {
    for (const { file } of files) {
      const still = await stillOnce(file, canScan === true);
      if (!("text" in still) || kindOf(still) !== "labResults") return false;
    }
    return true;
  };
  /**
   * A picked file is a document, whatever the readers weigh in its words: its own kind's reading comes first, and
   * the others stay ways to read it.
   */
  const asDocument = (found: ScanFound<ScanKind>, still: Still): ScanFound<ScanKind> => {
    const kind = kindOf(still);
    const own = pageReading<ScanKind>(still, kind === "labResults" ? labReader : readers.paper);
    return { ...found, readings: [own, ...found.readings.filter((one) => one.kind !== kind)] };
  };
  /** A scan's screen may hand on a file that was picked there: that is a document too. */
  const keepScanned = (id: number, found: ScanFound<ScanKind>) => {
    const { file, still, ...scanned } = found;
    if (papers && file && still) {
      holdText(file, still);
      return keepScan(id, asDocument(found, still), { document: true });
    }
    // Where files are no documents a photo is only read, never kept.
    keepScan(id, still?.photo ? { ...scanned, still } : found);
  };
  /** A file that gave no words is a paper all the same, where it can be kept: only one of a wrong kind is refused. */
  const canKeep = (file: File, { kind }: StillRefusal) =>
    (kind !== "refused" && kind !== "notPdf") ||
    (canScan !== true && !papersPdfOnly() && file.type.startsWith("image/"));
  /** Whether Jot's list is up: read on past its end, a device's photo would go to a list nobody sees. */
  const [up] = useState(() => new Set<"jot">());
  useEffect(() => {
    up.add("jot");
    return () => void up.delete("jot");
  }, [up]);
  const isUp = () => up.has("jot");
  const reading = useRef(new Set<number>());
  /** Whether a photo's words are a device's. A reader's fault says no: its words are kept, as anything's are. */
  const isDevice = (still: Still) => {
    try {
      return ofDevice(still, all);
    } catch (error) {
      console.error("Couldn't tell a device's photo in Jot", error);
      return false;
    }
  };
  const read = async ({ id, given, shot, at }: WaitingScan & { given: Given }) => {
    // Jot closed on a scanner's photo: its line waits as it was given, and is read when Jot is back.
    if (shot && !isUp()) return;
    if ("paper" in given && given.perhaps && (await areReports(given.paper))) {
      const line = scansNow().find((one) => one.id === id);
      if (!line) return;
      // Taken away meanwhile, it stays the one line its Undo brings back.
      if (!line.removed) {
        given.paper.forEach(({ file }) => startScan(group.id, userId, { file }));
        return endScan(id);
      }
    }
    if ("paper" in given)
      return readPapers(id, given.paper).catch((error: unknown) => {
        // The files stay a paper to keep, with nothing read of them.
        console.error("Couldn't read a paper put into Jot", error);
        keepScan(id, paperFound(null, []));
      });
    // Read once: a paper's check reads its files again, all as one.
    const still = "text" in given ? pastedStill(given.text) : await stillOnce(given.file, canScan === true);
    if (shot && !isUp()) return;
    // Taken away meanwhile: nothing more is made of it.
    if (!scansNow().some((one) => one.id === id)) return;
    // A picked file is a document to keep, words or none.
    const picked = papers && shot !== "taken" ? pickedFile(given) : undefined;
    const unread = () => keepScan(id, paperFound(null, []), { document: true });
    if (!("text" in still)) return picked && canKeep(picked, still) ? unread() : refuseScan(id, still);
    // A photo nothing here places is a device's, on every phone: its row goes on as that photo's.
    if (shot && "file" in given && isDevice(still)) {
      // The x took it away meanwhile: its row stands with its Undo, which has it read again.
      if (scansNow().some((one) => one.id === id && one.removed)) return void reading.current.delete(id);
      turned.add(id);
      // Handed on before its line goes: Jot's list stands only while something waits in it.
      door.onPhoto(given.file, deviceKindSaid(still.text), at);
      return endScan(id);
    }
    if (!hasText(still)) return picked ? unread() : refuseScan(id, { kind: "noWords" });
    try {
      const found = await readStill(still, all);
      // A barcode nothing here knows, and no words beside it: a note of nothing would be added as if it were one.
      if (!still.text.lines.length && !found.readings.length)
        return picked ? unread() : refuseScan(id, { kind: "noWords" });
      if (picked) keepScan(id, asDocument(found, still), { document: true });
      else keepScan(id, found);
    } catch (error) {
      // Its words are never lost to a reader's fault: they stay, as a note, and a document stays one.
      console.error("Couldn't sort what was put into Jot", error);
      if (picked) return unread();
      keepScan(id, { text: still.text.lines.map((one) => one.text).join("\n"), readings: [], still });
    }
  };
  /** The scanner's photos are read in turn: several whole photos at once are more than a phone holds. */
  const inTurn = useRef(Promise.resolve());
  const ready = passRows !== NOT_YET && !loading && canScan !== null;
  useEffect(() => {
    if (!ready) return;
    for (const line of oldestFirst) {
      const { id, given, shot, removed } = line;
      if (!given || reading.current.has(id) || (shot && removed)) continue;
      if (!("text" in given) && !shot && noticeDue && canScan) continue;
      reading.current.add(id);
      const start = () => read({ ...line, given });
      if (shot)
        // One that fails says so on its row, and the next is read all the same.
        inTurn.current = inTurn.current.then(start).catch((error: unknown) => {
          console.error("Couldn't read a scanner's photo in Jot", error);
          refuseScan(id, { kind: "unreadable" });
        });
      else void start();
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
    // As it stands now: a paper's check, just left, may have read a page more.
    const now = () => scansNow().find(({ id }) => id === line.id) ?? line;
    const files = filesFirst(now(), as);
    if (files) {
      const isRead = await work(line.id, async () => {
        const found = await foundIn(files);
        // Jot closed meanwhile: the line may be open in another by now, with other files.
        if (isUp()) rereadWords(line.id, found);
      });
      if (!isRead || !isUp()) return;
    }
    const { found } = now();
    const reader = all.find(({ kind }) => kind === as);
    if (as === "note" || !found || !reader || found.readings.some(({ kind }) => kind === as)) {
      setFailed(null);
      return readScanAs(line.id, as);
    }
    let read: WaitingScan | undefined;
    await work(line.id, async () => {
      const [one] = await readingsOf(found.still ?? pastedStill(found.text), [reader]);
      if (isUp()) read = readScanAs(line.id, as, one);
    });
    return read;
  };

  /** What was read of a file, to store beside it: only where files are documents. */
  const textOf = (file: File) => (papers ? textRead(file) : undefined);
  const addNote = (line: WaitingScan) =>
    void work(line.id, async () => {
      // The only thing in Jot: saved, there is nothing to come back to, so it closes as a typed line's Save does.
      const last = !!onClose && lines.length === 1 && door.rows.length === 0;
      const { words: text } = noteWords(line.found?.text ?? "");
      const actions = plainParts(text, new Date()).flatMap((part) => part.readings[0]!.actions);
      const saved = await runActions(getSync(), group.id, actions);
      if (!saved.ok) return saved.issues[0]?.message ?? saved.error;
      const [entryId] = saved.ids;
      const files =
        entryId &&
        (await keepPdfs(getSync(), { groupId: group.id, entryId, files: pdfsToKeep(line), textOf }));
      const action = recordAction({
        groupId: group.id,
        label: [t("jot.noteAdded"), ...pdfSaid(files || undefined)].join(" · "),
        quiet: !last,
        undo: async () => {
          const removed = await removeEntries(getSync(), saved.ids);
          if (removed.ok && files) await files.drop();
          return removed;
        },
      });
      if (last) {
        endScan(line.id);
        return onClose();
      }
      markAdded(line.id, action);
      setSaid(action.label);
      // From its step: on to the walk's next, or back to Jot.
      next();
    });

  /** Opens a line's check, its rows weighed against what the group has at this moment. */
  const check = (line: WaitingScan, on: Walk | null) => {
    setAwaited(null);
    const match = toCheck(line);
    if (!match) {
      // Words no reader takes have a step all the same: to read them, read them another way, or add them.
      // A saved note read again is no step of a walk, yet its row opens the same step, to read it another way.
      if (!line.found || line.added || line.removed || line.refused) return setWalk(null);
      setChecking({ id: line.id, kind: "note" });
      return setWalk(on);
    }
    const from = scanFrom(
      line.found ?? {},
      match,
      line.files?.map(({ file }) => file),
    );
    return work(line.id, async () => {
      const contacts = async () =>
        toProviders(await readRows<ProviderRow>(getSync(), providersQuery(group.id)));
      if (match.rows === "one" && match.kind === "nutritionLabel")
        setChecking({
          id: line.id,
          kind: "nutritionLabel",
          scanned: match.draft as ScannedNutrition,
          found: line.found,
        });
      else if (match.rows === "one") {
        const [{ current }, providers] = await Promise.all([listedMedications(group.id, []), contacts()]);
        setChecking({
          id: line.id,
          kind: "medicationLabel",
          scanned: match.draft as ScannedMedication,
          pictures: from.pictures,
          current,
          providers,
        });
      } else if (match.kind === "paperwork") {
        const files = line.files ?? [];
        const still = await readPaper(
          files.map(({ file }) => file),
          canScan === true,
        );
        setChecking({
          id: line.id,
          kind: "paperwork",
          checked: await paperChecked(getSync(), group.id, files, still, readers),
        });
      } else if (match.kind === "contacts")
        setChecking({
          id: line.id,
          kind: "contacts",
          listed: listedContacts(match.found, from),
          providers: await contacts(),
        });
      else if (match.kind === "labResults") {
        const timeZone = localTimeZone();
        setChecking({
          id: line.id,
          kind: "labResults",
          listed: { found: match.found, ...from, onDays: await labsHere(getSync(), group.id) },
          timeZone,
          today: dayKeyIn(new Date().toISOString(), timeZone),
        });
      } else
        setChecking({
          id: line.id,
          kind: "medicationList",
          listed: await listedMedications(group.id, match.found, from),
        });
      setWalk(on);
    });
  };
  const leave = () => {
    setAwaited(null);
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
  /** Opens a walk's step: the devices' one check, or a line's; past the last, Jot is back. */
  const go = (on: Walk): void => {
    const step = on.steps[on.at];
    const rest = on.at + 1 < on.steps.length;
    const onward = (): void => go({ ...on, at: on.at + 1 });
    setChecking(null);
    setAwaited(null);
    if (step === undefined) return leave();
    if (step === "devices" || turned.has(step)) {
      // A photo that became a device's while the devices' check was up was a card there: saved with the rest, it
      // has no check of its own left to open.
      if (door.left() === 0) return onward();
      setWalk(on);
      return door.onCheck({
        step: on.steps.length > 1 ? { at: on.at + 1, of: on.steps.length } : undefined,
        onNext: onward,
        onSkip: rest
          ? () => {
              // Skipped, every photo in that check was: none of them opens it again.
              turned.clear();
              onward();
            }
          : undefined,
        onCancel: leave,
      });
    }
    // As it stands now: a step before it may have changed it, or taken it away.
    const line = scansNow().find((one) => one.id === step);
    if (line && stillRead(line)) {
      setWalk(null);
      return setAwaited(on);
    }
    if (!line || !opens(line)) return onward();
    void check(line, on);
  };
  const goOn = useEffectEvent(() => {
    if (!awaited) return;
    // Never over something the person has opened since, or is typing: the row waits then as any other.
    if (checking || door.checking || camera || isTyping()) return setAwaited(null);
    go(awaited);
  });
  const waitsFor = awaited?.steps[awaited.at];
  const isRead = waitsFor !== undefined && !lines.some((one) => one.id === waitsFor && stillRead(one));
  useEffect(() => {
    if (isRead) queueMicrotask(goOn);
  }, [isRead]);
  /** This one is saved or skipped: the walk's next opens, or Jot is back. */
  const next = () => (walk ? go({ ...walk, at: walk.at + 1 }) : leave());
  /** Everything that waits, walked from the first: the scanner's Done, and "Check all". */
  const checkAll = () => {
    const steps = stepsNow();
    if (steps.length) go({ steps, at: 0 });
    else onBack();
  };

  /** The files being chosen for a paper, from the scanner's kinds: over it, and back to it when called off. */
  const [choosing, setChoosing] = useState<readonly PickedPaper[] | null>(null);
  /** The paper just chosen: its check opens by itself once it is read, as a PDF's does from the scanner. */
  const opensNext = useRef<number | null>(null);
  /** A line read another way from inside its check, once it is: what it was read as, and how it came to it. */
  const [readAnew, setReadAnew] = useState<{
    line?: WaitingScan;
    on: Walk | null;
    /** Its files were read first: the person may have gone on meanwhile, and typed. */
    waited: boolean;
    typed: boolean;
  } | null>(null);
  /** Read another way from inside its check: that way's check takes this one's place, or, with none, Jot is back. */
  const readOver = async (line: WaitingScan, as: ReadAs) => {
    setChecking(null);
    const waited = !!filesFirst(scansNow().find(({ id }) => id === line.id) ?? line, as);
    // What is typed meanwhile is told from words that stood in Jot's box before.
    let typed = false;
    const onInput = () => void (typed = true);
    document.addEventListener("input", onInput);
    const read = await readAs(line, as);
    document.removeEventListener("input", onInput);
    setReadAnew({ line: read, on: walk, waited, typed });
  };
  const openAnew = useEffectEvent(() => {
    if (!readAnew) return;
    setReadAnew(null);
    const { line, on, waited, typed } = readAnew;
    // Never over what the person has opened since, is opening or is typing: the line waits then as any other.
    if (checking || door.checking || choosing || awaited || atWork.size > 0) return;
    // A paper just chosen opens by itself once it is read: one taken away meanwhile holds up nothing.
    if (scansNow().some((one) => one.id === opensNext.current && !one.removed)) return;
    if (waited && (camera || (typed && isTyping()))) return;
    if (line && opens(line)) return void check(line, on);
    leave();
  });
  useEffect(() => {
    if (readAnew) queueMicrotask(openAnew);
  }, [readAnew]);
  const fileSaid = useState<PaperSaid | null>(null);
  const choosingId = useId();
  const readChosen = (files: readonly PickedPaper[]) => {
    // Its line first: Jot never finds itself with none.
    opensNext.current = startScan(group.id, userId, { paper: files });
    if (camera) endScan(camera.id);
    setChoosing(null);
  };
  const openNext = useEffectEvent((line: WaitingScan) => void check(line, null));
  useEffect(() => {
    const line = oldestFirst.find((one) => one.id === opensNext.current);
    if (!line?.found || checking) return;
    opensNext.current = null;
    openNext(line);
  }, [oldestFirst, checking]);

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

  /** On to the Dose sheet, as to the full form. A label with nothing left to do is over; else its line waits. */
  const toDoseSheet = async (id: number, medicationId: string, waits: boolean) => {
    endAskedCheck()?.gone();
    leaveDisplaysFor(devicesOf);
    setAwaited(null);
    setChecking(null);
    setWalk(null);
    // Jot closes as the page changes, never first: its sheet asks before a form under it with words in it is left.
    const to = appUrls.medicationListDose(group.id, medicationId);
    overOnceAt.current = waits ? null : { id, to };
    await navigate(to, { state: SHEET_LINK_STATE });
  };
  /**
   * A label with nothing left to do once the Dose sheet is there. Never before: "Keep editing" may call that off, and
   * a form under Jot closes itself once nothing waits, and would take the way on with it.
   */
  const overOnceAt = useRef<{ id: number; to: string } | null>(null);
  useEffect(() => {
    const over = overOnceAt.current;
    // A check open again: the way there was called off, and a later visit ends no line that may be corrected now.
    if (checking) overOnceAt.current = null;
    else if (over?.to === location.pathname + location.search) {
      overOnceAt.current = null;
      endScan(over.id);
    }
  }, [location, checking]);

  const inCheck = checking && lines.find((one) => one.id === checking.id);
  const review = inCheck && {
    key: `${checking.id}-${checking.kind}-${retakes}`,
    step: walk && walk.steps.length > 1 ? { at: walk.at + 1, of: walk.steps.length } : undefined,
    keep: (rows: readonly ReviewRow<string>[], day?: string) =>
      checking.kind !== "note" && keepRows(checking.id, checking.kind, rows, day),
    onGrown: (found: readonly ScanRow[], pages: PagesRead | undefined) =>
      checking.kind !== "note" && readOnIn(checking.id, checking.kind, found, pages),
    shown: (action: { id: string; label: string }) => {
      offered.current = null;
      markAdded(checking.id, action);
      setSaid(action.label);
    },
    onSaved: next,
    onSkip: walk && walk.at + 1 < walk.steps.length ? next : undefined,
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
    checking && checking.kind !== "note"
      ? (inCheck?.kept?.[checking.kind] as readonly ReviewRow<Key>[] | undefined)
      : undefined;

  /** A line as the scanner's list draws it: the same row, the same tap, the same x. */
  const keptOf = (one: WaitingScan): ScanKept => ({
    id: one.id,
    icon: lineLead(one),
    name: words(one).title,
    under: words(one).under,
    says: one.refused
      ? t("display.notRead")
      : one.found
        ? t(`another.kept.${one.as}`)
        : t("another.kept.photo"),
    failed: lineFailed(one),
    doubt: lineDoubt(one),
    busy: busy.includes(one.id),
    onOpen: one.found ? () => void check(one, null) : undefined,
    remove: {
      label: one.found ? t("jot.remove", { name: words(one).title }) : t("jot.removeThis"),
      onPress: () => (one.refused ? endScan(one.id) : removeScan(one.id, true)),
    },
    ...(one.removed && {
      gone: { said: t("jot.removed", { name: words(one).title }), onUndo: () => removeScan(one.id, false) },
    }),
  });
  const deviceLead = (row: DisplayRow) => <PhotoLead url={row.url} reading={row.reading} />;
  const deviceKept = (row: DisplayRow): ScanKept => ({
    id: `device-${row.id}`,
    icon: deviceLead(row),
    name: row.name,
    under: row.under,
    says: t("another.kept.photo"),
    doubt: row.doubt,
    onOpen: () => door.onCheck(),
    remove: { label: t("jot.remove", { name: row.name }), onPress: row.onRemove },
    ...(row.gone && { gone: row.gone }),
  });

  return (
    <div className="space-y-2">
      {waits > 1 && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <p id={headingId} className="text-sm font-semibold">
            {t("jot.waiting", { count: waits })}
          </p>
          <Button
            variant={typed ? "outlined" : "primary"}
            busy={busy.length > 0}
            data-quick-check-all=""
            onClick={checkAll}
          >
            {t("jot.checkAll")}
          </Button>
        </div>
      )}
      {/*
        A check opened from the scanner, a line's or the devices', takes its place; closed, the scanner is
        back. Beside a running camera the check would not be seen: the page is hidden but for the scanner.
      */}
      {camera && !checking && !door.checking && !choosing && passRows !== NOT_YET && (
        <ScanScreen
          // One screen for the scans made one after another: the camera stays on between them.
          key="camera"
          readers={all}
          takesWords
          pastes={false}
          words={{
            title: t("jot.title"),
            sheet: t("jot.sheet"),
            // store-build: how: t("jot.how"),
            how: t(foodScan ? "jot.howFood" : "jot.how"),
            // store-build end
            nothing: t("jot.nothing"),
            loading: t("medication.loading"),
          }}
          loading={loading}
          device={{ ...door, kinds: reads }}
          guide={guide}
          guideLacks={
            displayMissing && displayMissing !== "unsupported" ? { why: displayMissing } : undefined
          }
          another={{
            // Jot's own list, the devices' photos among the lines: the same rows, one tap to the same check.
            kept: listed.flatMap(({ line, device }) =>
              device
                ? [deviceKept(device)]
                : line && (line.found || line.shot) && !line.added
                  ? [keptOf(line)]
                  : [],
            ),
            // Done: the scanner closes on one walk through everything that waits (the devices' readings first).
            onAll: () => {
              endScan(camera.id);
              checkAll();
            },
            readAs: newest?.found && (
              <ReadAsMenu
                as={newest.as}
                ways={waysOf(newest)}
                disabled={busy.includes(newest.id)}
                onChange={(as) => void readAs(newest, as as ReadAs)}
              />
            ),
            // A photo is a row at once and read here, behind the camera: the next can be taken (B-4041).
            onPhoto: (picture, taken) => {
              setAwaited(null);
              startScan(group.id, userId, { file: picture }, { shot: taken ? "taken" : "chosen" });
            },
            onDone: (found) => {
              // The next one's line first: the camera's screen never finds itself without one.
              startScan(group.id, userId);
              keepScanned(camera.id, found);
            },
          }}
          onPaper={
            papers
              ? () => {
                  fileSaid[1](null);
                  setChoosing([]);
                }
              : undefined
          }
          onDone={(found) => {
            keepScanned(camera.id, found);
            // With what is in hand kept, everything that waits is walked, this one among it.
            checkAll();
          }}
          onCancel={() => {
            // What was kept stays, a device's photo as any other row: each has its own x, with Undo.
            endScan(camera.id);
            onBack();
          }}
        />
      )}
      {listed.length > 0 && (
        <ul
          className="border-base-300 divide-base-300 bg-base-100 rounded-box divide-y overflow-hidden border"
          aria-label={t("jot.lines")}
          data-quick-lines=""
        >
          {listed.map(({ line, device }) =>
            device ? (
              <li key={`device-${device.id}`} data-quick-line="device" data-quick-device={device.id}>
                {device.gone ? (
                  <ScanRowGone said={device.gone.said} onUndo={device.gone.onUndo} />
                ) : (
                  <KeptRow
                    lead={deviceLead(device)}
                    name={device.name}
                    under={device.under}
                    doubt={device.doubt}
                    onOpen={() => door.onCheck()}
                    remove={{ label: t("jot.remove", { name: device.name }), onPress: device.onRemove }}
                  />
                )}
              </li>
            ) : (
              line && (
                <QuickEntryLine
                  key={line.id}
                  line={line}
                  busy={busy.includes(line.id)}
                  failed={
                    failed && failed.id === line.id && checking?.id !== line.id ? failed.why : undefined
                  }
                  onOpen={() => void check(line, null)}
                  onReadNote={() =>
                    startScan(group.id, userId, { text: line.found?.text ?? "" }, { saved: true })
                  }
                />
              )
            ),
          )}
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
      {choosing && (
        <ScanDialog
          titleId={choosingId}
          modal
          ownFocus
          data-paper-choose=""
          onCancel={() => setChoosing(null)}
        >
          <div className="space-y-4 p-4">
            <div className="space-y-1">
              <h2 id={choosingId} className="text-lg font-semibold">
                {t("paper.pickTitle")}
              </h2>
              <p className="text-muted text-sm">{t("paper.pickLead")}</p>
            </div>
            <PaperFiles
              undoHere={fileSaid}
              files={choosing}
              onChange={(next) => setChoosing((now) => next(now ?? []))}
            />
            <div className="flex justify-end gap-2">
              <Button onClick={() => setChoosing(null)}>{t("cancel")}</Button>
              <Button
                variant="primary"
                disabled={!choosing.length}
                data-paper-read=""
                onClick={() => readChosen(choosing)}
              >
                {t("paper.read")}
              </Button>
            </div>
          </div>
        </ScanDialog>
      )}
      {review && checking.kind === "note" && (
        <QuickEntryNote
          key={review.key}
          line={inCheck}
          ways={waysOf(inCheck)}
          busy={busy.includes(inCheck.id)}
          papers={papers}
          failed={failed?.id === inCheck.id ? failed.why : undefined}
          step={review.step}
          named={namedLine(inCheck) ? 0 : (namedIn(inCheck)?.count ?? 0)}
          onReadAs={(as) => void readOver(inCheck, as)}
          onAdd={() => addNote(inCheck)}
          onList={() => {
            setChecking(null);
            setWalk(null);
            checkNamed(inCheck);
          }}
          onSkip={review.onSkip}
          onCancel={leave}
        />
      )}
      {review && checking.kind === "medicationLabel" && (
        <MedicationLabelCheck
          {...review}
          key={review.key}
          kept={kept()}
          scanned={checking.scanned}
          pictures={checking.pictures}
          current={checking.current}
          providers={checking.providers}
          onRetake={canScan ? (row) => setRetaking({ row }) : undefined}
          onMore={(checked) => void more(checking.id, checked)}
          undoStays={checkIsAsked}
          onDoseSheet={(medicationId, left) => void toDoseSheet(checking.id, medicationId, left !== null)}
        />
      )}
      {retaking && checking?.kind === "medicationLabel" && (
        <RetakeScan
          reader={readers.label}
          panel={checking.scanned.panel ?? "supplement"}
          first={!checking.pictures?.length}
          onCancel={() => setRetaking(null)}
          onTaken={({ readings, pictures }) => {
            const photo = readings.find(({ kind }) => kind === checking.kind);
            if (photo?.rows !== "one") return setRetaking(null);
            const row = retaking.row as ReviewRow<CheckField>;
            const { scanned, row: now } = retakenLabel(
              checking.scanned,
              photo.draft as ScannedMedication,
              row,
              checking.providers,
            );
            keepRetaken(checking.id, { ...photo, draft: scanned }, pictures, now);
            setChecking({ ...checking, scanned, pictures });
            setRetaking(null);
            setRetakes((n) => n + 1);
          }}
        />
      )}
      {/* store-build: */}
      {retaking && checking?.kind === "nutritionLabel" && (
        <RetakeScan
          reader={nutritionReader}
          panel="nutrition"
          first={!checking.found?.pictures?.length}
          onCancel={() => setRetaking(null)}
          onTaken={({ readings, pictures }) => {
            const photo = readings.find(({ kind }) => kind === checking.kind);
            if (photo?.rows !== "one") return setRetaking(null);
            const row = retaking.row as ReviewRow<FoodField>;
            const { scanned, row: now } = retakenFood(checking.scanned, photo.draft as ScannedNutrition, row);
            keepRetaken(checking.id, { ...photo, draft: scanned }, pictures, now);
            setChecking({ ...checking, scanned, found: checking.found && { ...checking.found, pictures } });
            setRetaking(null);
            setRetakes((n) => n + 1);
          }}
        />
      )}
      {review && checking.kind === "nutritionLabel" && (
        <NutritionLabelCheck
          {...review}
          key={review.key}
          kept={kept()}
          scanned={checking.scanned}
          pictures={checking.found?.pictures}
          front={checking.found?.front}
          onRetake={canScan ? (row) => setRetaking({ row }) : undefined}
        />
      )}
      {/* store-build end */}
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
      {review && checking.kind === "paperwork" && (
        <PaperReview
          key={review.key}
          checked={checking.checked}
          readers={readers}
          passes={passes}
          step={review.step}
          shown={review.shown}
          keptRows={kept()}
          keptReread={!!inCheck.reread}
          keptHead={inCheck.paper}
          keep={({ rows, head, checked: { files, read, pages }, reread }, over) => {
            const still = firstStill(files.map(({ file }) => file));
            keepPaper(
              checking.id,
              { rows, paper: head, files, reread },
              paperFound(still, read?.rows ?? [], pages),
              over,
            );
          }}
          mayLeave
          onSaved={next}
          onSkip={review.onSkip}
          onCancel={review.onCancel}
          readAs={review.readAs}
        />
      )}
      {review && checking.kind === "labResults" && (
        <LabReportReview
          {...review}
          key={review.key}
          kept={kept()}
          keptDay={inCheck.keptDay?.labResults}
          // The report's own file may be kept with what it makes: asked here, with the report in view.
          extra={
            canKeepPdf(inCheck) &&
            !onDemo() && (
              <>
                <KeepDocument
                  keep={!!inCheck.keepPdf}
                  pdf={!papers}
                  onChange={(keep) => tickPdf(inCheck.id, keep)}
                />
                {inCheck.keepPdf && <SearchFullLine />}
              </>
            )
          }
          listed={checking.listed}
          today={checking.today}
          save={(plan, left) =>
            addScannedLabs(getSync(), group.id, plan, {
              timeZone: checking.timeZone,
              today: checking.today,
              left,
              pdfs: { files: pdfsToKeep(inCheck), textOf },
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
