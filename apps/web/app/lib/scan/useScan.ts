import type { Reading, ScanCue, ScanLine, ScanText } from "@caretook/data/domain";
import { errorKind } from "./barcode";
import type { FileRefusal } from "~/lib/documents/documentFile";
import type { CaptureFailure, StillText } from "~/lib/native/textCapture";
import type { OneReader, ScanFound, ScanMatch, ScreenReader } from "./scanFound";

import {
  cueFor,
  cutParts,
  FILL_FIRST,
  needsTurn,
  turnHelps,
  pastedText,
  scanLinesText,
  whatIsIt,
} from "@caretook/data/domain";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { optionalChunk } from "~/lib/app-shell/optionalChunk";
import { prepareFile } from "~/lib/documents/documentFile";
import { buzz, readPdf, readPicture } from "~/lib/native/textCapture";
import { liveReading, READ_EVERY_MS } from "./liveReading";
import { isOne } from "./scanFound";
import { sortScan } from "./sortScan";
import { useCapture } from "./useCapture";

/**
 * The website's PDF reader, with its package: asked for when a PDF is picked, never before, and not in the
 * apps' build at all (the build folds the target, and drops the import).
 */
const readWebPdf =
  import.meta.env.BUILD_TARGET === "native"
    ? null
    : (file: Blob) =>
        // A chunk the page does without: offline before its first use, or after a release, it can't be had,
        // and the page stays as it is, with what was typed on it (no reload for it).
        optionalChunk(() => import("./webPdf")).then(
          (reader) => reader.readWebPdf(file),
          (): { failed: "noReader" } => ({ failed: "noReader" }),
        );

/** The quicker, rougher live reading. */
const LIVE_FAST = false;
/** Every so many readings, the camera's text is weighed for what it is. */
const WEIGH_EVERY = 3;
/** How long the cue to turn it a little more stays, unless there is enough sooner. */
const TURN_SHOWS_MS = 6000;

type FileNote =
  | { kind: "noWords" | "unreadable" | "nothing" }
  /** A PDF whose pages are pictures, where only a PDF's own text can be read (the website). */
  | { kind: "picturePdf" }
  /** The website's PDF reader couldn't be fetched: the text can still be pasted. */
  | { kind: "noReader" }
  /** A paste past what is read at once: read in part, its unread end might change what the rest says. */
  | { kind: "tooLong" }
  | { kind: "pages"; read: number; pages: number }
  | { kind: "refused"; refusal: FileRefusal };
/** What the screen says: how far it is, or what went wrong. */
export type ScanNote =
  | FileNote
  | { kind: "starting" | "looking" | "readingFile" | "sorting" | "waiting" }
  /** A still is held until what the readers read with is here. */
  | { kind: "loading" }
  /** `cue`: what a live scan says of how far it is; a photo's or a PDF's record never has one. */
  | { kind: "read"; count: number; cue?: ScanCue }
  | { kind: "stopped"; why: CaptureFailure };

/**
 * What a scan remembers for its cue: when its first field was read, when it said to turn it on (once a scan),
 * and the needed fields' values with the moment they last changed.
 */
type Cued = {
  firstRead: number | null;
  turn: number | null;
  needed: string;
  neededSince: number;
  /** Since when a needed field has been read from a cut row, without a break. */
  cutSince: number | null;
  /** It has said to stop turning (`enough` or `check`): should that no longer hold, it says to turn again. */
  ended: boolean;
  /** What it said at the last read: a buzz comes with each new word to stop. */
  said: ScanCue | null;
};
const NOT_CUED: Cued = {
  firstRead: null,
  turn: null,
  needed: "",
  neededSince: 0,
  cutSince: null,
  ended: false,
  said: null,
};

const NO_PAUSE = { since: 0, stood: 0, missed: null };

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
 */
