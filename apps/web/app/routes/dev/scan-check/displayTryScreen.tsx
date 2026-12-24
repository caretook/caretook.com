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
  emptyResult,
  keep,
  kept,
  ownOutcome,
  rowsInBox,
  snapDisplay,
  type Verdict,
  VERDICT_NAMES,
  VERDICTS,
  withFailure,
  withSnap,
} from "./displayTry";

const BUILD: string = import.meta.env.VITE_SCAN_BUILD ?? "unknown";

type Step = "frame" | "reading" | { reads: Record<Arm, ArmRead> };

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
  const lines = useRef<readonly ScanLine[]>([]);
  const frame = useRef<HTMLDivElement>(null);
  const pointing = step === "frame" || step === "reading";

  const { windowRef, state } = useCapture({
    on: pointing,
    onText: (text) => {
      lines.current = text.lines;
    },
  });
  useEffect(() => {
    void kept(BUILD).then(setResult);
  }, []);

  const save = (next: DisplayTryResult) => {
    setResult(next);
    void keep(next).catch(() => setSaid("Couldn't save the counts on this phone."));
  };

  async function snap() {
    const element = frame.current;
    if (!element || step !== "frame") return;
    const { x, y, width, height } = element.getBoundingClientRect();
    const box = { x, y, width, height };
    setSaid(null);
    setStep("reading");
    const live = rowsInBox(lines.current, box);
    const read = await snapDisplay(box);
    if ("failed" in read) {
      save(withFailure(result, read.failed));
      setSaid(`No photo: ${read.failed}. Try again.`);
      setStep("frame");
      return;
    }
    setJudged({});
    setStep({ reads: { live: { rows: live }, ...read.arms } });
  }

  const total = Object.values(result.snaps).reduce((sum, count) => sum + count, 0);

  if (typeof step === "object") {
    const { reads } = step;
    const open = ARMS.filter((arm) => ownOutcome(reads[arm]) === null);
    const ready = open.every((arm) => judged[arm]);
    return (
      <main className="flex h-dvh flex-col gap-3 overflow-y-auto bg-base-100 p-4">
        <h1 className="text-xl font-semibold">What each way read</h1>
        <p className="text-sm">
          Compare with the device's screen. Ignore a clock, a date or a memory mark. Nothing here is saved,
          only your taps are counted.
        </p>
        {ARMS.map((arm) => {
          const read = reads[arm];
          const own = ownOutcome(read);
          return (
            <section key={arm} className="flex flex-col gap-2 rounded-box border border-base-300 p-3">
              <h2 className="text-sm font-semibold">{ARM_NAMES[arm]}</h2>
              {own ? (
                <p className="text-muted">{own === "failed" ? "Couldn't be read" : "Read nothing"}</p>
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
            save(withSnap(result, device, real, reads, judged));
            setStep("frame");
          }}
        >
          {ready ? "Count it, next photo" : "Tap one for each"}
        </Button>
        <Button onClick={() => setStep("frame")}>Throw this one away</Button>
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
        {failed && <p role="alert">The camera stopped: {failed}. Go back and open this again.</p>}
        {said && <p role="status">{said}</p>}
        <Button
          variant="primary"
          className="min-h-16 text-xl"
          disabled={state !== "running" || step === "reading"}
          onClick={() => void snap()}
        >
          {step === "reading" ? "Reading…" : state === "running" ? "Take the photo" : "Starting the camera…"}
        </Button>
        <Button onClick={onBack}>Back</Button>
      </div>
    </main>
  );
}
