import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui";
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
  keepPhoto,
  kept,
  outcomesOf,
  ownOutcome,
  readWay,
  takePhoto,
  type Verdict,
  VERDICT_NAMES,
  VERDICTS,
  withFailure,
  withSnap,
  withStill,
} from "./displayTry";

const BUILD: string = import.meta.env.VITE_SCAN_BUILD ?? "unknown";

/** `reads`: each way's rows once it has been read; a way not in it yet is still being read. */
type Step = "ready" | "camera" | { reads: Partial<Record<Arm, ArmRead>> };

/**
 * A measure: one photo of a device's screen, taken on the phone's own camera screen, read several ways, each
 * judged by the person in a tap. What was read is shown once and dropped; only how often each way was right is
 * kept, for the Mac to fetch.
 */
export function DisplayTry({ onBack }: { onBack: () => void }) {
  const [device, setDevice] = useState<Device>("thermometer");
  const [real, setReal] = useState(true);
  const [step, setStep] = useState<Step>("ready");
  const [judged, setJudged] = useState<Partial<Record<Arm, Verdict>>>({});
  const [result, setResult] = useState<DisplayTryResult>(() => emptyResult(BUILD));
  const [said, setSaid] = useState<string | null>(null);
  /** Rises with each photo and each way out: a reading that comes back for an older one is dropped. */
  const turn = useRef(0);
  const counts = useRef(result);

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

  /** Back to the start, whatever was under way: the photo is forgotten. */
  const leave = (why: string | null = null) => {
    turn.current += 1;
    void dropStill();
    setSaid(why);
    setStep("ready");
  };

  async function take() {
    if (step !== "ready") return;
    const mine = (turn.current += 1);
    setSaid(null);
    setStep("camera");
    const taken = await takePhoto();
    if (mine !== turn.current) return;
    if ("failed" in taken) {
      if (taken.failed === "cancelled") return leave();
      save(withFailure(counts.current, taken.failed));
      return leave(`No photo this time (${taken.failed}). Try once more.`);
    }
    save(withStill(counts.current, taken.by));
    setJudged({});
    // The readings page, always: each way is shown as it comes, or says why it couldn't be read.
    setStep({ reads: {} });
    for (const arm of ARMS) {
      const read = await readWay(arm);
      if (mine !== turn.current) return;
      setStep((now) => (typeof now === "object" ? { reads: { ...now.reads, [arm]: read } } : now));
    }
  }

  /** The judged photo is counted and kept, then forgotten here. */
  async function count(reads: Record<Arm, ArmRead>) {
    const counted = withSnap(counts.current, device, real, reads, judged);
    const note = {
      kind: "caretook-display-photo" as const,
      id: crypto.randomUUID(),
      build: BUILD,
      device,
      real,
      outcomes: outcomesOf(reads, judged),
    };
    const wasKept = await keepPhoto(note);
    save(wasKept ? { ...counted, keptPhotos: (counted.keptPhotos ?? 0) + 1 } : counted);
    leave(wasKept ? null : "Counted, but the photo couldn't be kept.");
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
          Compare with the device's screen. Ignore a clock, a date or a memory mark. Your taps are counted,
          and a photo you count is kept for your Mac.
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
        <Button variant="primary" disabled={!ready} onClick={() => void count(reads as Record<Arm, ArmRead>)}>
          {ready ? "Count it, next photo" : all ? "Tap one for each" : "Reading…"}
        </Button>
        <Button onClick={() => leave()}>Throw this one away</Button>
      </main>
    );
  }

  return (
    <main className="flex h-dvh flex-col gap-3 overflow-y-auto bg-base-100 p-4">
      <h1 className="text-xl font-semibold">Try a device's display</h1>
      <p className="text-sm">
        Take one photo of the device's screen with the phone's camera. After the photo, move and scale it so
        the screen fills the square, then Use Photo. Build {BUILD}; {total} counted.
      </p>
      <p className="text-sm">
        Photos you count are kept on this phone until your Mac fetches them, so the reading can be improved
        without new photos. They stay on your phone and your Mac: never committed, never sent anywhere else.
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
      {said && <p role="status">{said}</p>}
      <Button
        variant="primary"
        className="min-h-16 text-xl"
        disabled={step === "camera"}
        onClick={() => void take()}
      >
        {step === "camera" ? "The camera is open…" : "Take a photo"}
      </Button>
      {step === "camera" && <Button onClick={() => leave()}>Start over</Button>}
      <Button onClick={onBack}>Back</Button>
    </main>
  );
}
