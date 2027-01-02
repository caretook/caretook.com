import type {
  Cued,
  DisplayKind,
  PanelKind,
  Reading,
  ScanBox,
  ScanCue,
  ScanLine,
  ScanText,
} from "@caretook/data/domain";
import type { CaptureFailure, CaptureLight, StillText } from "~/lib/native/textCapture";
import type { Still, StillRefusal } from "./readStill";
import type { LiveTurn } from "./liveReading";
import type { OneReader, PagesRead, ScanFound, ScanPicture, ScreenReader } from "./scanFound";
import type { OnSaw, PanelMoment, PhotoHow, PhotoUse } from "./scanSaw";

import {
  cueStep,
  deviceKindSaid,
  FEW_WORDS,
  forgetScanText,
  NOT_CUED,
  pastedText,
  readOn,
  saysDevice,
  scanLinesText,
  scanWords,
  whatIsIt,
} from "@caretook/data/domain";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { buzz, holdCapture, settleLight } from "~/lib/native/textCapture";
import { stillOnce } from "../paperwork/readPaper";
import { errorKind } from "./errorKind";
import { factsNotes, notePhoto, type PanelWhole } from "./factsNotes";
import { ofDevice } from "./devicePhoto";
import { liveReading, READ_EVERY_MS } from "./liveReading";
import { forOne, hasText, pagesOf, readingsOf } from "./readStill";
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

/** Other words must stand in view this long without a device's own before what was in view is no device any more. */
const CLEAR_MS = 1500;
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
/**
 * What the band says of a target's one turn: turn it, or that it is over, with all the record needs in hand
 * (`enough`) or at its limit, with what there is (`ready`: Done all the same). A long panel's steps come before it.
 */
const turnCue = (
  { phase, why }: Pick<LiveTurn<string>, "phase" | "why">,
  { values }: Words,
  was: ScanCue | null,
): { cued: null; shows: ScanCue | null; stops: boolean; lacks?: undefined } => {
  const shows: ScanCue | null =
    phase === "decided" ? (why === "held" ? "enough" : "ready") : Object.keys(values).length ? "turn" : null;
  return { cued: null, shows, stops: phase === "decided" && shows !== was };
};

/** A photo taken while a long panel's steps are open, read and kept until the scan is handed over. */
type StepPhoto = {
  still: { text: StillText; photo: boolean };
  picture?: ScanPicture;
  draft: unknown;
  /** The name it reads: shown where the camera itself never read the front. */
  name?: string;
  /** The panel it shows; none: it is of the box's front. */
  panel: PanelSeen | null;
};
/**
 * A facts panel too long for the moving camera (B-5419), or a food's: a photo of the panel, which the scan takes by itself once it
 * can, then one turn to the box's front for its name, read live; a front read first isn't asked for again (the user,
 * 2027-01-02: "one turn"). A panel the camera read whole by itself, whatever it is of, takes no photo, and has the front's step alone. Each step waits for the person. No clock ends the scan meanwhile; Done leaves a step, and
 * keeps what was read.
 */
type PanelSteps = {
  /** Since when the photo is asked for, by the scan's clock. */
  since: number;
  /** The scan asked for the photo by itself: once, whatever came of it. After that the button is the way. */
  asked: boolean;
  /** The camera is taking one: no other is asked for, and none counts. */
  taking?: boolean;
  /** A photo with fewer rows than the camera had read was refused. Once: the next one tapped for stands. */
  refused: boolean;
  /** The name off its front as last read, since when; and whether it has stood long enough to go on. */
  front?: { said: string; at: number; first: number };
  named: boolean;
  /** How long words off the panel had been in view before the step: none of it counts for the step. */
  frontBefore: number;
  /** The panel was read by the camera itself, all of it: no photo is asked for, and only the front waits. */
  live: boolean;
  photos: readonly StepPhoto[];
  /** Both steps are done: the panel is asked for no more in this scan. */
  over: boolean;
};
const STEPS = {
  asked: false,
  refused: false,
  live: false,
  frontBefore: 0,
  photos: [],
  over: false,
} satisfies Partial<PanelSteps>;
/** A name just read off the front is looked at this much longer, one still in doubt longer yet: it is often cut. */
const NAME_HOLD_MS = { sure: 2000, doubt: 4000 };
/** One that goes on changing is looked at no longer than this. */
const NAME_MOST_MS = 7000;
/**
 * The front of what was read live is looked at no longer than this: its name may be one nobody lists. A medicine's or
 * supplement's counts only while its words are in view (`frontMs`), a food's from its first words on (`frontFrom`).
 */
const FRONT_MS = 4000;
/**
 * A whole panel that stands still this long is photographed by itself: the camera gets ready behind the count, in
 * which the person holds still anyway.
 */
const STILL_MS = 600;
/** With no whole panel made out for so long, the button is named as the way: its heading or end may never be read. */
const BUTTON_MS = 8000;
/** A facts panel in view. `stands`: whole, since when it stands still, and where. */
type PanelView = { stands?: { at: number; top: ScanBox; end: ScanBox }; still?: true };
const needsFront = ({ named, photos }: PanelSteps) => !named && !photos.some((one) => !one.panel);
/** The step that waits, or null when both are done. */
const stepOf = (long: PanelSteps): PanelStep | null =>
  !long.live && !long.photos.some((one) => one.panel) ? "photo" : needsFront(long) ? "front" : null;
/** Whether a panel moved since: a hand is never quite still, so by more than its heading is tall. */
const hasMoved = (a: { top: ScanBox; end: ScanBox }, b: { top: ScanBox; end: ScanBox }) =>
  [
    [a.top.x, b.top.x],
    [a.top.y, b.top.y],
    [a.end.y, b.end.y],
  ].some(([was, is]) => Math.abs(was! - is!) > a.top.height);
const PANEL_STEPS = ["photo", "front"] as const satisfies readonly ScanCue[];
export type PanelStep = (typeof PANEL_STEPS)[number];
const isStep = (cue: ScanCue | null): cue is PanelStep =>
  (PANEL_STEPS as readonly (string | null)[]).includes(cue);

/** How a photo came. `byItself`: the scan took it, with no tap. */
type StillHow = PhotoHow;

