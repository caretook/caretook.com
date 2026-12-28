import type { Cued, DisplayKind, Reading, ScanCue, ScanLine, ScanText } from "@caretook/data/domain";
import type { CaptureFailure, StillText } from "~/lib/native/textCapture";
import type { StillRefusal } from "./readStill";
import type { LiveTurn } from "./liveReading";
import type { OneReader, PagesRead, ScanFound, ScanPicture, ScreenReader } from "./scanFound";

import {
  cueStep,
  deviceKindSaid,
  FEW_WORDS,
  forgetScanText,
  lettersApart,
  NOT_CUED,
  pastedText,
  readOn,
  saysDevice,
  scanLinesText,
  scanWords,
  whatIsIt,
} from "@caretook/data/domain";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { buzz, holdCapture } from "~/lib/native/textCapture";
import { errorKind } from "./barcode";
import { ofDevice } from "./devicePhoto";
import { liveReading, READ_EVERY_MS, viewAlone } from "./liveReading";
import { forOne, hasText, pagesOf, readingsOf, stillFrom } from "./readStill";
import { isOne } from "./scanFound";
import { sortScan } from "./sortScan";
import { useCapture } from "./useCapture";

/** The quicker, rougher live reading. */
const LIVE_FAST = false;
/** Every so many readings, the camera's text is weighed for what it is. */
const WEIGH_EVERY = 3;

type FileNote =
  | StillRefusal
  /** A paste past what is read at once: read in part, its unread end might change what the rest says. */
  | { kind: "tooLong" }
  /** `pages`: what of the file wasn't read, which may be where it is. */
  | { kind: "nothing"; pages?: PagesRead }
  | ({ kind: "pages" } & PagesRead);
/** What the screen says: how far it is, or what went wrong. */
export type ScanNote =
  | FileNote
  | { kind: "starting" | "looking" | "readingFile" | "sorting" | "waiting" }
  /** A still is held until what the readers read with is here. */
  | { kind: "loading" }
  /**
   * `cue`: what a live scan says of how far it is, `lacks` the fields it still looks for; a photo's or a PDF's
   * record never has one.
   */
  | { kind: "read"; count: number; cue?: ScanCue; lacks?: readonly string[] }
  | { kind: "stopped"; why: CaptureFailure };

const NO_PAUSE = { since: 0, stood: 0, missed: null };

/** With next to nothing in view for this long, the last thing scanned has gone: what comes next is new. */
const CLEAR_MS = 1500;
/**
 * With words in view for this long and nothing that says they are the last thing scanned, they are read: a scan
 * never waits without end on a value that tells (a second bottle of one medicine, its number turned away).
 */
const OPEN_MS = 2000;
/** What is in view must read as another record this long before it is one: a misreading passes sooner. */
const OTHER_MS = 800;
/** The same by a name read with a mark, or on no list. */
const OTHER_NAME_MS = 2000;
/** Beside the last thing scanned the reading starts anew this often, by the time words are in view, so it never holds more than two of these. */
const BESIDE_MS = 1500;
/** This many of a label's fields read say it is a label. */
const LABEL_FIELDS = 2;
/**
 * What the camera may be shown: a label it follows, a page a photo reads, or a device's screen, whose photo is
 * another reader's (`takesPicture`): named by the person, or by the words a device prints round its screen
 * (`saysDevice`), which are no label's (B-4036, B-4038).
 */
export type ScanKind = "label" | "page" | "device";
/**
 * With words in view for this long and nothing that places them (no label's fields, no page), the person is
 * shown the kinds to pick from: the app can't tell.
 */
const UNPLACED_MS = 4000;
const codeOf = ({ kind, value }: ScanText["barcodes"][number]) => `${kind} ${value}`;

/**
 * What the scan before this one read, kept out of this one ("Done, scan another"): its barcodes, and the values
 * that say which record it was. It is judged by those, never by words in common: two bottles of one pharmacy
 * share most of theirs.
 */
type Last = {
  barcodes: Set<string>;
  record: Words["values"];
  /** Since when next to nothing is in view, and since when words are: by the clock, not the scan's own. */
  clearSince: number | null;
  wordsSince: number | null;
  /** Nothing told in time, so what is in view shows: it is still wiped if it turns out to be the last one. */
  open: boolean;
  /** Since when the view by itself has read as another record, and by a name alone that isn't sure. */
  otherSince: number | null;
  otherNameSince: number | null;
  /** How long words have been in view since the reading last started anew, and the moment that was last told. */
  held: number;
  heldAt: number | null;
};
const alike = (a: string | undefined, b: string | undefined) =>
  a?.trim().toLowerCase() === b?.trim().toLowerCase();
/**
 * Whether a reading is of the record before it: `same` by a value that says which record it is, `new` by one
 * that differs or by a name or strength that does, and null while nothing read yet tells.
 */
const against = (
  fields: readonly { key: string; tells?: true; marks?: true }[],
  was: Words["values"],
  next: Words["values"],
): "same" | "new" | null => {
  const both = (flag: "tells" | "marks") =>
    fields.filter((field) => field[flag] && was[field.key] && next[field.key]);
  const told = both("tells");
  if (told.some(({ key }) => alike(next[key], was[key]))) return "same";
  if (told.length) return "new";
  return both("marks").some(({ key }) => !alike(next[key], was[key])) ? "new" : null;
};

