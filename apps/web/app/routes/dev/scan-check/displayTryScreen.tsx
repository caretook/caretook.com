import type { ScanLine } from "@caretook/data/domain";

import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui";
import { useCapture } from "~/lib/scan/useCapture";
import {
  type Arm,
  ARM_NAMES,
  type ArmRead,
  ARMS,
  type Device,
  DEVICE_NAMES,
  DEVICES,
  type DisplayTryResult,
  dropStill,
  emptyResult,
  keep,
  kept,
  ownOutcome,
  readWay,
  rowsInBox,
  snapDisplay,
  STILL_ARMS,
  type Verdict,
  VERDICT_NAMES,
  VERDICTS,
  withFailure,
  withSnap,
  withStill,
} from "./displayTry";

const BUILD: string = import.meta.env.VITE_SCAN_BUILD ?? "unknown";

/** `reads`: each way's rows once it has been read; a way not in it yet is still being read. */
type Step = "frame" | "snapping" | { reads: Partial<Record<Arm, ArmRead>> };

/**
 * A measure: one photo of a device's screen, read several ways, each judged by the person in a tap. What was read
 * is shown once and dropped; only how often each way was right is kept, for the Mac to fetch.
 */
export function DisplayTry({ onBack }: { onBack: () => void }) {
  const [device, setDevice] = useState<Device>("thermometer");
  const [real, setReal] = useState(true);
  const [step, setStep] = useState<Step>("frame");
  const [judged, setJudged] = useState<Partial<Record<Arm, Verdict>>>({});
  const [result, setResult] = useState<DisplayTryResult>(() => emptyResult(BUILD));
  const [said, setSaid] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const lines = useRef<readonly ScanLine[]>([]);
  const frame = useRef<HTMLDivElement>(null);
  /** Rises with each photo and each way out: a reading that comes back for an older one is dropped. */
  const turn = useRef(0);
  const counts = useRef(result);
  const pointing = step === "frame" || step === "snapping";

  const { windowRef, state } = useCapture({
    on: pointing,
    again,
    onText: (text) => {
      lines.current = text.lines;
    },
  });
  const save = (next: DisplayTryResult) => {
    counts.current = next;
    setResult(next);
    void keep(next).catch(() => setSaid("Couldn't save the counts on this phone."));
  };
  useEffect(() => {
    void kept(BUILD).then((before) => {
      counts.current = before;
      setResult(before);
    });
    return () => {
      turn.current += 1;
      void dropStill();
    };
  }, []);

  /** Back to the camera, whatever was under way: the still is forgotten. */
  const leave = (why: string | null = null) => {
    turn.current += 1;
    void dropStill();
    setSaid(why);
    setStep("frame");
  };

  async function snap() {
    const element = frame.current;
    if (!element || step !== "frame") return;
    const { x, y, width, height } = element.getBoundingClientRect();
    const box = { x, y, width, height };
    const mine = (turn.current += 1);
    setSaid(null);
    setStep("snapping");
    const live = rowsInBox(lines.current, box);
    const taken = await snapDisplay(box);
    if (mine !== turn.current) return;
    if ("failed" in taken) {
      save(withFailure(counts.current, taken.failed));
      // The camera is started afresh: after a failed photo its picture may stand still.
      setAgain((count) => count + 1);
      return leave(`No photo this time (${taken.failed}). The camera is starting again: try once more.`);
    }
    save(withStill(counts.current, taken.by));
    setJudged({});
    setStep({ reads: { live: { rows: live } } });
    // One way after another, each shown as it comes.
    for (const arm of STILL_ARMS) {
      const read = await readWay(arm);
      if (mine !== turn.current) return;
      setStep((now) => (typeof now === "object" ? { reads: { ...now.reads, [arm]: read } } : now));
    }
    void dropStill();
  }

  const total = Object.values(result.snaps).reduce((sum, count) => sum + count, 0);

  if (typeof step === "object") {
    const { reads } = step;
    const all = ARMS.every((arm) => reads[arm]);
    const ready = all && ARMS.every((arm) => ownOutcome(reads[arm]!) !== null || judged[arm]);
    return (
      <main className="flex h-dvh flex-col gap-3 overflow-y-auto bg-base-100 p-4">
        <h1 className="text-xl font-semibold">What each way read</h1>
        <p className="text-sm">
          Compare with the device's screen. Ignore a clock, a date or a memory mark. Nothing here is saved,
          only your taps are counted.
        </p>
        {ARMS.map((arm) => {
          const read = reads[arm];
          const own = read ? ownOutcome(read) : null;
          return (
            <section key={arm} className="flex flex-col gap-2 rounded-box border border-base-300 p-3">
              <h2 className="text-sm font-semibold">{ARM_NAMES[arm]}</h2>
              {!read ? (
                <p role="status" className="text-muted">
                  Reading…
                </p>
              ) : own ? (
                <p className="text-muted">
                  {own === "failed"
                    ? `Couldn't be read${"failed" in read ? ` (${read.failed})` : ""}`
                    : "Read nothing"}
                </p>
              ) : (
                <>
                  <ul className="font-mono text-3xl">
                    {"rows" in read && read.rows.map((row, i) => <li key={`${i} ${row}`}>{row}</li>)}
                  </ul>
                  <div className="grid grid-cols-3 gap-2">
                    {VERDICTS.map((verdict) => (
                      <Button
                        key={verdict}
                        variant={judged[arm] === verdict ? "primary" : undefined}
                        aria-pressed={judged[arm] === verdict}
                        onClick={() => setJudged((now) => ({ ...now, [arm]: verdict }))}
                      >
                        {VERDICT_NAMES[verdict]}
                      </Button>
                    ))}
                  </div>
                </>
              )}
            </section>
          );
        })}
        <Button
          variant="primary"
          disabled={!ready}
          onClick={() => {
            save(withSnap(counts.current, device, real, reads as Record<Arm, ArmRead>, judged));
            leave();
          }}
        >
          {ready ? "Count it, next photo" : all ? "Tap one for each" : "Reading…"}
        </Button>
        <Button onClick={() => leave()}>Throw this one away</Button>
      </main>
    );
  }

  const failed = typeof state === "object" ? state.failed : null;
  return (
    <main className="flex h-dvh flex-col">
      <div ref={windowRef} className="flex h-[45dvh] shrink-0 items-center justify-center">
        <div ref={frame} className="h-3/5 w-4/5 rounded-lg border-4 border-white shadow-[0_0_0_2px_black]" />
      </div>
      <div className="flex grow flex-col gap-3 overflow-y-auto bg-base-100 p-4">
        <p className="text-sm">
          Fit the device's screen in the box, hold still and take one photo. Build {BUILD}; {total} counted.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {DEVICES.map((one) => (
            <Button
              key={one}
              variant={device === one ? "primary" : undefined}
              aria-pressed={device === one}
              onClick={() => setDevice(one)}
            >
              {DEVICE_NAMES[one]}
            </Button>
          ))}
        </div>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            className="toggle"
            checked={!real}
            onChange={(event) => setReal(!event.target.checked)}
          />
          A picture of a device, not a real one
        </label>
        {failed && (
          <p role="alert">
            The camera stopped: {failed}.{" "}
            <button type="button" className="link" onClick={() => setAgain((count) => count + 1)}>
              Start it again
            </button>
          </p>
        )}
        {said && <p role="status">{said}</p>}
        <Button
          variant="primary"
          className="min-h-16 text-xl"
          disabled={state !== "running" || step === "snapping"}
          onClick={() => void snap()}
        >
          {step === "snapping"
            ? "Hold still…"
            : state === "running"
              ? "Take the photo"
              : "Starting the camera…"}
        </Button>
        {step === "snapping" && <Button onClick={() => leave("Stopped.")}>Stop</Button>}
        <Button onClick={onBack}>Back</Button>
      </div>
    </main>
  );
}
