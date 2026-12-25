import { useEffect, useRef, useState } from "react";
import { type DisplayModelPlugin, readAll, type ReadDone } from "./displayModelRead";
import { Button } from "~/components/ui";
import { PHOTOS_FOLDER, SET_NAMES, SETS, SETS_FOLDER } from "./displayTryNames";

// A try, in the label check alone and only in the build made against the iOS 27 kit
// (ios/App/App/DisplayModel.swift): the phone's own model reads every kept display photo three times, and what
// it said is written beside the photos for the Mac to fetch and score (`pnpm scan:display-try`, then
// `pnpm scan:read-displays`). A set of pictures copied in from the Mac is read the same way, a button a set, its
// answers kept in the set's own folder. This page learns counts only. The read keeps the screen on, waits while
// the app is away, and goes on where it stopped (displayModelRead.ts).

/** How often each photo is asked: a reading counts as sure only when every answer agrees. */
const RUNS = 3;

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayModel: DisplayModelPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayModel: registerPlugin<DisplayModelPlugin>("DisplayModel"),
  })));

/** Keeps the phone's screen on, or lets it sleep again, where this build can (the one made on GitHub). */
export async function keepAwake(on: boolean): Promise<void> {
  try {
    await (await load()).DisplayModel.awake({ on });
  } catch {
    // Another build: the screen follows the phone's own setting.
  }
}

/** Answers once the app is in front: at once, or when the person comes back to it. */
const inFront = () =>
  new Promise<void>((resolve) => {
    if (document.visibilityState === "visible") return resolve();
    const back = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", back);
      resolve();
    };
    document.addEventListener("visibilitychange", back);
  });

function doneLine(done: Exclude<ReadDone, { failed: string }>): string {
  const waits = done.photos - done.skipped - done.read - done.unread;
  return (
    (done.stopped ? "Stopped" : "Done") +
    ` in ${Math.round(done.seconds)} s: ${done.read} of ${done.photos} photos read now` +
    (done.skipped ? `, ${done.skipped} answered before` : "") +
    `, ${done.answers} answers, ${done.failures} without an answer` +
    (done.unread ? `, ${done.unread} photos that couldn't be opened` : "") +
    (done.unwritten ? `, ${done.unwritten} photos whose answers couldn't be kept` : "") +
    (waits > 0 ? `. ${waits} still wait: tap again to go on.` : ". The answers are scored on your Mac.")
  );
}

const FAILED: Record<string, string> = {
  backup: "Stopped: the phone couldn't confirm the photos' folder stays out of its backups.",
  unavailable: "The phone's own model isn't ready on this phone.",
};

export function DisplayModelLook() {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reading = useRef(false);
  const away = useRef(false);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    const seen = () => {
      if (document.visibilityState !== "visible") away.current = true;
    };
    document.addEventListener("visibilitychange", seen);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      // Leaving this screen stops the read after the photo in hand, and the phone may sleep again.
      left.current = true;
      void keepAwake(false);
    };
  }, []);

  async function read(folder: string) {
    if (reading.current) return;
    reading.current = true;
    setBusy(true);
    setSaid("Reading… the screen stays on by itself. Leave the app and it waits for you.");
    try {
      const done = await readAll((await load()).DisplayModel, folder, RUNS, {
        say: setSaid,
        inFront,
        wasAway: () => {
          const was = away.current;
          away.current = false;
          return was;
        },
        left: () => left.current,
      });
      setSaid("failed" in done ? (FAILED[done.failed] ?? `Stopped (${done.failed}).`) : doneLine(done));
    } catch {
      setSaid("This build can't ask the phone's model (it needs the build made on GitHub).");
    } finally {
      reading.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <Button
        variant="primary"
        className="min-h-16 text-xl"
        disabled={busy}
        onClick={() => void read(PHOTOS_FOLDER)}
      >
        {busy ? "Reading…" : "Read my kept photos"}
      </Button>
      <div className="flex flex-wrap gap-2">
        {SETS.map((set) => (
          <Button key={set} disabled={busy} onClick={() => void read(`${SETS_FOLDER}/${set}`)}>
            {SET_NAMES[set]}
          </Button>
        ))}
      </div>
      {said && <p role="status">{said}</p>}
    </section>
  );
}