/**
 * What the band says of a target's one turn: turn it, what its one ask is for, or that it is over, with all the
 * record needs in hand (`enough`) or not (`ready`: Done all the same).
 */
const turnCue = (
  { phase, asks }: LiveTurn<string>,
  { values }: Words,
  vital: readonly string[],
  was: ScanCue | null,
): { cued: null; shows: ScanCue | null; stops: boolean; lacks: string[] } => {
  const shows: ScanCue | null =
    phase === "asking"
      ? "missing"
      : phase === "decided"
        ? vital.every((key) => values[key] !== undefined)
          ? "enough"
          : "ready"
        : Object.keys(values).length
          ? "turn"
          : null;
  return { cued: null, shows, stops: phase !== "turning" && shows !== was, lacks: asks.slice(0, 1) };
};

/** Letters alone, to tell a name cut or misread by a letter or two from another one. */
const lettersOf = (value: string) => value.toLowerCase().replace(/[^\p{L}]/gu, "");
/**
 * What the view by itself (`viewAlone`) says of the record before it: `same` by its very number; `new` by a number,
 * name or strength read with no mark that differs; `other` by a name read with a mark, or on no list, that is not
 * the last one's cut or misread. Else null: a strength the same says nothing.
 */
const inViewAgainst = (
  fields: readonly { key: string; tells?: true; marks?: true; unsureShows?: string }[],
  was: Words["values"],
  { values, unsure, doubt = [] }: Words,
): "same" | "new" | "other" | null => {
  if (against(fields, was, values) === "same") return "same";
  const clear = Object.fromEntries(
    Object.entries(values).filter(([key]) => !unsure.includes(key) && !doubt.includes(key)),
  );
  if (against(fields, was, clear) === "new") return "new";
  const named = fields.find((field) => field.marks && field.unsureShows);
  const [said, had] = [
    named && (values[named.key] ?? values[named.unsureShows!]),
    named && was[named.key],
  ].map((value) => lettersOf(value ?? "")) as [string, string];
  if (said.length < 3 || !had || clear[named!.key]) return null;
  return had.includes(said) || said.includes(had) || lettersApart(said, had, 2) <= 2 ? null : "other";
};

type Phase = "live" | "readingFile" | "file" | "sorting";
type Words = Reading<string>;
const NOTHING: Words = { values: {}, unsure: [] };

/**
 * One scan: the camera, or a photo or PDF in its place, read by `readers` until `finish`. The camera follows the
 * first reader of one record, if there is one; a page of rows is read from a still only, and handed over as soon
 * as it is read. The text is in memory only, and goes when the scan ends, starts over or the app is left.
 * `ready`: whether the camera may start. `takesWords`: text that no reader finds its kind in is handed over
 * too, as words alone. `canCapture`: the phone can scan; where it can't (the website), there is no camera and
 * no file, only pasted text, and leaving the page clears nothing, as in any form there. `loading`: what the
 * readers read with (the long list of medicine names) is still on its way: a still waits for it, unread.
 * `onAnother`: the place takes one scan after another: `finish(true)` hands a scan over there and starts the next
 * with the camera still on. A page read from a still is handed over at once and the camera runs on; with no camera
 * to go back to, it waits for that choice (`taken`).
 * `takesPhoto`: the place reads photos itself, behind the camera: each is handed over as it was taken, unread, and
 * the camera runs on (B-4041). Not with a label in hand: a photo then is that label's, and is read here.
 * `takesPicture`: the place reads devices' screens too, from the picture itself: a photo with next to no words
 * that no reader takes, or any photo once the person said it is a device, is handed there as it came (whole:
 * the phone's own camera shows no outline to cut by), and the camera runs on.
 */