type Phase = "live" | "readingFile" | "file" | "sorting";
type Words = Reading<string>;
/** What a facts panel says is in a box: how many, and of how many no amount is read yet. */
type PanelSeen = { kind: PanelKind; count: number; unread: number; printed?: number };
/**
 * The panel a photo shows by one reader's own rules. A food's rows are no ingredients: `count` is the numbers it read,
 * 0 while only the camera has seen it.
 */
function panelShown<Kind extends string>({ target }: OneReader<Kind>, text: ScanText): PanelSeen | null {
  const reading = target.read(text);
  const look = target.turn?.look(text, reading);
  const parts = look?.parts?.filter((one) => one.name) ?? [];
  const printed = look?.facts && { printed: look.facts.printed };
  if (parts[0])
    return {
      kind: parts[0].kind,
      count: parts.length,
      unread: parts.filter((part) => part.untold).length,
      ...printed,
    };
  return look?.facts?.kind === "nutrition"
    ? { kind: "nutrition", count: Object.keys(reading.values).length, unread: 0, ...printed }
    : null;
}
const NOTHING: Words = { values: {}, unsure: [] };

/**
 * One scan: the camera, or a photo or PDF in its place, read by `readers` until `finish`. The camera follows the
 * first reader of one record, if there is one, until what is in view proves it another's (a food's panel); a page of rows is read from a still only, and handed over as soon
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
 * `paused`: something stands over the camera's screen (its how-to): nothing in view is read till it goes, and
 * then from what is in view. The camera runs on: starting it again costs seconds.
 * `light`: a scan begins only once the light is settled (`settleLight`): what is seen before that counts for nothing.
 * `onSaw`, `endless`: the label check's alone (`ScanScreen`).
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
  paused = false,
  onSaw,
  endless = false,
  takesItself = false,
  retakes,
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
  /** Whether the phone's light is wanted, asked as each scan begins. None where no light is ours (Android). */
  light?: () => CaptureLight;
  paused?: boolean;
  onSaw?: OnSaw;
  endless?: boolean;
  /** The screen takes the photo of a long panel by itself as `snaps` rises. */
  takesItself?: boolean;
  /** Only this panel's photo is wanted, for a check that has it already: the camera follows nothing (`RetakeScan`). */
  retakes?: PanelKind;
}) {
  const ones = canCapture ? readers.filter(isOne) : [];
  const first = ones[0] ?? null;
  /** The one-record reader that what is in view proved, other than the first: the scan is its from then on. */
  const [proven, setProven] = useState<Kind | null>(null);
  const followed = ones.find((one) => one.kind === proven) ?? first;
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
  /** `goesOn`: it is the same scan that reads on, so the light its rest put out comes back. */
  const rest = (on: boolean, goesOn = false) => {
    const was = atRest.current;
    atRest.current = on;
    setResting(on);
    return was !== on ? holdCapture(on, goesOn) : null;
  };
  /** What the camera last said is in view: it says only what changed. */
  const view = useRef<ScanText | null>(null);
  /** How many views the camera has said: whether one came since is asked by this, with no scanned text kept for it. */
  const views = useRef(0);
  /** The light isn't settled yet: nothing seen is read, and no time runs. Rises (`settled`) as it is. */
  const hasLight = !!light;
  const unlit = useRef(hasLight);
  const settles = useRef(0);
  const [settled, setSettled] = useState(0);
  /** A scan begins: its light first. Whether it waits for it: not for one the person turned off. */
  const lightFirst = () => {
    if (!light) return false;
    const wanted = light();
    onSaw?.({ saw: "light", wanted });
    const mine = ++settles.current;
    unlit.current = wanted !== false;
    void settleLight(wanted).then((on) => {
      if (mine !== settles.current || !unlit.current) return;
      unlit.current = false;
      // What was seen before the light counts for nothing: the phone says what is in view again, right after this.
      if (on !== null) view.current = null;
      setSettled(mine);
    });
    return unlit.current;
  };
  /**
   * The same scan goes on once the phone answers: its light is back by then, and what is in view was just said.
   * Until then nothing is read and no time runs, or its turn would be spent on what it saw before its rest.
   */
  const [litAgain, setLitAgain] = useState<{ mine: number; before: number } | null>(null);
  const waitForLight = (answered: Promise<void>) => {
    const mine = ++settles.current;
    const [from, before, stoodSo] = [performance.now(), views.current, pause.current];
    unlit.current = true;
    void answered.then(() => {
      if (mine !== settles.current) return;
      if (pause.current === stoodSo)
        pause.current = { ...stoodSo, stood: stoodSo.stood + performance.now() - from };
      setLitAgain({ mine, before });
    });
  };
  const see = (text: ScanText) => {
    const at = now();
    live.current.see(text, at);
    onSaw?.({ saw: "view", at, text });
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
  /** What is in the box so far, by its facts panel. */
  const [panel, setPanel] = useState<PanelSeen | null>(null);
  /** A medicine's facts panel was seen, whether or not `panel` has ingredients to count: one its name says has none. */
  const [boxed, setBoxed] = useState(false);
  /**
   * What the live scan had read as its own camera took the photo in hand, for a target that joins the two. `known`:
   * it was known for a label with something read of it, not a value or two picked up off a page.
   */
  const before = useRef<{
    draft: unknown;
    text: string;
    reading: Words;
    panel: PanelSeen | null;
    boxed: boolean;
    known: boolean;
    /** A food's front, where the scan asked for its photo. */
    front?: ScanPicture;
  } | null>(null);
  const steps = useRef<PanelSteps | null>(null);
  /** The facts panel in view, from its first view on: none before one was seen. */
  const panelView = useRef<PanelView | null>(null);
  /** The photo comes by itself once the whole panel is in view. */
  const [watches, setWatches] = useState(false);
  /** While the box's front is asked for: it is in view. */
  const [frontInView, setFrontInView] = useState(false);
  /** Rises as the scan wants the panel's photo taken, with no tap. */
  const [snaps, setSnaps] = useState(0);
  /** The photo it took by itself showed fewer rows than the camera had read, and was dropped. */
  const [missedRows, setMissedRows] = useState(false);
  const [unnamed, setUnnamed] = useState(false);
  /** The camera read the panel by itself: no photo was taken of it. */
  const [readLive, setReadLive] = useState(false);
  const stepWaits = () => !!steps.current && !steps.current.over;
  /** The running camera's own photo is being read, the live view behind it: `readBehind`. */
  const [readingStill, setReadingStill] = useState(false);
  /** There is such a reading: a photo that gave nothing leaves it for Done to hand over. */
  const [hasBefore, setHasBefore] = useState(false);
  /** `photos`: what the steps' photos gave, joined with what the camera read. */
  const draftNow = (photos = steps.current?.photos ?? []) => {
    if (phase !== "live" || !followed?.target.join || !live.current.turn()) return null;
    const text = live.current.text();
    const { target } = followed;
    const turned = live.current.turn()!;
    const final = live.current.final();
    // The front was photographed, and the camera never read it: what it has for a name is a word beside the panel.
    const nameKey = target.turn?.vital[0];
    const strays = turned.frontUnread && !!steps.current?.photos.some((one) => !one.panel);
    const values = Object.fromEntries(
      Object.entries(final.values).filter(([key]) => !strays || key !== nameKey),
    );
    const draft = photos.reduce<unknown>(
      (had, one) => target.join?.(had, one.draft) ?? had,
      target.toDraft({ ...final, values }, text, turned),
    );
    const some = Object.keys(reading.values).length > 0 || panel !== null;
    const known = (!sorts || kind?.is === "label") && some;
    const front = turned.facts?.kind === "nutrition" && photos.find((one) => !one.panel)?.picture;
    return { draft, text: scanLinesText(text), reading, panel, boxed, known, ...(front && { front }) };
  };
  /**
   * A still's readings, the followed target's joined with what the scan had of the same thing. Taken for something
   * else by every reader, the photo stands as read and what the scan had goes beside it, a reading of its own.
   */
  const readingsNow = async (...still: Parameters<typeof readingsOf<Kind>>) => {
    const had = before.current;
    const readings = await readingsOf(...still);
    if (had === null || !followed?.target.join) return readings;
    const { kind: own, target } = followed;
    if (!readings.some((one) => one.kind === own))
      return had.known ? [...readings, { kind: own, rows: "one" as const, draft: had.draft }] : readings;
    return readings.map((one) =>
      one.rows === "one" && one.kind === own
        ? { ...one, draft: target.join?.(had.draft, one.draft) ?? one.draft }
        : one,
    );
  };
  const ticks = useRef(0);
  const [cue, setCue] = useState<ScanCue | null>(null);
  const [lacks, setLacks] = useState<readonly string[]>([]);

  const cued = useRef<Cued>(NOT_CUED);
  /** What the band last said of a target's one turn: a buzz comes with its end. */
  const turnSaid = useRef<ScanCue | null>(null);
  /** What a test build's log is told of a facts panel. */
  const notes = useRef(factsNotes());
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
  /** "Done, scan another" is on its way: the camera stays on while the scan is handed over. */
  const [staying, setStaying] = useState(false);
  /** With no camera to go back to: a page read from a still, waiting for Done or "Done, scan another". */
  const [taken, setTaken] = useState(false);

  /** `follows`: what comes next is of the same thing (its photo), so the reader it proved stays. */
  const forget = ({ follows = false } = {}) => {
    const next = follows ? followed : first;
    if (next !== followed) setProven(null);
    turn.current++;
    onSaw?.({ saw: "fresh" });
    live.current = liveReading<string>(next?.target.knowsWord);
    file.current = null;
    source.current = null;
    shot.current = null;
    pictures.current = [];
    before.current = null;
    setHasBefore(false);
    steps.current = null;
    panelView.current = null;
    setWatches(false);
    setFrontInView(false);
    setMissedRows(false);
    setReadLive(false);
    setReadingStill(false);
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
    void rest(false);
    view.current = null;
    pause.current = NO_PAUSE;
    setHasFile(false);
    setTaken(false);
    setPanel(null);
    setBoxed(false);
    setShown(next);
  };

  /**
   * A reading from nothing but what is in view now: what was gathered before is no part of it. `by`: another reader
   * goes on with it, from the last views too: a food's front is often shown before its panel.
   */
  const clean = ({ keeps = false, by = followed }: { keeps?: boolean; by?: OneReader<Kind> | null } = {}) => {
    if (keeps) return void (view.current && see(view.current));
    onSaw?.({ saw: "fresh", ...(by !== followed && { last: true as const }) });
    live.current = liveReading<string>(
      by?.target.knowsWord,
      undefined,
      by === followed ? [] : live.current.recent(),
    );
    steps.current = null;
    panelView.current = null;
    setWatches(false);
    setFrontInView(false);
    setMissedRows(false);
    ticks.current = 0;
    cued.current = NOT_CUED;
    turnSaid.current = null;
    setCue(null);
    setReading(NOTHING);
    wordsFrom.current = null;
    setUnplaced(false);
    if (view.current) see(view.current);
  };
  const { windowRef, state, reader } = useCapture({
    on: ready && (phase === "live" || staying) && !stopped && !!followed,
    again: starts,
    fast: LIVE_FAST,
    onText: (text) => {
      if (atRest.current) return;
      views.current++;
      // A scan on its way to its place takes no more; what comes meanwhile is the next one's, where one follows.
      if (staying && phase === "sorting") view.current = text;
      if (phase !== "live") return;
      view.current = text;
      if (paused || unlit.current) return;
      if (page === "asked") return void (pause.current = { ...pause.current, missed: text });
      see(text);
      setLines(text.lines);
    },
    onEnded: (why) => {
      // The camera is gone, and its hold with it: asked to run on, it would answer that it can't, and the page
      // would hear that of the next one.
      atRest.current = false;
      // A long panel's step waits through it, with what was read and a photo on its way: the same line comes back.
      if (phase === "live" && stepWaits()) {
        setLines([]);
        view.current = null;
      } else forget();
      setStaying(false);
      if (phase === "sorting") setPhase("live");
      // Left: it starts again by itself as the app comes back, and there is nothing to say.
      if (why !== "left") setStopped(why);
    },
    // A lock or a call may end it as a camera that failed, a moment before the app is left.
    onBack: () => setStopped((was) => (was === "left" ? was : null)),
  });
  const tellMade = useEffectEvent(() => onSaw?.({ saw: "made" }));
  useEffect(() => tellMade(), []);
  const tellCamera = useEffectEvent(() => onSaw?.({ saw: "camera", state, ...(reader && { reader }) }));
  useEffect(() => tellCamera(), [state, reader]);
  const failed = stopped ?? (typeof state === "object" ? state.failed : null);

  /** How many of the panel's rows the camera has read with their amounts: a photo that shows fewer is a poor one. */
  const liveRows = useRef(0);
  /**
   * Whether all of a facts panel is in view, and for how long it has stood still: counted from its first whole view,
   * asked for or not, so that its photo waits for nothing already seen. Nobody knows that all is there where its
   * heading, its end or its edges don't say so.
   */
  const wholeView = (at: number): PanelWhole => {
    const box = windowRef.current?.getBoundingClientRect();
    const signs =
      box && view.current
        ? followed?.target.turn?.whole?.(view.current.lines, {
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
          })
        : undefined;
    const place = signs?.inside ? signs.at : undefined;
    const tell = (moment: PanelMoment) => onSaw?.({ saw: "panel", moment });
    if (!panelView.current) tell("known");
    const was = (panelView.current ??= {});
    if (!place) panelView.current = {};
    else if (!was.stands || hasMoved(was.stands, place)) {
      panelView.current = { stands: { at, ...place } };
      tell("whole");
    }
    const { stands } = panelView.current;
    const still = stands ? Math.round(at - stands.at) : 0;
    if (still >= STILL_MS && !panelView.current.still) {
      panelView.current.still = true;
      tell("still");
    }
    return {
      head: !!signs?.head,
      end: !!signs?.end,
      inside: !!signs?.inside,
      still,
    };
  };

  const tick = useEffectEvent(() => {
    // Nor while a scan is handed over: a word to stop then would hold the camera the next scan needs.
    if (!followed || phase !== "live" || page === "asked" || atRest.current || paused || unlit.current)
      return;
    if (retakes) {
      if (stepWaits()) return;
      steps.current = { ...STEPS, since: now(), asked: true, refused: true, named: true };
      turnSaid.current = "photo";
      setPanel({ kind: retakes, count: 0, unread: 0 });
      return setCue("photo");
    }
    // Nor while a photo of it is read: a scan that ended meanwhile would take the photo's place.
    if (readingStill && !stepWaits()) return;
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
    // The first reader fills values off another's panel too (a strength from "Total Fat 8g"): they go with the proof.
    // Never once one was proven, nor with a photo taken for the one followed.
    if (ones.length > 1 && followed === first && !steps.current?.photos.length && view.current) {
      const [most] = whatIsIt(view.current, ones);
      if (most && most !== first) {
        setProven(most.kind);
        setShown(most);
        setPanel(null);
        return clean({ by: most });
      }
    }
    // Where the scan sorts what it sees, a value or two of a page starts no turn's clock.
    const known = !sorts || !!kind || Object.keys(reading.values).length >= LABEL_FIELDS;
    const next = live.current.read(followed.target, at, known);
    onSaw?.({ saw: "read", at, known, reading: next });
    if (endless && live.current.turn()?.phase === "decided") {
      live.current.goOn();
      onSaw?.({ saw: "on", at });
    }
    const isPage = () => {
      const most = whatIsIt(live.current.text(), readers)[0];
      return !!most && !isOne(most);
    };
    // While it turns a value is only its best guess so far, none ticked: what is sure is said at the end. What was
    // sure as they went on scanning keeps its tick.
    const { phase: turns, stands = [] } = live.current.turn() ?? {};
    let shows =
      turns === "turning" && turnSaid.current !== "photo"
        ? { ...next, doubt: Object.keys(next.values).filter((key) => !stands.includes(key)) }
        : next;
    // The front was photographed, and the camera never read it: its name is the photo's.
    const shotName = live.current.turn()?.frontUnread
      ? steps.current?.photos.find((one) => !one.panel)?.name
      : undefined;
    const vital = followed.target.turn?.vital[0];
    if (shotName !== undefined && vital)
      shows = {
        ...shows,
        values: { ...shows.values, [vital]: shotName },
        doubt: shows.doubt?.filter((key) => key !== vital),
      };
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
    const said = live.current.turn();
    const joins = !!followed.target.join && !endless;
    const food = said?.food;
    /** What the front may still say beside its name, by what is read of the panel so far. */
    const owes = () => {
      const now = draftNow();
      return !!now && !!followed.target.turn?.owes?.(now.draft);
    };
    const foodFront = food && vital ? next.values[vital] : undefined;
    const whole = said?.facts && !readingStill ? wholeView(at) : null;
    const isStill = takesItself && !!whole && whole.still >= STILL_MS;
    // A food's panel that stands whole and still shows the moving camera nothing new: its photo is asked for at once.
    const early = isStill && said?.facts?.kind === "nutrition";
    if (joins && !steps.current && (said?.photo || food?.enough || said?.asksFront || early))
      steps.current = {
        ...STEPS,
        since: at,
        live: !!food?.enough || !!said?.asksFront,
        frontBefore: said?.frontMs ?? 0,
        // Words that name no food may be a side's: the front is read once it is named, or has had its time.
        named: food
          ? foodFront !== undefined
            ? !(food.enough && owes())
            : food.frontMs + (food.frontFrom === undefined ? 0 : at - food.frontFrom) >= FRONT_MS
          : !said?.frontUnread,
      };
    const long = steps.current;
    const nameKey = followed.target.turn?.vital[0];
    const name = said && !said.frontUnread && nameKey ? next.values[nameKey] : undefined;
    if (long && !long.named && food) {
      // A food's words are on no list that says whether all of them were read: its front has its time, and a name that
      // stands ends it sooner where nothing else is looked for.
      const { frontFrom } = food;
      if (name !== undefined && long.front?.said !== name) long.front = { said: name, at, first: at };
      long.named =
        frontFrom !== undefined &&
        (at - frontFrom >= FRONT_MS ||
          (!!long.front &&
            at - Math.max(frontFrom, long.front.at) >= NAME_HOLD_MS.sure &&
            stepOf(long) === "front" &&
            !owes()));
    } else if (long && !long.named && name !== undefined && nameKey) {
      if (long.front?.said !== name) long.front = { said: name, at, first: long.front?.first ?? at };
      long.named =
        at - long.front.at >= NAME_HOLD_MS[next.doubt?.includes(nameKey) ? "doubt" : "sure"] ||
        at - long.front.first >= NAME_MOST_MS;
    } else if (long?.live && !long.named) {
      // No name can be made out on it: the box is called what its panel says.
      const seenFor = said?.frontMs ?? 0;
      long.frontBefore = Math.min(long.frontBefore, seenFor);
      long.named = seenFor - long.frontBefore >= FRONT_MS;
    }
    const waits = long && said && !long.over ? stepOf(long) : null;
    /** The last step was just done: the scan is over by that, whatever its clock says. */
    const closes = !!long && !!said && !long.over && !waits;
    const mayShoot =
      waits === "photo" && takesItself && !!long && !long.asked && !long.taking && !readingStill;
    if (mayShoot && isStill) {
      long.asked = true;
      panelView.current = {};
      onSaw?.({ saw: "panel", moment: "asked" });
      setSnaps((n) => n + 1);
    }
    setWatches(mayShoot && at - long.since < BUTTON_MS);
    setFrontInView(waits === "front" && (food ? food.frontFrom !== undefined : said?.frontMs !== undefined));
    if (closes) long.over = true;
    // While a step waits no clock ends the scan, and what is read goes on counting.
    if (waits && said?.phase === "decided") {
      live.current.goOn();
      onSaw?.({ saw: "on", at });
    }
    const turning = said && closes ? { ...said, phase: "decided" as const, why: "held" as const } : said;
    const step = waits
      ? { cued: null, shows: waits, stops: waits !== turnSaid.current, lacks: undefined }
      : turning
        ? turnCue(turning, next, turnSaid.current)
        : unseen
          ? null
          : cueStep(followed.target.fields, next, cued.current, at, seen);
    if (step) {
      if (step.cued) cued.current = step.cued;
      else {
        // What a photo didn't give stands till the next one, or till the scan asks for something else or is over.
        if (step.stops) setFileNote(null);
        turnSaid.current = step.shows;
      }
      if (step.stops) void buzz();
      setCue(step.shows);
      const { lacks: missing = [] } = step;
      setLacks((was) => (was.join() === missing.join() ? was : missing));
    }
    const lines = turning?.ingredients?.lines ?? [];
    // A panel none of whose rows is read still has its heading to be called by.
    const seenKind = turning?.panel ?? (waits || long?.live ? said?.facts?.kind : undefined);
    const amounts: PanelSeen | null =
      seenKind && (lines.length > 0 || waits || long?.live)
        ? seenKind === "nutrition"
          ? { kind: seenKind, count: long?.live ? (food?.told ?? 0) : 0, unread: 0 }
          : { kind: seenKind, count: lines.length, unread: lines.filter((one) => !one.strength).length }
        : null;
    if (said)
      notes.current(
        {
          step: waits ? PANEL_STEPS.indexOf(waits) + 1 : 0,
          known,
          ...(said.facts && { facts: said.facts }),
          ...(whole && waits === "photo" && { whole }),
          ...(long && { shots: Number(long.asked) }),
        },
        at,
      );
    const inBox = long?.photos.find((one) => one.panel)?.panel ?? amounts;
    const box = said?.panel ?? said?.facts?.kind ?? inBox?.kind;
    setBoxed(!!box && box !== "nutrition");
    liveRows.current = food ? food.told : amounts ? amounts.count - amounts.unread : 0;
    setReadLive(!!long?.live);
    // While a photo is asked for nothing counts up: the scan waits for the person.
    setPanel((was) =>
      (waits === "photo" && was && turnSaid.current === "photo" && !step?.stops) ||
      JSON.stringify(was) === JSON.stringify(inBox)
        ? was
        : inBox,
    );
    // A panel to photograph is a label's, and the camera runs on, for the photo to be lined up.
    setUnnamed(!!waits && !!long && needsFront(long));
    if (waits) return void (sorts && !kind && setKind({ is: "label", byHand: false }));
    // A turn that is over, unless what was read is a page: that is asked about below, as at any moment.
    const over = turning?.phase === "decided" && (closes || page || kind?.byHand || !isPage());
    if (over && sorts && !kind) setKind({ is: "label", byHand: false });
    if (turning ? over : step?.shows === "enough") {
      // It stops only here, with all it looks for read and sure. With something empty or in doubt it says so and
      // reads on: whatever comes into view goes in by itself, and a longer look leaves most sure values as they are.
      void rest(true);
      onSaw?.({ saw: "over", why: turning?.why ?? "enough" });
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

  const resumed = useEffectEvent(() => {
    if (phase !== "live" || paused || unlit.current) return;
    // A long panel's step goes on over a new start of the camera, with what it had.
    clean({ keeps: stepWaits() });
    if (view.current) setLines(view.current.lines);
  });
  // Each start of the camera is a scan's: the light first.
  const begins = useEffectEvent(() => {
    if (light && !lightFirst()) resumed();
  });
  useEffect(() => {
    if (state === "running") return begins();
    settles.current++;
    unlit.current = hasLight;
  }, [state, hasLight]);
  const wasPaused = useRef(false);
  useEffect(() => {
    if (wasPaused.current && !paused) resumed();
    wasPaused.current = paused;
  }, [paused]);
  // The light is settled: the scan starts here, with what is in view now.
  useEffect(() => {
    if (settled) resumed();
  }, [settled]);

  const goesOnLit = useEffectEvent(({ mine, before }: NonNullable<typeof litAgain>) => {
    if (mine !== settles.current) return;
    unlit.current = false;
    if (phase !== "live" || paused || !view.current || views.current === before) return;
    see(view.current);
    setLines(view.current.lines);
  });
  useEffect(() => {
    if (litAgain) goesOnLit(litAgain);
  }, [litAgain]);

  /** The phone's own camera or files are open over the page, by a tap here: the page hidden by them isn't left. */
  const picking = useRef(false);
  // The live camera ends by itself; a file's text and a pass under way have only this.
  const leave = useEffectEvent(() => {
    if (!canCapture || picking.current) return;
    if (phase === "live" || (phase === "file" && !hasFile && !fileNote && !holding && !hasBefore)) return;
    forget();
    setStaying(false);
    setPhase(followed ? "live" : "file");
    // With the camera to come back to, it runs again and says enough; with none on show, words must.
    if (!followed || !ready) setStopped("left");
  });
  useEffect(() => {
    // Leaving the app: the answers kept by scanned text go at once, whatever the scan does next.
    const hidden = () => {
      // Back in front: whatever was open over the page is closed, and the next time it hides it is left.
      if (document.visibilityState !== "hidden") return void (picking.current = false);
      forgetScanText();
      leave();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  useEffect(() => () => void turn.current++, []);
  // The scan's screen is gone: so is every text it read, wherever an answer was kept by it.
  useEffect(() => forgetScanText, []);

  /** The next scan begins, from what is in view now: once its light is settled, where a camera runs. */
  const startWith = (seen: ScanText | null) => {
    view.current = seen;
    if ((state === "running" && lightFirst()) || !seen) return;
    see(seen);
    setLines(seen.lines);
  };

  /**
   * Hands a scan over. `again`: to the place that takes one after another, and the next starts here at once, from
   * nothing but what is in view, with the camera still on. The last thing left in view is read again (the user,
   * 2026-12-28: "we don't wait to be sure of anything").
   */
  const hand = (found: ScanFound<Kind>, again = false) => {
    // One held still says all it sees as it runs on; a running one says only what changed.
    const seen = again && state === "running" && !atRest.current ? view.current : null;
    forget();
    setStaying(false);
    // Between scans nobody knows what comes: neither kind is lit.
    setKind(null);
    if (!again || !onAnother) return onDone(found);
    setStopped(null);
    setPhase(followed ? "live" : "file");
    if (followed) startWith(seen);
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

  const tellUse = (as: PhotoUse) => onSaw?.({ saw: "use", as });

  /** Hands on the record a photo or file gave, with what the live scan had of it. */
  const handStill = async ({ text, matches, photo }: NonNullable<typeof file.current>, again = false) => {
    const mine = turn.current;
    // A reader that fails says so, and the record read stays to try again: never left at "sorting".
    const readings = await readingsNow({ text, photo }, matches).catch((error: unknown) => {
      // Said, as below: the screen can't tell it from a bad file.
      console.warn("Scan: reading a file's record failed", errorKind(error));
      return null;
    });
    if (mine !== turn.current) return;
    if (!readings) {
      setPhase("file");
      return setFileNote({ kind: "unreadable" });
    }
    hand(
      {
        text: scanLinesText(text),
        readings,
        still: { text, photo },
        ...(pictures.current.length > 0 && { pictures: pictures.current }),
        ...(before.current?.front && { front: before.current.front }),
        ...(source.current && { file: source.current }),
      },
      again,
    );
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
    // Not one taken of a label being read: it gives nothing, and what was read before it waits for Done (B-5132).
    const ofLabel = before.current !== null;
    const mayBeDevice = !!picture && !!takesPicture && !ofLabel;
    // But one whose own words name a device is that device's: it goes there, and the label shows as it was read.
    const named = ofLabel && picture && takesPicture ? deviceKindSaid(text) : null;
    if (named && ofDevice({ text, photo }, readers)) {
      // With nothing read of a label there is none to hold: the camera runs on, as after any device's photo.
      if (!before.current?.known) return toDevice();
      shot.current = null;
      tellUse("refused");
      setReading(before.current.reading);
      setPanel(before.current.panel);
      setBoxed(before.current.boxed);
      return takesPicture!(picture!, named);
    }
    if (!hasText({ text, photo })) return mayBeDevice ? toDevice() : setFileNote({ kind: "noWords" });
    const found = whatIsIt(text, readers);
    // The panel the steps asked for, its heading unread in this photo: still the thing the camera proved.
    const isOwn =
      (before.current !== null || retakes === "nutrition") &&
      !!followed &&
      found[0] !== followed &&
      panelShown(followed, forOne(followed, { text, photo }))?.kind === "nutrition";
    const matches = isOwn ? [followed, ...found.filter((one) => one !== followed)] : found;
    const pages = pagesOf(text);
    const most = matches[0];
    if (mayBeDevice && ofDevice({ text, photo }, readers, matches)) return toDevice();
    // A barcode nothing here knows, and no words beside it: there is nothing to hand over.
    if (!most && !text.lines.length) return setFileNote({ kind: "noWords" });
    if (!most && (!takesWords || ofLabel)) {
      if (photo) tellUse("refused");
      return setFileNote({ kind: "nothing", ...(pages && { pages }) });
    }
    if (photo) tellUse(ofLabel && !!followed && matches.includes(followed) ? "joined" : "alone");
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
      onSaw?.({ saw: "still", text, photo, reading: NOTHING });
      const readings = await readingsNow({ text, photo }, matches);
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
      hand(found, true);
      if (followed) return setKind(kind?.byHand && kind.is === "page" ? kind : null);
      return setTaken(true);
    }
    file.current = { text, matches, photo };
    setHasFile(true);
    setShown(most);
    const read = most.target.read(forOne(most, { text, photo }));
    setReading(read);
    onSaw?.({ saw: "still", text, photo, reading: read });
    if (pages) setFileNote({ kind: "pages", ...pages });
    // The photo is part of the scan it was taken in: that tap was the last, and its check is next.
    if ((before.current === null && !retakes) || most !== followed) return;
    onSaw?.({ saw: "done" });
    setPhase("sorting");
    await handStill(file.current);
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

  /** `dropped`: the scan started over, or was left, while it was read, so nothing is made of it. */
  const tellPhoto = (
    picture: Blob,
    { told, ...how }: StillHow,
    read: Still | StillRefusal,
    dropped: boolean,
  ) => {
    if (!picture.type.startsWith("image/")) return;
    const got =
      dropped || !("text" in read)
        ? { text: null, why: dropped || "text" in read ? "dropped" : read.kind }
        : { text: read.text };
    onSaw?.({ saw: "photo", picture, ...how, ...(told && { told }), ...got });
  };
  /**
   * `live`: the picture is the running camera's own still, so the words in view are this picture's. `taken`: it was
   * taken just now, by that camera or the phone's own.
   */
  const readFile = async (
    picked: Blob,
    { live = false, taken = false, byItself = false, told }: Partial<StillHow> = {},
    given?: Still,
  ): Promise<void> => {
    picking.current = false;
    // A device by the person's own say: its picture is not read for words at all.
    if (kind?.is === "device" && takesPicture && picked.type.startsWith("image/")) {
      // The phone's own camera may have ended the live one meanwhile (Android pauses the app): on again.
      setStopped(null);
      // A picture chosen from the phone's photos is not what the camera sees: it names its own kind.
      return takesPicture(picked, live && view.current ? deviceKindSaid(view.current) : null);
    }
    const isStill = !given && picked.type.startsWith("image/") && phase === "live" && !loading;
    if (isStill && (live || taken) && stepWaits()) return readBehind(picked, { live, taken, byItself, told });
    // Got at once, and read behind the camera, which runs on. A label in hand is read on here: the photo is its.
    if (takesPhoto && followed && kind?.is !== "label" && picked.type.startsWith("image/")) {
      runOn();
      return takesPhoto(picked, taken);
    }
    if (isStill && live && followed) return readBehind(picked, { live, taken, byItself, told });
    // A photo the scan asked for may be the phone's own camera's; one taken again after one that gave nothing is
    // still this scan's.
    const asked = live || (taken && isStep(turnSaid.current));
    const had = (asked ? draftNow() : null) ?? (taken ? before.current : null);
    forget({ follows: had !== null });
    before.current = had;
    setHasBefore(had !== null);
    setStopped(null);
    setPhase("readingFile");
    const mine = turn.current;
    // Whatever fails on the way, the screen says so and stays as it is.
    const read = given ?? (await stillOnce(picked, canCapture));
    if (!given) tellPhoto(picked, { live, taken, byItself, told }, read, mine !== turn.current);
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

  /** On with a scan that said to stop: it says so again only over something new, or after a while. */
  const goOnScanning = () => {
    const { since, stood } = pause.current;
    pause.current = { since: 0, stood: stood + performance.now() - since, missed: null };
    const answered = rest(false, true);
    if (hasLight && answered) waitForLight(answered);
    onSaw?.({ saw: "on", at: now() });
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
  };

  /**
   * The running camera's own photo, read with its live view still there: one that gives nothing says so over it, and
   * Take Photo is ready again, with what was read before (B-4491: the view went black, with "Use the camera"). One
   * that gives something is read on as any photo; while a long panel's step waits, that step's rules come first.
   */
  const readBehind = async (picked: Blob, how: StillHow) => {
    if (!followed) return;
    const mine = turn.current;
    const wasResting = atRest.current;
    setFileNote(null);
    setMissedRows(false);
    setReadingStill(true);
    const read = await stillOnce(picked, canCapture);
    tellPhoto(picked, how, read, mine !== turn.current);
    if (mine !== turn.current) return;
    setReadingStill(false);
    const failed = (why: FileNote) => {
      tellUse("refused");
      // Nobody tapped for it: no message of what went wrong, only the button.
      if (how.byItself) return setMissedRows(true);
      // A scan that had said to stop goes on: the camera is what the next photo needs. Any other gets its time anew,
      // for it ran on while the photo was read: over at once, it would take the note away unread.
      if (wasResting) goOnScanning();
      else live.current.goOn();
      setFileNote(why);
    };
    if (!("text" in read)) return failed(read);
    try {
      // A photo with no words may be a device's, where the place reads those and no label is in hand.
      const mayBeDevice = !stepWaits() && !!takesPicture && draftNow() === null;
      if (!hasText(read) && !mayBeDevice) return failed({ kind: "noWords" });
      if (!stepWaits()) {
        // Words that are nothing this place reads: said over the live view too. With a label in hand only words that
        // name a device are one's: few words alone are a blurred label.
        const found = whatIsIt(read.text, readers);
        const isDevice = mayBeDevice
          ? ofDevice(read, readers, found)
          : !!takesPicture && !!deviceKindSaid(read.text);
        const goesOn = found.length > 0 || isDevice;
        if (!goesOn && (!takesWords || draftNow() !== null)) return failed({ kind: "nothing" });
        return await readFile(picked, how, read);
      }
      await readStep(followed, { picked, how, read, failed });
    } catch (error) {
      console.warn("Scan: reading the live view's photo failed", errorKind(error));
      if (mine === turn.current) failed({ kind: "unreadable" });
    }
  };
  /** A photo taken while a long panel's step waits: kept for it, or read as the scan's last. */
  const readStep = async (
    reader: OneReader<Kind>,
    {
      picked,
      how,
      read,
      failed,
    }: {
      picked: Blob;
      how: StillHow;
      read: Still;
      failed: (why: FileNote) => void;
    },
  ) => {
    const mine = turn.current;
    const long = steps.current;
    if (!long) return;
    const { target } = reader;
    const text = forOne(reader, read);
    const reading = target.read(text);
    const panel = panelShown(reader, text);
    const matches = whatIsIt(read.text, readers);
    if (panel) notePhoto(panel);
    const asksFront = needsFront(long);
    // A food's front proves no kind, or a wrong one (a vitamin it names): the step asked for it, so it is that.
    const isFront = stepOf(long) === "front" && !panel && live.current.turn()?.facts?.kind === "nutrition";
    if (!panel && !isFront && !matches.length && !(takesPicture && deviceKindSaid(read.text)))
      return failed({ kind: "nothing" });
    // One that shows less than the camera had read is dropped, and the next asked for before the box is turned. That one
    // stands whatever it shows: a panel round a bottle is never whole in one photo.
    if (panel && !long.photos.some((was) => was.panel) && panel.count < liveRows.current && !long.refused) {
      long.refused = true;
      tellUse("refused");
      return setMissedRows(true);
    }
    // The last that was asked for, or a photo of something else: as any photo.
    if (panel ? !asksFront : !isFront && matches[0] !== reader) return readFile(picked, how, read);
    // One of the box's front gives its name; where the panel's is asked for it is no answer.
    const name = target.turn?.vital[0];
    if (!panel && (!asksFront || !name || (!isFront && reading.values[name] === undefined)))
      return failed({ kind: "nothing" });
    const [one] = await readingsOf(read, [reader]);
    if (mine !== turn.current || !steps.current || one?.rows !== "one") return;
    const { picture, ...still } = read;
    // One photo of each side: taken again, the last one stands.
    const others = steps.current.photos.filter((was) => !was.panel !== !panel);
    steps.current.photos = [
      ...others,
      {
        still,
        draft: one.draft,
        ...(name && reading.values[name] !== undefined && { name: reading.values[name] }),
        panel,
        ...(picture && { picture }),
      },
    ];
    tellUse("joined");
  };

  /** The photo the scan asked for gave nothing, and what was read before it waits for Done. */
  const leftBefore = phase === "file" && !hasFile && !holding && hasBefore;

  /**
   * Done: the record read so far, or the page a still gave. The moving camera never gives a page's rows.
   * `again`: "Done, scan another".
   */
  const finish = async (again = false) => {
    // A page's photo is kept already: the next one starts, the box the default one again.
    if (taken) return void (again && setTaken(false));
    if (!shown) return;
    // Before the wait below takes the word in the band away.
    onSaw?.({ saw: "done" });
    // The photo gave nothing: what the scan had read before it stands.
    if (leftBefore) {
      if (!before.current) return;
      const { draft, text, front } = before.current;
      return hand(
        { text, readings: [{ kind: shown.kind, rows: "one", draft }], ...(front && { front }) },
        again,
      );
    }
    setStaying(again && phase === "live");
    setPhase("sorting");
    const photos = phase === "live" ? (steps.current?.photos ?? []) : [];
    const last = photos.find((one) => one.panel) ?? photos[0];
    if (last && followed) {
      // Joined as any photo of a label being read: the panel's own last, whose rows the check cuts out.
      before.current = draftNow(photos.filter((one) => one !== last));
      setHasBefore(before.current !== null);
      pictures.current = last.picture ? [last.picture] : [];
      return handStill({ ...last.still, matches: [followed] }, again);
    }
    if (file.current) return handStill(file.current, again);
    const mine = turn.current;
    const text = live.current.text();
    // The phone's model failing leaves what the rules read: that is the record as shown.
    const read = live.current.final();
    const record = await sortScan(shown.target, text, read).catch((error: unknown) => {
      // Said, not dropped: only a fault in the rules lands here, and nothing else would tell.
      console.warn("Scan: sorting the record failed; what the rules read stands", errorKind(error));
      return read;
    });
    if (mine !== turn.current) return;
    hand(
      {
        text: scanLinesText(text),
        readings: [
          {
            kind: shown.kind,
            rows: "one",
            draft: shown.target.toDraft(record, text, live.current.turn() ?? undefined),
          },
        ],
      },
      again,
    );
  };

  const fields = shown?.target.fields ?? [];
  const count = fields.filter(({ key, quiet }) => !quiet && reading.values[key] !== undefined).length;
  /** A food's panel, read whole or photographed, is something read, though no name on its front ever is. */
  const hasPanel = phase === "live" && panel?.kind === "nutrition" && panel.count > 0;
  const note: ScanNote =
    readingStill || phase === "readingFile" || phase === "sorting"
      ? { kind: readingStill || phase === "readingFile" ? "readingFile" : "sorting" }
      : holding
        ? { kind: loading ? "loading" : "readingFile" }
        : failed
          ? { kind: "stopped", why: failed }
          : (fileNote ??
            (count || hasPanel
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
    busy: readingStill || phase === "readingFile" || phase === "sorting" || holding,
    /** The step of a long panel that waits for the person, whatever the note says of a photo of it. */
    step: phase === "live" && state === "running" && isStep(cue) ? cue : null,
    /** At the panel's photo: it comes with no tap, once the whole panel is in view. Else the button is the way. */
    watches: watches && cue === "photo",
    /** At the front's step: a front is in view. */
    frontInView: frontInView && cue === "front",
    /** Rises each time the scan wants that photo taken with no tap. */
    snaps,
    /** The camera is at a photo, or done with it. */
    taking: (on: boolean) => {
      if (steps.current) steps.current.taking = on;
    },
    missedRows: phase === "live" && missedRows && cue === "photo",
    /** While a step waits: no front named the box yet. */
    unnamed,
    readLive,
    lines,
    /** The reader whose fields show, with what it read. */
    shown,
    reading,
    /** Whether Done has a record to hand over: not while the person is asked about a page. */
    canFinish:
      taken || (!!shown && (phase === "file" ? hasFile || leftBefore : phase === "live" && page !== "asked")),
    /** The live view's own photo gave nothing, and the note says so in the place of what the scan had read. */
    readUnderNote: phase === "live" && !!fileNote && count > 0,
    /** The photo the scan asked for gave nothing: another is asked for still, or Done hands over what was read. */
    leftBefore,
    /** A page a still gave, read and waiting for Done or "Done, scan another". */
    taken,
    /** The camera sees a whole page, and the person is asked whether to take a photo of it. */
    asksPhoto: phase === "live" && state === "running" && page === "asked",
    /**
     * The scan is over: it said to stop, or Done was tapped, or a photo is read in its place. The one state its
     * light and its picture's size go by. Not while it is handed on for the next.
     */
    over: phase === "live" ? state === "running" && resting : !staying,
    /** The scan said to stop and reads no more, its picture held. */
    resting: phase === "live" && state === "running" && resting,
    /** Whether a scan is under way: its light is settled, and it hasn't stopped. */
    begun: () => phase === "live" && state === "running" && !unlit.current && !atRest.current,
    readOn: goOnScanning,
    note,
    /** Of a box with several ingredients, how far the live scan is with them. */
    panel: phase === "live" || leftBefore ? panel : null,
    boxed: (phase === "live" || leftBefore) && boxed,
    /**
     * Opens the phone's own camera or files by a file input. A label held after a photo stays in hand while they
     * cover the page; what the running camera had read goes with the camera, which the hidden page ends.
     */
    pick: (input: HTMLInputElement | null) => {
      if (!input) return;
      picking.current = true;
      input.addEventListener("cancel", () => void (picking.current = false), { once: true });
      input.click();
    },
    readFile,
    readPasted,
    finish,
    /** Which it is, where the camera may see either: null while nobody knows; undefined where only one can be. */
    kind: sorts ? (kind?.is ?? null) : undefined,
    /** The scan itself saw a device, by its words: said so, with the photo as the way on. */
    seesDevice: sorts && kind?.is === "device" && !kind.byHand,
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
      const rested = atRest.current;
      forget();
      setKind({ is, byHand: true });
      view.current = seen;
      // The rest put the light out: what they go on with is a scan of its own, its light first.
      if (rested && lightFirst()) return;
      if (seen && is === "label") see(seen);
    },
    /** `keepKind`: the light came on in mid-scan, which is no word about what the thing is: their own pick stays. */
    startOver: ({ keepKind = false }: { keepKind?: boolean } = {}) => {
      // The camera says only what changed, so what a running one sees is read again from here. One held still
      // starts as a scan does and says all it sees: what it last said may be the thing before.
      const seen = phase === "live" && state === "running" && !atRest.current ? view.current : null;
      forget();
      startWith(seen);
      setKind((now) => (keepKind && now?.byHand ? now : null));
      setStopped(null);
      setPhase(followed ? "live" : "file");
      // A camera that failed to start never ended, so nothing above changed: ask again all the same.
      if (typeof state === "object") setStarts((n) => n + 1);
    },
  };
}