export function useScan<Kind extends string>({
  readers,
  ready,
  takesWords = false,
  canCapture = true,
  loading = false,
  onDone,
}: {
  readers: readonly ScreenReader<Kind>[];
  ready: boolean;
  takesWords?: boolean;
  canCapture?: boolean;
  loading?: boolean;
  onDone: (found: ScanFound<Kind>) => void;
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
   * While that question stands, the scan's own clock does too (`stood`, so far), or what was in view would count
   * as seen all that time; and the camera, which says only what changed, has its last word kept (`missed`).
   */
  const pause = useRef<{ since: number; stood: number; missed: ScanText | null }>(NO_PAUSE);
  const now = () => performance.now() - pause.current.stood;
  /** A file's record shows, for Done to hand over. */
  const [hasFile, setHasFile] = useState(false);
  const live = useRef(liveReading<string>(followed?.target.knowsWord));
  const file = useRef<{ text: StillText; matches: ScreenReader<Kind>[]; photo: boolean } | null>(null);
  const ticks = useRef(0);
  const [cue, setCue] = useState<ScanCue | null>(null);

  const cued = useRef<Cued>(NOT_CUED);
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

  const forget = () => {
    turn.current++;
    live.current = liveReading<string>(followed?.target.knowsWord);
    file.current = null;
    held.current = null;
    setHolding(false);
    ticks.current = 0;
    cued.current = NOT_CUED;
    setCue(null);
    setReading(NOTHING);
    setLines([]);
    setFileNote(null);
    setPage(null);
    pause.current = NO_PAUSE;
    setHasFile(false);
    setShown(followed);
  };

  const { windowRef, state } = useCapture({
    on: ready && phase === "live" && !stopped && !!followed,
    again: starts,
    fast: LIVE_FAST,
    onText: (text) => {
      if (page === "asked") return void (pause.current = { ...pause.current, missed: text });
      live.current.see(text, now());
      setLines(text.lines);
    },
    onEnded: (why) => {
      forget();
      setStopped(why);
    },
  });
  const failed = stopped ?? (typeof state === "object" ? state.failed : null);

  const tick = useEffectEvent(() => {
    if (!followed || page === "asked") return;
    const at = now();
    const next = live.current.read(followed.target, at);
    setReading((was) => (JSON.stringify(was) === JSON.stringify(next) ? was : next));
    const { fields } = followed.target;
    const needed = JSON.stringify(fields.map(({ key, needed }) => needed && next.values[key]));
    const was = cued.current;
    const times: Cued = {
      firstRead:
        was.firstRead ??
        (fields.some(({ key, quiet }) => !quiet && next.values[key] !== undefined) ? at : null),
      turn: was.turn,
      needed,
      neededSince: needed === was.needed ? was.neededSince : at,
      cutSince: needsTurn(fields, next) ? (was.cutSince ?? at) : null,
      ended: was.ended,
      said: null,
    };
    const due = cueFor(fields, next, {
      sinceFirstReadMs: times.firstRead === null ? null : at - times.firstRead,
      shownTurn: times.turn !== null,
      steadyMs: at - times.neededSince,
      cutMs: times.cutSince === null ? 0 : at - times.cutSince,
    });
    if (due === "turn") times.turn = at;
    else if (due) {
      times.ended = true;
      if (was.said !== due) void buzz();
    }
    times.said = due;
    cued.current = times;
    // The cue to turn stays a while, or until what it asked for has come, then goes quiet for the rest of the scan.
    const turning = times.turn !== null && at - times.turn < TURN_SHOWS_MS && turnHelps(fields, next);
    setCue(due ?? (turning || times.ended ? "turn" : null));
    if (page || ticks.current++ % WEIGH_EVERY) return;
    const most = whatIsIt(live.current.text(), readers)[0];
    if (!most || isOne(most)) return;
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
    if (phase === "live" || (phase === "file" && !hasFile && !fileNote)) return;
    forget();
    setPhase(followed ? "live" : "file");
    setStopped("left");
  });
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && leave();
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  useEffect(() => () => void turn.current++, []);

  /**
   * What a reader of one record gets of a still. A photo of a bottle shows a side of its label: rows cut there
   * are parts. A page's rows, a PDF's and pasted ones are whole, and so is everything when filling first.
   */
  const forOne = (reader: OneReader<Kind>, text: ScanText, photo: boolean): ScanText =>
    photo && !FILL_FIRST ? { ...text, lines: cutParts(text.lines, reader.target.knowsWord) } : text;

  /** Every reading of a still's text, the surest first; a record's fields by the phone's model where it has one. */
  const readingsOf = async (
    whole: ScanText,
    matches: readonly ScreenReader<Kind>[],
    photo: boolean,
  ): Promise<ScanMatch<Kind>[]> =>
    Promise.all(
      matches.map(async (reader): Promise<ScanMatch<Kind>> => {
        if (!isOne(reader))
          return {
            kind: reader.kind,
            rows: "many",
            found: reader.target.readRows(photo ? { ...whole, seen: true } : whole),
          };
        const text = forOne(reader, whole, photo);
        const sorted = await sortScan(reader.target, text, reader.target.read(text));
        return { kind: reader.kind, rows: "one", draft: reader.target.toDraft(sorted) };
      }),
    );

  const hand = (found: ScanFound<Kind>) => {
    forget();
    onDone(found);
  };

  /**
   * A still's text, from a photo, a PDF or a paste: weighed, then shown as a record or handed over as rows.
   * `photo`: it is a picture's, whose edge may have cut a label's rows.
   */
  const readText = async (text: StillText, photo = false) => {
    const mine = turn.current;
    setPhase("file");
    if (!text.lines.length && !text.barcodes.length) return setFileNote({ kind: "noWords" });
    const matches = whatIsIt(text, readers);
    const pages = text.pagesRead < text.pages ? { read: text.pagesRead, pages: text.pages } : undefined;
    const most = matches[0];
    if (!most && !takesWords) return setFileNote({ kind: "nothing" });
    if (!most || !isOne(most)) {
      setPhase("sorting");
      const readings = await readingsOf(text, matches, photo);
      if (mine !== turn.current) return;
      return hand({ text: scanLinesText(text), readings, ...(pages && { pages }) });
    }
    file.current = { text, matches, photo };
    setHasFile(true);
    setShown(most);
    setReading(most.target.read(forOne(most, text, photo)));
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
    void readText(waiting.text, waiting.photo).catch(() => {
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

  const readFile = async (picked: Blob) => {
    forget();
    setStopped(null);
    setPhase("readingFile");
    const mine = turn.current;
    type Read = { text: StillText; photo: boolean };
    const read: Read | FileNote = await prepareFile(picked)
      .then(async (prepared): Promise<Read | FileNote> => {
        if ("refusal" in prepared) return { kind: "refused", refusal: prepared.refusal };
        const pdf = prepared.mime === "application/pdf";
        if (!canCapture) {
          // The website reads a PDF's own text, and no picture.
          if (!pdf || !readWebPdf) return { kind: "refused", refusal: "notAllowedType" };
          const read = await readWebPdf(new Blob([prepared.bytes], { type: prepared.mime }));
          if ("text" in read) return { text: read.text, photo: false };
          if (read.failed === "noReader") return { kind: "noReader" };
          return { kind: read.failed === "picture" ? "picturePdf" : "unreadable" };
        }
        const still = await (pdf ? readPdf : readPicture)(
          new Blob([prepared.bytes], { type: prepared.mime }),
        );
        return "text" in still ? { text: still.text, photo: !pdf } : { kind: "unreadable" };
      })
      // Whatever fails on the way, the screen says so and stays as it is.
      .catch((): FileNote => ({ kind: "unreadable" }));
    if (mine !== turn.current) return;
    if (!("text" in read)) {
      setPhase("file");
      return setFileNote(read);
    }
    park(read.text, read.photo);
  };

  /** Done: the record read so far. The moving camera never gives a page's rows. */
  const finish = async () => {
    if (!shown) return;
    setPhase("sorting");
    const mine = turn.current;
    if (file.current) {
      const { text, matches, photo } = file.current;
      // A reader that fails says so, and the record read stays to try again: never left at "sorting".
      const readings = await readingsOf(text, matches, photo).catch(() => null);
      if (mine !== turn.current) return;
      if (!readings) {
        setPhase("file");
        return setFileNote({ kind: "unreadable" });
      }
      return hand({ text: scanLinesText(text), readings });
    }
    const text = live.current.text();
    // The phone's model failing leaves what the rules read: that is the record as shown.
    const read = live.current.final();
    const sorted = await sortScan(shown.target, text, read).catch((error: unknown) => {
      // Said, not dropped: only a fault in the rules lands here, and nothing else would tell.
      console.warn("Scan: sorting the record failed; what the rules read stands", errorKind(error));
      return read;
    });
    if (mine !== turn.current) return;
    hand({
      text: scanLinesText(text),
      readings: [{ kind: shown.kind, rows: "one", draft: shown.target.toDraft(sorted) }],
    });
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
              ? { kind: "read", count, ...(phase === "live" && state === "running" && cue && { cue }) }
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
    /** Where nothing can scan, a PDF's own text can still be read: on the website, not in an old phone's app. */
    pdfOnly: !canCapture && !!readWebPdf,
    busy: phase === "readingFile" || phase === "sorting" || holding,
    lines,
    /** The reader whose fields show, with what it read. */
    shown,
    reading,
    /** Whether Done has a record to hand over: not while the person is asked about a page. */
    canFinish: !!shown && (phase === "file" ? hasFile : phase === "live" && page !== "asked"),
    /** The camera sees a whole page, and the person is asked whether to take a photo of it. */
    asksPhoto: phase === "live" && state === "running" && page === "asked",
    /** On with the live scan: the question doesn't come back in it. */
    keepScanning: () => {
      const { since, stood, missed } = pause.current;
      pause.current = { since: 0, stood: stood + performance.now() - since, missed: null };
      setPage("kept");
      if (!missed) return;
      live.current.see(missed, now());
      setLines(missed.lines);
    },
    note,
    readFile,
    readPasted,
    finish,
    startOver: () => {
      forget();
      setStopped(null);
      setPhase(followed ? "live" : "file");
      // A camera that failed to start never ended, so nothing above changed: ask again all the same.
      if (typeof state === "object") setStarts((n) => n + 1);
    },
  };
}