export function useScan<Kind extends string>({
  readers,
  ready,
  takesWords = false,
  canCapture = true,
  loading = false,
  onDone,
  onAnother,
  takesPhoto,
  takesPicture,
  light,
}: {
  readers: readonly ScreenReader<Kind>[];
  ready: boolean;
  takesWords?: boolean;
  canCapture?: boolean;
  loading?: boolean;
  onDone: (found: ScanFound<Kind>) => void;
  onAnother?: (found: ScanFound<Kind>) => void;
  /** `taken`: with the camera just now, not chosen from the phone's files. */
  takesPhoto?: (picture: Blob, taken: boolean) => void;
  /** `seen`: the device its own words name, in the photo or in view at the tap (a cuff's SYSTOLIC). */
  takesPicture?: (picture: Blob, seen?: DisplayKind | null) => void;
  /** Whether the phone's light is wanted, asked as the camera starts. */
  light?: () => boolean;
}) {
  const followed = (canCapture && readers.find(isOne)) || null;
  const [phase, setPhase] = useState<Phase>(followed ? "live" : "file");
  /** The reader whose fields show: the camera's, or the one a file's text is most. */
  const [shown, setShown] = useState<OneReader<Kind> | null>(followed);
  const [reading, setReading] = useState(NOTHING);
  const [lines, setLines] = useState<readonly ScanLine[]>([]);
  const [fileNote, setFileNote] = useState<FileNote | null>(null);
  const [stopped, setStopped] = useState<CaptureFailure | null>(null);
  /**
   * What the camera sees looks like a whole page, which a photo reads and the moving camera doesn't. `asked`: the
   * person is asked, and nothing is read meanwhile; `kept`: they went on scanning, and aren't asked again in this scan.
   */
  const [page, setPage] = useState<"asked" | "kept" | null>(null);
  /**
   * Where the camera may see a label or a page: which it is. Nobody knows at first, and no field shows until
   * one is known. The scan says by itself; a person's own say (`byHand`) holds until Start over or the next scan.
   */
  const sorts = !!followed && (readers.some((reader) => !isOne(reader)) || !!takesPicture);
  const [kind, setKind] = useState<{ is: ScanKind; byHand: boolean } | null>(null);
  /** Since when a device the scan itself saw is out of view with other words in it, by the scan's clock. */
  const deviceGone = useRef<number | null>(null);
  /** Since when words are in view with no kind known, by the scan's clock; and whether that is too long. */
  const wordsFrom = useRef<number | null>(null);
  const [unplaced, setUnplaced] = useState(false);
  /**
   * While that question stands, the scan's own clock does too (`stood`, so far), or what was in view would count
   * as seen all that time; and the camera, which says only what changed, has its last word kept (`missed`).
   */
  const pause = useRef<{ since: number; stood: number; missed: ScanText | null }>(NO_PAUSE);
  /**
   * The scan said there is enough, and reads no more: what shows is what Done hands over, and
   * nothing seen later changes it. The clock stands as for the page's question; "Keep scanning" reads on.
   */
  const [resting, setResting] = useState(false);
  /**
   * Whether the phone's camera is held, as it is now: a tick, or a hand-over that began before the scan said to
   * stop, runs between renders, and one that went by `resting` left the camera held with nothing to free it
   * (B-3834: "it jammed up after 5 readings and wouldn't scan anymore").
   */
  const atRest = useRef(false);
  const rest = (on: boolean) => {
    const was = atRest.current;
    atRest.current = on;
    setResting(on);
    if (was !== on) void holdCapture(on);
  };
  /** What the camera last said is in view: it says only what changed. */
  const view = useRef<ScanText | null>(null);
  /** Beside the last thing scanned (`last`): the reading that takes over from `live` next, younger by `BESIDE_MS`. */
  const younger = useRef<ReturnType<typeof liveReading<string>> | null>(null);
  const see = (text: ScanText) => {
    live.current.see(text, now());
    younger.current?.see(text, now());
  };
  const now = () => performance.now() - pause.current.stood;
  /** A file's record shows, for Done to hand over. */
  const [hasFile, setHasFile] = useState(false);
  const live = useRef(liveReading<string>(followed?.target.knowsWord));
  const file = useRef<{ text: StillText; matches: ScreenReader<Kind>[]; photo: boolean } | null>(null);
  /** The file a still was read from, when one was picked. */
  const source = useRef<File | null>(null);
  /** The photo a still was read from, for whoever reads the picture itself. */
  const shot = useRef<Blob | null>(null);
  /** That photo as it was read, handed over with what it gave for the check to cut its rows from. */
  const pictures = useRef<readonly ScanPicture[]>([]);
  const ticks = useRef(0);
  const [cue, setCue] = useState<ScanCue | null>(null);
  const [lacks, setLacks] = useState<readonly string[]>([]);

  const cued = useRef<Cued>(NOT_CUED);
  /** What the band last said of a target's one turn: a buzz comes with its ask, and with its end. */
  const turnSaid = useRef<ScanCue | null>(null);
  /**
   * A still's text on its way to the readers. It goes through a render, never straight from the call that read
   * the file: that call began before the readers it would use were the ones there are now, and it waits here
   * while `loading`.
   */
  const held = useRef<{ text: StillText; photo: boolean } | null>(null);
  const [holding, setHolding] = useState(false);
  const [starts, setStarts] = useState(0);
  /** Rises when what is under way no longer counts. */
  const turn = useRef(0);
  /** The scan before this one, whose words are not read again as a new one's. */
  const last = useRef<Last | null>(null);
  /** The camera still sees the last thing scanned, or nothing yet: it waits for the next. */
  const [next, setNext] = useState(false);
  /** "Done, scan another" is on its way: the camera stays on while the scan is handed over. */
  const [staying, setStaying] = useState(false);
  /** With no camera to go back to: a page read from a still, waiting for Done or "Done, scan another". */
  const [taken, setTaken] = useState(false);

  const forget = () => {
    turn.current++;
    live.current = liveReading<string>(followed?.target.knowsWord);
    younger.current = null;
    file.current = null;
    source.current = null;
    shot.current = null;
    pictures.current = [];
    held.current = null;
    setHolding(false);
    ticks.current = 0;
    cued.current = NOT_CUED;
    turnSaid.current = null;
    setCue(null);
    setReading(NOTHING);
    setLines([]);
    setFileNote(null);
    setPage(null);
    wordsFrom.current = null;
    setUnplaced(false);
    rest(false);
    view.current = null;
    pause.current = NO_PAUSE;
    setHasFile(false);
    setTaken(false);
    setShown(followed);
  };

  /** A reading from nothing but what is in view now: what was gathered before is no part of it. */
  const clean = () => {
    live.current = liveReading<string>(followed?.target.knowsWord);
    younger.current = null;
    if (last.current) Object.assign(last.current, { held: 0, heldAt: null });
    ticks.current = 0;
    cued.current = NOT_CUED;
    turnSaid.current = null;
    setCue(null);
    setReading(NOTHING);
    wordsFrom.current = null;
    setUnplaced(false);
    if (view.current) see(view.current);
  };
  /** The same thing as the last scan is in view: nothing of it is read, and what comes next starts clean. */
  const sameAgain = () => {
    const was = last.current;
    if (!was) return;
    was.open = false;
    // Seen this moment, it has not gone, and is no new thing: both clocks count from here.
    if (was.wordsSince !== null) was.wordsSince = performance.now();
    if (was.clearSince !== null) was.clearSince = performance.now();
    clean();
    setNext(true);
  };
  /**
   * Whatever is in view from here on is the next one. What was gathered while nobody knew whose it was is not
   * read into it: the last bottle, still in view a moment, would lend the next one its directions.
   */
  const nextOne = () => {
    last.current = null;
    setNext(false);
    clean();
  };

  const { windowRef, state } = useCapture({
    on: ready && (phase === "live" || staying) && !stopped && !!followed,
    again: starts,
    fast: LIVE_FAST,
    light,
    onText: (seen) => {
      // Between two scans nothing in view is either's.
      if (atRest.current || phase !== "live") return;
      const was = last.current;
      // The last one's barcode is never the next one's.
      const text = was
        ? { ...seen, barcodes: seen.barcodes.filter((code) => !was.barcodes.has(codeOf(code))) }
        : seen;
      view.current = text;
      if (was) {
        // Since when there is next to nothing in view, or words: the tick judges both by the clock, since an
        // emptied view is said once and never again.
        const at = performance.now();
        const few = scanWords(seen).length < FEW_WORDS;
        const emptied = was.clearSince !== null && at - was.clearSince >= CLEAR_MS;
        was.clearSince = few ? (was.clearSince ?? at) : null;
        was.wordsSince = few ? null : (was.wordsSince ?? at);
        // Anything with a barcode the last one didn't have is new.
        if (text.barcodes.length) {
          nextOne();
          return setLines(text.lines);
        }
        // Shown though nothing told whose it was, and then taken away: what comes now takes nothing over from it.
        if (was.open && emptied && !few) {
          clean();
          return setLines(text.lines);
        }
      }
      if (page === "asked") return void (pause.current = { ...pause.current, missed: text });
      see(text);
      setLines(text.lines);
    },
    onEnded: (why) => {
      // The camera is gone, and its hold with it: asked to run on, it would answer that it can't, and the page
      // would hear that of the next one.
      atRest.current = false;
      forget();
      setStaying(false);
      if (phase === "sorting") setPhase("live");
      // Left: it starts again by itself as the app comes back, and there is nothing to say.
      if (why !== "left") setStopped(why);
    },
    // A lock or a call may end it as a camera that failed, a moment before the app is left.
    onBack: () => setStopped((was) => (was === "left" ? was : null)),
  });
  const failed = stopped ?? (typeof state === "object" ? state.failed : null);

  const tick = useEffectEvent(() => {
    // Nor while a scan is handed over: a word to stop then would hold the camera the next scan needs.
    if (!followed || phase !== "live" || page === "asked" || atRest.current) return;
    // A page or a device by the person's own say: the camera reads nothing of it, a photo does, and no box
    // stands over words nobody reads.
    if (sorts && kind?.byHand && kind.is !== "label") return setLines((now) => (now.length ? [] : now));
    const at = now();
    // A device's own words in view (a cuff's SYSTOLIC, an oximeter's %SpO2): it is a device, said at once, and
    // nothing of it is read as a label's. It holds while they show, and goes once other words have stood in
    // view without them for a while: an empty or blurred view is the same device, moved.
    if (sorts && takesPicture && !kind?.byHand) {
      const seen = !!view.current && saysDevice(view.current);
      // A printed page names them too (a visit summary's "Pulse", "mmHg"): where a page's reader takes what is
      // in view it is that page, asked about below as any page is, and never a device by its words.
      const paged = () => {
        // By what is in view this moment: what was gathered counts only once read, and a read here would count twice.
        const most = view.current ? whatIsIt(view.current, readers)[0] : undefined;
        return !!most && !isOne(most);
      };
      if (seen && kind?.is !== "device" && !(kind?.is === "label" && reading.values.name) && !paged()) {
        deviceGone.current = null;
        clean();
        setKind({ is: "device", byHand: false });
        return setLines((now) => (now.length ? [] : now));
      }
      if (kind?.is === "device") {
        // Taken for a device before a page's reader could say (what it reads with was on its way): a page now.
        if (!(ticks.current++ % WEIGH_EVERY) && paged()) {
          deviceGone.current = null;
          return setKind(null);
        }
        const others = !seen && !!view.current && scanWords(view.current).length >= FEW_WORDS;
        deviceGone.current = others ? (deviceGone.current ?? at) : null;
        if (deviceGone.current === null || at - deviceGone.current < CLEAR_MS)
          return setLines((now) => (now.length ? [] : now));
        deviceGone.current = null;
        setKind(null);
        return clean();
      }
    }
    // Where the scan sorts what it sees, a value or two of a page starts no turn's clock.
    const known = !sorts || !!kind || Object.keys(reading.values).length >= LABEL_FIELDS;
    const next = live.current.read(followed.target, at, known);
    const isPage = () => {
      const most = whatIsIt(live.current.text(), readers)[0];
      return !!most && !isOne(most);
    };
    // After "Done, scan another": the last thing scanned, by a value that says which record it is, is never read
    // again; what reads as another starts clean, from the next tick; and until something tells, nothing shows,
    // for a moment only (`OPEN_MS`).
    const was = last.current;
    if (was) {
      const clock = performance.now();
      const verdict = against(followed.target.fields, was.record, next.values);
      // What was gathered may be the last one's, and outweigh the next one's for long: the view alone tells.
      const alone = view.current
        ? inViewAgainst(followed.target.fields, was.record, viewAlone(followed.target, view.current))
        : null;
      // Known for the last one, it is never gone: its number alone in view is few words, and is still it.
      if (verdict === "same" || alone === "same") return sameAgain();
      was.otherSince = alone === "new" ? (was.otherSince ?? clock) : null;
      was.otherNameSince = alone === "new" || alone === "other" ? (was.otherNameSince ?? clock) : null;
      if (was.otherSince !== null && clock - was.otherSince >= OTHER_MS) return nextOne();
      if (was.otherNameSince !== null && clock - was.otherNameSince >= OTHER_NAME_MS) return nextOne();
      // Next to nothing in view for a while: the last one has gone, and whatever comes is new.
      if (!was.open && was.clearSince !== null && clock - was.clearSince >= CLEAR_MS) return nextOne();
      if (!followed.target.turn && verdict === "new") return nextOne();
      if (!was.open) {
        if (was.wordsSince === null || clock - was.wordsSince < OPEN_MS) return;
        was.open = true;
        setNext(false);
        // What was seen while nothing showed only told whose it was: none of it is read.
        if (followed.target.turn) return clean();
      }
      // Nobody knows yet whose this is. It shows, for Done, and is never over: it holds what the last moments
      // showed and nothing older, so no value of the last one stands once it has left the view.
      if (followed.target.turn) {
        const words = !!view.current && scanWords(view.current).length > 0;
        if (words && was.heldAt !== null) was.held += clock - was.heldAt;
        was.heldAt = words ? clock : null;
        if (was.held >= BESIDE_MS || !younger.current) {
          if (younger.current) live.current = younger.current;
          younger.current = liveReading<string>(followed.target.knowsWord);
          if (view.current) younger.current.see(view.current, now());
          was.held = 0;
        }
      }
    }
    const beside = !!was && !!followed.target.turn;
    // While it turns a value is only its best guess so far, none ticked: what is sure is said at the end. What was
    // sure as they went on scanning keeps its tick.
    const { phase: turns, stands = [] } = live.current.turn() ?? {};
    const shows =
      turns === "turning" || beside
        ? { ...next, doubt: Object.keys(next.values).filter((key) => beside || !stands.includes(key)) }
        : next;
    setReading((was) => (JSON.stringify(was) === JSON.stringify(shows) ? was : shows));
    // No word, and no stop, over a reading nobody sees: its fields show only once it is known for a label.
    const unseen = sorts && !kind && Object.keys(next.values).length < LABEL_FIELDS;
    const seen = view.current ? scanWords(view.current) : [];
    // Words in view: a picture blurred or moving shows next to none, and says nothing of what is still to come.
    const inView = seen.length >= FEW_WORDS;
    // Words stand in view and nothing says what they are: after a while the kinds are offered.
    if (sorts && !kind) {
      wordsFrom.current = inView ? (wordsFrom.current ?? at) : null;
      if (wordsFrom.current !== null && at - wordsFrom.current >= UNPLACED_MS) setUnplaced(true);
    }
    const turning = live.current.turn();
    const step = beside
      ? {
          cued: null,
          shows: Object.keys(next.values).length ? ("turn" as const) : null,
          stops: false,
          lacks: [],
        }
      : turning
        ? turnCue(turning, next, followed.target.turn?.vital ?? [], turnSaid.current)
        : unseen
          ? null
          : cueStep(followed.target.fields, next, cued.current, at, seen);
    if (step) {
      if (step.cued) cued.current = step.cued;
      else turnSaid.current = step.shows;
      if (step.stops) void buzz();
      setCue(step.shows);
      setLacks((was) => (was.join() === step.lacks.join() ? was : step.lacks));
    }
    // A turn that is over, unless what was read is a page: that is asked about below, as at any moment.
    const over = !beside && turning?.phase === "decided" && (page || kind?.byHand || !isPage());
    if (over && sorts && !kind) setKind({ is: "label", byHand: false });
    if (turning ? over : step?.shows === "enough") {
      // It stops only here, with all it looks for read and sure. With something empty or in doubt it says so and
      // reads on: whatever comes into view goes in by itself, and a longer look leaves most sure values as they are.
      rest(true);
      pause.current = { ...pause.current, since: performance.now(), missed: null };
      return;
    }
    // Two of its fields read: a label, surely enough to show them. It never goes dark again by itself.
    if (sorts && !kind && Object.keys(next.values).length >= LABEL_FIELDS)
      setKind({ is: "label", byHand: false });
    if (page || kind?.byHand || (turning?.phase !== "decided" && ticks.current++ % WEIGH_EVERY)) return;
    const most = whatIsIt(live.current.text(), readers)[0];
    if (!most) return;
    if (isOne(most)) return void (sorts && !kind && setKind({ is: "label", byHand: false }));
    if (sorts) setKind({ is: "page", byHand: false });
    setPage("asked");
    pause.current = { ...pause.current, since: performance.now(), missed: null };
  });
  useEffect(() => {
    if (state !== "running") return;
    const timer = setInterval(tick, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);

  // The live camera ends by itself; a file's text and a pass under way have only this.
  const leave = useEffectEvent(() => {
    if (!canCapture) return;
    if (phase === "live" || (phase === "file" && !hasFile && !fileNote && !holding)) return;
    forget();
    setStaying(false);
    setPhase(followed ? "live" : "file");
    // With the camera to come back to, it runs again and says enough; with none on show, words must.
    if (!followed || !ready) setStopped("left");
  });
  useEffect(() => {
    // Leaving the app: the answers kept by scanned text go at once, whatever the scan does next.
    const hidden = () => document.visibilityState === "hidden" && (forgetScanText(), leave());
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  useEffect(() => () => void turn.current++, []);
  // The scan's screen is gone: so is every text it read, wherever an answer was kept by it.
  useEffect(() => forgetScanText, []);

  /**
   * Hands a scan over. `again`: to the place that takes one after another, and the next starts here with the camera
   * still on and nothing of this one (`seen`, `record`) read into it.
   */
  const hand = (
    found: ScanFound<Kind>,
    again?: { seen: Pick<ScanText, "lines" | "barcodes">; record: Words["values"] },
  ) => {
    forget();
    setStaying(false);
    // Between scans nobody knows what comes: neither kind is lit.
    setKind(null);
    if (!again || !onAnother) return onDone(found);
    // A record with nothing that tells it apart (a page's rows) holds nothing back.
    const tellable = followed?.target.fields.some(
      (field) => (field.tells || field.marks) && again.record[field.key],
    );
    last.current = tellable
      ? {
          barcodes: new Set(again.seen.barcodes.map(codeOf)),
          record: again.record,
          clearSince: null,
          wordsSince: null,
          open: false,
          otherSince: null,
          otherNameSince: null,
          held: 0,
          heldAt: null,
        }
      : null;
    setStopped(null);
    setPhase(followed ? "live" : "file");
    setNext(!!last.current);
    onAnother(found);
  };

  /** A photo is on its way to another reader: nothing of it is left here, and the camera runs on. */
  const runOn = () => {
    forget();
    // What the camera took it for before is no part of the next: only the person's own say stays.
    setKind((now) => (now?.byHand ? now : null));
    setStopped(null);
    setPhase(followed ? "live" : "file");
  };

  /**
   * A still's text, from a photo, a PDF or a paste: weighed, then shown as a record or handed over as rows.
   * `photo`: it is a picture's, whose edge may have cut a label's rows.
   */
  const readText = async (text: StillText, photo = false) => {
    const mine = turn.current;
    setPhase("file");
    // A photo nothing places is a device's, where the place reads those: it goes there, and the camera runs on.
    const picture = photo ? shot.current : null;
    const toDevice = () => {
      const seen = deviceKindSaid(text);
      runOn();
      takesPicture?.(picture!, seen);
    };
    const mayBeDevice = !!picture && !!takesPicture;
    if (!hasText({ text, photo })) return mayBeDevice ? toDevice() : setFileNote({ kind: "noWords" });
    const matches = whatIsIt(text, readers);
    const pages = pagesOf(text);
    const most = matches[0];
    if (mayBeDevice && ofDevice({ text, photo }, readers, matches)) return toDevice();
    // A barcode nothing here knows, and no words beside it: there is nothing to hand over.
    if (!most && !text.lines.length) return setFileNote({ kind: "noWords" });
    if (!most && !takesWords) return setFileNote({ kind: "nothing", ...(pages && { pages }) });
    // Where one scan follows another, a still that only may be a label (a note that names a medicine) is kept
    // as a page is: shown read as a label, field by field, it would look sure.
    const text1 = most && isOne(most) && onAnother ? forOne(most, { text, photo }) : null;
    const unsure =
      !!most &&
      isOne(most) &&
      !!text1 &&
      !!(most.target.toDraft(most.target.read(text1), text1) as { maybe?: true }).maybe;
    if (!most || !isOne(most) || unsure) {
      setPhase("sorting");
      const readings = await readingsOf({ text, photo }, matches);
      if (mine !== turn.current) return;
      const found = {
        text: scanLinesText(text),
        readings,
        still: { text, photo },
        ...(pictures.current.length > 0 && { pictures: pictures.current }),
        ...(pages && { pages }),
        ...(source.current && { file: source.current }),
      };
      if (!onAnother) return hand(found);
      // Where one scan follows another it is kept at once and the camera runs on for the next (B-4041: "We should
      // just start scanning again"). With no camera the screen says what was read until the person says which way on.
      hand(found, { seen: text, record: {} });
      if (followed) return setKind(kind?.byHand && kind.is === "page" ? kind : null);
      return setTaken(true);
    }
    file.current = { text, matches, photo };
    setHasFile(true);
    setShown(most);
    setReading(most.target.read(forOne(most, { text, photo })));
    if (pages) setFileNote({ kind: "pages", ...pages });
  };

  /** Hands a still's text to the readers there are once nothing they read with is on its way. */
  const park = (text: StillText, photo = false) => {
    held.current = { text, photo };
    setPhase("file");
    setHolding(true);
  };
  const resume = useEffectEvent(() => {
    const waiting = held.current;
    held.current = null;
    setHolding(false);
    if (!waiting) return;
    const mine = turn.current;
    // A reader that fails says so: the screen never stays at "reading" for a fault in the rules.
    void readText(waiting.text, waiting.photo).catch((error: unknown) => {
      // The screen says the same of a bad file: only this tells a fault in the rules from one.
      console.warn("Scan: reading a file failed", errorKind(error));
      if (mine !== turn.current) return;
      setPhase("file");
      setFileNote({ kind: "unreadable" });
    });
  });
  useEffect(() => {
    // After this render is done with: what it reads then sets the screen's state.
    if (holding && !loading) void Promise.resolve().then(resume);
  }, [holding, loading]);

  /** Pasted text, read as a still is. Nothing here reads the clipboard: the words are what the person put in the box. */
  const readPasted = (pasted: string) => {
    forget();
    setStopped(null);
    const { cut, ...text } = pastedText(pasted);
    if (cut) {
      setPhase("file");
      return setFileNote({ kind: "tooLong" });
    }
    park({ ...text, pages: 1, pagesRead: 1 });
  };

  /**
   * `live`: the picture is the running camera's own still, so the words in view are this picture's. `taken`: it was
   * taken just now, by that camera or the phone's own.
   */
  const readFile = async (
    picked: Blob,
    { live = false, taken = false }: { live?: boolean; taken?: boolean } = {},
  ) => {
    // A device by the person's own say: its picture is not read for words at all.
    if (kind?.is === "device" && takesPicture && picked.type.startsWith("image/")) {
      // The phone's own camera may have ended the live one meanwhile (Android pauses the app): on again.
      setStopped(null);
      // A picture chosen from the phone's photos is not what the camera sees: it names its own kind.
      return takesPicture(picked, live && view.current ? deviceKindSaid(view.current) : null);
    }
    // Got at once, and read behind the camera, which runs on. A label in hand is read on here: the photo is its.
    if (takesPhoto && followed && kind?.is !== "label" && picked.type.startsWith("image/")) {
      runOn();
      return takesPhoto(picked, taken);
    }
    forget();
    setStopped(null);
    setPhase("readingFile");
    const mine = turn.current;
    // Whatever fails on the way, the screen says so and stays as it is.
    const read = await stillFrom(picked, canCapture);
    if (mine !== turn.current) return;
    if (!("text" in read)) {
      setPhase("file");
      return setFileNote(read);
    }
    // A picked file goes with what it gave, for Jot to keep: never a picture just taken, nor one
    // the person says is a label.
    const keeps = !read.photo || (!live && !taken && kind?.is !== "label");
    source.current = picked instanceof File && keeps ? picked : null;
    shot.current = read.photo ? picked : null;
    pictures.current = read.picture ? [read.picture] : [];
    park(read.text, read.photo);
  };

  /**
   * Done: the record read so far, or the page a still gave. The moving camera never gives a page's rows.
   * `again`: "Done, scan another".
   */
  const finish = async (again = false) => {
    // A page's photo is kept already: the next one starts, the box the default one again.
    if (taken) return void (again && setTaken(false));
    if (!shown) return;
    setStaying(again && phase === "live");
    setPhase("sorting");
    const mine = turn.current;
    if (file.current) {
      const { text, matches, photo } = file.current;
      // A reader that fails says so, and the record read stays to try again: never left at "sorting".
      const readings = await readingsOf({ text, photo }, matches).catch((error: unknown) => {
        // Said, as above: the screen can't tell it from a bad file.
        console.warn("Scan: reading a file's record failed", errorKind(error));
        return null;
      });
      if (mine !== turn.current) return;
      if (!readings) {
        setPhase("file");
        return setFileNote({ kind: "unreadable" });
      }
      return hand(
        {
          text: scanLinesText(text),
          readings,
          still: { text, photo },
          ...(pictures.current.length > 0 && { pictures: pictures.current }),
          ...(source.current && { file: source.current }),
        },
        again ? { seen: text, record: {} } : undefined,
      );
    }
    const text = live.current.text();
    // The phone's model failing leaves what the rules read: that is the record as shown.
    const read = live.current.final();
    // Not told apart from the last one yet: it goes with the "?" the screen shows at every value.
    const beside = !!last.current && !!shown.target.turn;
    const record = await sortScan(shown.target, text, read).catch((error: unknown) => {
      // Said, not dropped: only a fault in the rules lands here, and nothing else would tell.
      console.warn("Scan: sorting the record failed; what the rules read stands", errorKind(error));
      return read;
    });
    if (mine !== turn.current) return;
    const sorted = beside ? { ...record, doubt: Object.keys(record.values) } : record;
    hand(
      {
        text: scanLinesText(text),
        readings: [
          {
            kind: shown.kind,
            rows: "one",
            draft: shown.target.toDraft(sorted, text, live.current.turn() ?? undefined),
          },
        ],
      },
      again ? { seen: text, record: sorted.values } : undefined,
    );
  };

  const fields = shown?.target.fields ?? [];
  const count = fields.filter(({ key, quiet }) => !quiet && reading.values[key] !== undefined).length;
  const note: ScanNote =
    phase === "readingFile" || phase === "sorting"
      ? { kind: phase }
      : holding
        ? { kind: loading ? "loading" : "readingFile" }
        : failed
          ? { kind: "stopped", why: failed }
          : (fileNote ??
            (count
              ? { kind: "read", count, ...(phase === "live" && state === "running" && cue && { cue, lacks }) }
              : !followed
                ? { kind: "waiting" }
                : { kind: phase === "live" && state !== "running" ? "starting" : "looking" }));

  return {
    windowRef,
    /** The camera shows: the lines it sees are `lines`. */
    running: phase === "live" && state === "running",
    /** The camera is the way in now, not a file. */
    live: phase === "live",
    /** Whether there is a camera to go back to. */
    hasCamera: !!followed,
    /** Where nothing can scan, a PDF's own text can still be read: on the website, and in an old phone's app. */
    pdfOnly: !canCapture,
    busy: phase === "readingFile" || phase === "sorting" || holding,
    lines,
    /** The reader whose fields show, with what it read. */
    shown,
    reading,
    /** Whether Done has a record to hand over: not while the person is asked about a page. */
    canFinish: taken || (!!shown && (phase === "file" ? hasFile : phase === "live" && page !== "asked")),
    /** A page a still gave, read and waiting for Done or "Done, scan another". */
    taken,
    /** The last thing scanned is still all the camera sees: it waits for the next one. */
    next: phase === "live" && state === "running" && next,
    /** The camera sees a whole page, and the person is asked whether to take a photo of it. */
    asksPhoto: phase === "live" && state === "running" && page === "asked",
    /** The scan said to stop and reads no more, its picture held. */
    resting: phase === "live" && state === "running" && resting,
    /** On with a scan that said to stop: it says so again only over something new, or after a while. */
    readOn: () => {
      const { since, stood } = pause.current;
      pause.current = { since: 0, stood: stood + performance.now() - since, missed: null };
      rest(false);
      // A bottle stays a bottle: they saw what it was read as and went on with it. Weighed anew, the words of
      // another side of it may look like a list's. So it is theirs, as if picked, until Start over or the next scan.
      if (sorts) setKind({ is: "label", byHand: true });
      // Its one turn is over, and the person wants another: it takes its own time, and nothing read is taken away.
      if (live.current.turn()) {
        live.current.goOn();
        turnSaid.current = null;
        return setCue("turn");
      }
      cued.current = readOn(cued.current, reading, now());
      setCue("turn");
    },
    note,
    readFile,
    readPasted,
    finish,
    /** Which it is, where the camera may see either: null while nobody knows; undefined where only one can be. */
    kind: sorts ? (kind?.is ?? null) : undefined,
    /** The scan itself saw a device, by its words: said so, with the photo as the way on. */
    seesDevice: sorts && kind?.is === "device" && !kind.byHand,
    /**
     * What is in view may be a device's lit screen: it is taken for one, its words say so (also where this phone
     * reads none), next to no words show (glare, digits alone), whatever was in view before, or a scan that tells
     * kinds apart hasn't placed it yet. Asked at the tap, for the words of that moment.
     */
    maybeDevice: () =>
      kind?.is === "device" ||
      (sorts && !kind) ||
      !view.current ||
      // A screen's own numbers ("128") are no words: beside its maker's name they made a view look like a label's.
      scanWords(view.current).filter((word) => !/\p{N}/u.test(word)).length < FEW_WORDS ||
      saysDevice(view.current),
    /** Words stand in view and nothing places them: the person is offered the kinds. */
    unplaced: sorts && !kind && unplaced,
    /** The person says which it is: the one tap that mends a wrong guess. */
    choose: (is: ScanKind) => {
      // The kind already shown, picked: it is the person's own now, and what was read of it stays.
      if (is === kind?.is) return void (kind.byHand || setKind({ is, byHand: true }));
      // A page seen by the scan itself, and the person says it is a label: on with the live scan, what it had
      // read kept, and what came meanwhile read too (the camera says only what changed, so nothing is forgotten).
      if (is === "label" && page === "asked") {
        const { since, stood, missed } = pause.current;
        pause.current = { since: 0, stood: stood + performance.now() - since, missed: null };
        setPage("kept");
        setKind({ is, byHand: true });
        if (!missed) return;
        see(missed);
        return setLines(missed.lines);
      }
      // Nothing placed the words in view, and the person says they are a label's: what was read of them stays.
      if (is === "label" && !kind) return setKind({ is, byHand: true });
      // What was gathered as the other kind is no part of this one: it starts clean, the camera left on, from
      // what is in view now (the camera says only what changed, and a thing held still would never be said again).
      const seen = view.current;
      forget();
      setKind({ is, byHand: true });
      view.current = seen;
      if (seen && is === "label") see(seen);
    },
    /** The band's way on where it holds back what is in view: it is read as the next one. */
    scanIt: nextOne,
    startOver: () => {
      // The camera says only what changed, so what a running one sees is read again from here. One held still
      // starts as a scan does and says all it sees: what it last said may be the thing before.
      const seen = phase === "live" && state === "running" && !atRest.current ? view.current : null;
      forget();
      view.current = seen;
      if (seen) {
        see(seen);
        setLines(seen.lines);
      }
      setKind(null);
      setStopped(null);
      setPhase(followed ? "live" : "file");
      // A camera that failed to start never ended, so nothing above changed: ask again all the same.
      if (typeof state === "object") setStarts((n) => n + 1);
    },
  };
}
