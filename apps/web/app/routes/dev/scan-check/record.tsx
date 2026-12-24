import type { Reading, ScannedField, ScanText } from "@caretook/data/domain";

import { useEffect, useRef, useState } from "react";
import { ReaderNotice, readerNoticeDue } from "~/components/scan";
import { Button } from "~/components/ui";
import { liveReading, READ_EVERY_MS } from "~/lib/scan/liveReading";
import { recorder, type RecordingHeader } from "~/lib/scan/recording";
import { useCapture } from "~/lib/scan/useCapture";
import { countRecordings, saveRecording } from "./recordFiles";
import { TARGET } from "./scanCheck";

// The label check's Record mode: one scan of a bottle, kept as the phone's reader gave it, to run again through
// the reading at any commit (lib/scan/recording.ts). The one screen that keeps what was read, and only in a check
// build. It draws plain rows of its own: the scan's field rows belong to its own screen.

/** The longest scan kept: it stops by itself then. */
const LIMIT_MS = 60_000;

const FIELDS = TARGET.fields.filter((field) => !field.quiet).map((field) => field.key);
/** "refillsLeft" as "Refills left": a check's screen, in no catalog. */
const nameOf = (key: string) => {
  const words = key.replace(/[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The phone's clock, read only as the reader speaks and as the scan is read, never while drawing. */
const now = () => performance.now();

const NOTHING: Reading<ScannedField> = { values: {}, unsure: [] };
/** Today where the phone is, as the target reads a fill date against it. */
const today = () => {
  const at = new Date();
  return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

const newScan = () => {
  const header: RecordingHeader = {
    appCommit: import.meta.env.VITE_SCAN_BUILD,
    userAgent: navigator.userAgent,
  };
  return {
    header,
    keeper: recorder({ day: today(), fields: FIELDS, header }),
    live: liveReading<ScannedField>(TARGET.knowsWord),
  };
};

type Step = "scanning" | "stopped" | "saving" | { saved: number } | { failed: string };

function OneRecording({ onAgain, onBack }: { onAgain: () => void; onBack: () => void }) {
  const [step, setStep] = useState<Step>("scanning");
  const [reading, setReading] = useState(NOTHING);
  const [marks, setMarks] = useState<readonly ScannedField[]>([]);
  const [coded, setCoded] = useState(false);
  // Nothing is saved before the reader has said anything: that would be an empty recording.
  const [begun, setBegun] = useState(false);
  // One scan's recorder and reading, made when first needed and touched only as the reader speaks, never drawn.
  const held = useRef<ReturnType<typeof newScan>>(null);
  const scan = () => (held.current ??= newScan());
  // What the rows show: the reading Done would hand over, as of the last read. It is the one kept.
  const shown = useRef(NOTHING);

  const { windowRef, state, reader } = useCapture({
    on: step === "scanning",
    onText: (text: ScanText) => {
      scan().live.see(text, scan().keeper.see(text, now()));
      if (scan().keeper.code()) setCoded(true);
    },
    onEnded: (why) => setStep({ failed: why }),
  });

  // Which reader read (the phone's system and model, its level, the camera's window), for the recording's header.
  useEffect(() => {
    if (reader) scan().header.reader = reader;
  }, [reader]);

  useEffect(() => {
    if (state !== "running") return;
    const timer = setInterval(() => {
      const at = scan().keeper.readAt(now());
      if (at === null) return;
      setBegun(true);
      scan().live.read(TARGET, at);
      shown.current = scan().live.final();
      setReading(shown.current);
      if (at >= LIMIT_MS) setStep("stopped");
    }, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [state]);

  const save = async () => {
    setStep("saving");
    try {
      await saveRecording(scan().keeper.finish(shown.current, coded ? [] : marks));
      setStep({ saved: await countRecordings() });
    } catch {
      setStep({ failed: "it could not be saved" });
    }
  };
  const mark = (key: ScannedField) =>
    setMarks((before) => (before.includes(key) ? before.filter((one) => one !== key) : [...before, key]));

  const failed =
    typeof step === "object" && "failed" in step
      ? step.failed
      : typeof state === "object"
        ? state.failed
        : null;
  const open = step === "scanning" || step === "stopped";
  return (
    <main className="flex h-dvh flex-col">
      <div ref={windowRef} className="h-2/5 shrink-0" />
      <div className="flex grow flex-col gap-3 overflow-y-auto bg-base-100 p-4">
        <h1 className="text-xl font-semibold">Record a scan</h1>
        {failed ? (
          <>
            <p>It stopped: {failed}. Nothing was kept.</p>
            <Button variant="primary" onClick={onAgain}>
              Try again
            </Button>
            <Button onClick={onBack}>Back</Button>
          </>
        ) : typeof step === "object" && "saved" in step ? (
          <>
            <p role="status">
              Saved. {step.saved} on this phone, until a cable fetches {step.saved === 1 ? "it" : "them"}.
            </p>
            <Button variant="primary" onClick={onAgain}>
              Record another
            </Button>
            <Button onClick={onBack}>Back</Button>
          </>
        ) : step === "saving" ? (
          <p role="status">Saving…</p>
        ) : (
          <>
            <p className="text-sm">
              {step === "stopped"
                ? "The camera is off."
                : "Turn the bottle as you would to read it. Text only is kept: no picture."}{" "}
              {coded
                ? "A printed label: its code says what is right."
                : "Tap a value that is wrong, or an empty field the label does have."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!open || !begun} onClick={() => void save()}>
                {coded ? "Save" : marks.length ? `Save with these ${marks.length} marked` : "All right"}
              </Button>
              {step === "scanning" && <Button onClick={() => setStep("stopped")}>Stop the camera</Button>}
              <Button onClick={onAgain}>Discard</Button>
            </div>
            <ul className="flex flex-col gap-1">
              {FIELDS.map((key) => {
                const value = reading.values[key];
                const marked = marks.includes(key);
                const said = value ?? (reading.unsure.includes(key) ? "not sure" : "nothing");
                return (
                  <li key={key}>
                    {coded ? (
                      <p className="px-3 py-1 text-sm">
                        {nameOf(key)}: {said}
                      </p>
                    ) : (
                      <Button block size="sm" pressed={marked} onClick={() => mark(key)}>
                        {nameOf(key)}: {said}
                        {marked && (value ? " · WRONG" : " · MISSING")}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}

/** Record mode: one recording after another, each a camera and a reading of its own. */
export function Record({ onBack }: { onBack: () => void }) {
  const [noticeDue, setNoticeDue] = useState(readerNoticeDue);
  const [turn, setTurn] = useState(0);
  if (noticeDue)
    return (
      <main className="h-dvh">
        <ReaderNotice titleId="notice" onStart={() => setNoticeDue(false)} />
      </main>
    );
  return <OneRecording key={turn} onAgain={() => setTurn(turn + 1)} onBack={onBack} />;
}
