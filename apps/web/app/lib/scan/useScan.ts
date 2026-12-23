import type { Reading, ScanLine, ScanText } from "@caretook/data/domain";
import type { FileRefusal } from "~/lib/documents/documentFile";
import type { CaptureFailure, StillText } from "~/lib/native/textCapture";
import type { OneReader, ScanFound, ScanMatch, ScreenReader } from "./scanFound";

import { cutParts, scanLinesText, whatIsIt } from "@caretook/data/domain";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { prepareFile } from "~/lib/documents/documentFile";
import { readPdf, readPicture } from "~/lib/native/textCapture";
import { liveReading, READ_EVERY_MS } from "./liveReading";
import { isOne } from "./scanFound";
import { sortScan } from "./sortScan";
import { useCapture } from "./useCapture";

/** The quicker, rougher live reading. */
const LIVE_FAST = false;
/** Every so many readings, the camera's text is weighed for what it is. */
const WEIGH_EVERY = 3;

type FileNote =
  | { kind: "noWords" | "unreadable" | "nothing" }
  | { kind: "pages"; read: number; pages: number }
  | { kind: "refused"; refusal: FileRefusal };
/** What the screen says: how far it is, or what went wrong. */
export type ScanNote =
  | FileNote
  | { kind: "starting" | "looking" | "readingFile" | "sorting" | "waiting" }
  /** The camera sees a whole page: a photo reads it, the moving camera doesn't. */
  | { kind: "page" }
  | { kind: "read"; count: number }
  | { kind: "stopped"; why: CaptureFailure };

type Phase = "live" | "readingFile" | "file" | "sorting";
type Words = Reading<string>;
const NOTHING: Words = { values: {}, unsure: [] };

/**
 * One scan: the camera, or a photo or PDF in its place, read by `readers` until `finish`. The camera follows the
 * first reader of one record, if there is one; a page of rows is read from a still only, and handed over as soon
 * as it is read. The text is in memory only, and goes when the scan ends, starts over or the app is left.
 * `ready`: whether the camera may start. `takesWords`: text that no reader finds its kind in is handed over
 * too, as words alone.
 */
export function useScan<Kind extends string>({
  readers,
  ready,
  takesWords = false,
  onDone,
}: {
  readers: readonly ScreenReader<Kind>[];
  ready: boolean;
  takesWords?: boolean;
  onDone: (found: ScanFound<Kind>) => void;
}) {
  const followed = readers.find(isOne) ?? null;
  const [phase, setPhase] = useState<Phase>(followed ? "live" : "file");
  /** The reader whose fields show: the camera's, or the one a file's text is most. */
  const [shown, setShown] = useState<OneReader<Kind> | null>(followed);
  const [reading, setReading] = useState(NOTHING);
  const [lines, setLines] = useState<readonly ScanLine[]>([]);
  const [fileNote, setFileNote] = useState<FileNote | null>(null);
  const [stopped, setStopped] = useState<CaptureFailure | null>(null);
  const [seesPage, setSeesPage] = useState(false);
  /** A file's record shows, for Done to hand over. */
  const [hasFile, setHasFile] = useState(false);
  const live = useRef(liveReading<string>(followed?.target.knowsWord));
  const file = useRef<{ text: StillText; matches: ScreenReader<Kind>[]; photo: boolean } | null>(null);
  const ticks = useRef(0);
  /** Rises when what is under way no longer counts. */
  const turn = useRef(0);

  const forget = () => {
    turn.current++;
    live.current = liveReading<string>(followed?.target.knowsWord);
    file.current = null;
    ticks.current = 0;
    setReading(NOTHING);
    setLines([]);
    setFileNote(null);
    setSeesPage(false);
    setHasFile(false);
    setShown(followed);
  };

  const { windowRef, state } = useCapture({
    on: ready && phase === "live" && !stopped && !!followed,
    fast: LIVE_FAST,
    onText: (text) => {
      live.current.see(text, performance.now());
      setLines(text.lines);
    },
    onEnded: (why) => {
      forget();
      setStopped(why);
    },
  });
  const failed = stopped ?? (typeof state === "object" ? state.failed : null);

  const tick = useEffectEvent(() => {
    if (!followed) return;
    const next = live.current.read(followed.target, performance.now());
    setReading((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
    if (ticks.current++ % WEIGH_EVERY) return;
    const most = whatIsIt(live.current.text(), readers)[0];
    setSeesPage(!!most && !isOne(most));
  });
  useEffect(() => {
    if (state !== "running") return;
    const timer = setInterval(tick, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);

  // The live camera ends by itself; a file's text and a pass under way have only this.
  const leave = useEffectEvent(() => {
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
   * are parts. A page's rows, a PDF's and pasted ones are whole.
   */
  const forOne = (reader: OneReader<Kind>, text: ScanText, photo: boolean): ScanText =>
    photo ? { ...text, lines: cutParts(text.lines, reader.target.knowsWord) } : text;

  /** Every reading of a still's text, the surest first; a record's fields by the phone's model where it has one. */
  const readingsOf = async (
    whole: ScanText,
    matches: readonly ScreenReader<Kind>[],
    photo: boolean,
  ): Promise<ScanMatch<Kind>[]> =>
    Promise.all(
      matches.map(async (reader): Promise<ScanMatch<Kind>> => {
        if (!isOne(reader)) return { kind: reader.kind, rows: "many", found: reader.target.readRows(whole) };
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

  const readFile = async (picked: Blob) => {
    forget();
    setStopped(null);
    setPhase("readingFile");
    const mine = turn.current;
    type Read = { text: StillText; photo: boolean };
    const read: Read | FileNote = await prepareFile(picked).then(
      async (prepared): Promise<Read | FileNote> => {
        if ("refusal" in prepared) return { kind: "refused", refusal: prepared.refusal };
        const pdf = prepared.mime === "application/pdf";
        const still = await (pdf ? readPdf : readPicture)(
          new Blob([prepared.bytes], { type: prepared.mime }),
        );
        return "text" in still ? { text: still.text, photo: !pdf } : { kind: "unreadable" };
      },
      () => ({ kind: "unreadable" }),
    );
    if (mine !== turn.current) return;
    if (!("text" in read)) {
      setPhase("file");
      return setFileNote(read);
    }
    await readText(read.text, read.photo);
  };

  /** Done: the record read so far. The moving camera never gives a page's rows. */
  const finish = async () => {
    if (!shown) return;
    setPhase("sorting");
    const mine = turn.current;
    if (file.current) {
      const { text, matches, photo } = file.current;
      const readings = await readingsOf(text, matches, photo);
      if (mine === turn.current) hand({ text: scanLinesText(text), readings });
      return;
    }
    const text = live.current.text();
    const sorted = await sortScan(shown.target, text, live.current.final());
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
      : failed
        ? { kind: "stopped", why: failed }
        : (fileNote ??
          (phase === "live" && seesPage
            ? { kind: "page" }
            : count
              ? { kind: "read", count }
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
    busy: phase === "readingFile" || phase === "sorting",
    lines,
    /** The reader whose fields show, with what it read. */
    shown,
    reading,
    /** Whether Done has a record to hand over: not while the camera sees a whole page. */
    canFinish: !!shown && (phase === "file" ? hasFile : phase === "live" && !seesPage),
    note,
    readFile,
    readText,
    finish,
    startOver: () => {
      forget();
      setStopped(null);
      setPhase(followed ? "live" : "file");
    },
  };
}
