import type { Reading, ScanLine, ScanTarget, ScanText } from "@caretook/data/domain";
import type { FileRefusal } from "~/lib/documents/documentFile";
import type { CaptureFailure, StillText } from "~/lib/native/textCapture";

import { cutParts, FILL_FIRST } from "@caretook/data/domain";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { prepareFile } from "~/lib/documents/documentFile";
import { readPdf, readPicture } from "~/lib/native/textCapture";
import { liveReading, READ_EVERY_MS } from "./liveReading";
import { sortScan } from "./sortScan";
import { useCapture } from "./useCapture";

/** The quicker, rougher live reading. */
const LIVE_FAST = false;

type FileNote =
  | { kind: "noWords" | "unreadable" }
  | { kind: "pages"; read: number; pages: number }
  | { kind: "refused"; refusal: FileRefusal };
/** What the screen says: how far it is, or what went wrong. */
export type ScanNote =
  | FileNote
  | { kind: "starting" | "looking" | "readingFile" | "sorting" }
  | { kind: "read"; count: number }
  | { kind: "stopped"; why: CaptureFailure };

type Phase = "live" | "readingFile" | "file" | "sorting";

/**
 * One scan: the camera, or a photo or PDF in its place, read for `target` until
 * `finish`. The text is in memory only, and goes when the scan ends, starts
 * over or the app is left. `ready`: whether the camera may start.
 */
export function useScan<Key extends string, Draft>({
  target,
  ready,
  onDone,
}: {
  target: ScanTarget<Key, Draft>;
  ready: boolean;
  onDone: (draft: Draft) => void;
}) {
  const [nothing] = useState<Reading<Key>>({ values: {}, unsure: [] });
  const [phase, setPhase] = useState<Phase>("live");
  const [reading, setReading] = useState(nothing);
  const [lines, setLines] = useState<readonly ScanLine[]>([]);
  const [fileNote, setFileNote] = useState<FileNote | null>(null);
  const [stopped, setStopped] = useState<CaptureFailure | null>(null);
  const [starts, setStarts] = useState(0);
  const live = useRef(liveReading<Key>(target.knowsWord));
  const fileText = useRef<ScanText | null>(null);
  /** Rises when what is under way no longer counts. */
  const turn = useRef(0);

  const forget = () => {
    turn.current++;
    live.current = liveReading<Key>(target.knowsWord);
    fileText.current = null;
    setReading(nothing);
    setLines([]);
    setFileNote(null);
  };

  const { windowRef, state } = useCapture({
    on: ready && phase === "live" && !stopped,
    again: starts,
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
    const next = live.current.read(target, performance.now());
    setReading((now) => (JSON.stringify(now) === JSON.stringify(next) ? now : next));
  });
  useEffect(() => {
    if (state !== "running") return;
    const timer = setInterval(tick, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);

  // The live camera ends by itself; a file's text and a pass under way have only this.
  const leave = useEffectEvent(() => {
    if (phase === "live") return;
    forget();
    setPhase("live");
    setStopped("left");
  });
  useEffect(() => {
    const hidden = () => document.visibilityState === "hidden" && leave();
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, []);
  useEffect(() => () => void turn.current++, []);

  const readFile = async (file: Blob) => {
    forget();
    setStopped(null);
    setPhase("readingFile");
    const mine = turn.current;
    const read: { text: StillText } | FileNote = await prepareFile(file).then(
      async (prepared): Promise<{ text: StillText } | FileNote> => {
        if ("refusal" in prepared) return { kind: "refused", refusal: prepared.refusal };
        const pdf = prepared.mime === "application/pdf";
        const still = await (pdf ? readPdf : readPicture)(
          new Blob([prepared.bytes], { type: prepared.mime }),
        );
        if (!("text" in still)) return { kind: "unreadable" };
        // A photo of a bottle shows a side of its label: rows cut there are parts. A PDF's page is whole.
        // Not when filling first (`FILL_FIRST`): nothing is held back there.
        const whole = pdf || FILL_FIRST;
        const lines = whole ? still.text.lines : cutParts(still.text.lines, target.knowsWord);
        return { text: { ...still.text, lines } };
      },
      () => ({ kind: "unreadable" }),
    );
    if (mine !== turn.current) return;
    setPhase("file");
    if (!("text" in read)) return setFileNote(read);
    const { text } = read;
    if (!text.lines.length && !text.barcodes.length) return setFileNote({ kind: "noWords" });
    fileText.current = text;
    setReading(target.read(text));
    if (text.pagesRead < text.pages) setFileNote({ kind: "pages", read: text.pagesRead, pages: text.pages });
  };

  const finish = async () => {
    const text = fileText.current ?? live.current.text();
    const ending = fileText.current ? reading : live.current.final();
    setPhase("sorting");
    const mine = turn.current;
    const sorted = await sortScan(target, text, ending);
    if (mine !== turn.current) return;
    forget();
    onDone(target.toDraft(sorted));
  };

  const count = target.fields.filter(({ key, quiet }) => !quiet && reading.values[key] !== undefined).length;
  const note: ScanNote =
    phase === "readingFile" || phase === "sorting"
      ? { kind: phase }
      : failed
        ? { kind: "stopped", why: failed }
        : (fileNote ??
          (count
            ? { kind: "read", count }
            : { kind: phase === "live" && state !== "running" ? "starting" : "looking" }));

  return {
    windowRef,
    /** The camera shows: the lines it sees are `lines`. */
    running: phase === "live" && state === "running",
    /** The camera is the way in now, not a file. */
    live: phase === "live",
    busy: phase === "readingFile" || phase === "sorting",
    lines,
    reading,
    note,
    readFile,
    finish,
    startOver: () => {
      forget();
      setStopped(null);
      setPhase("live");
      // A camera that failed to start never ended, so nothing above changed: ask again all the same.
      if (typeof state === "object") setStarts((n) => n + 1);
    },
  };
}
