import { useRef, useState } from "react";
import { Button } from "~/components/ui";
import { PHOTOS_FOLDER, SET_NAMES, SETS, SETS_FOLDER } from "./displayTryNames";

// A try, in the label check alone and only in the build made against the iOS 27 kit
// (ios/App/App/DisplayModel.swift): the phone's own model reads every kept display photo three times, and what
// it said is written beside the photos for the Mac to fetch and score (`pnpm scan:display-try`, then
// `pnpm scan:read-displays`). A set of pictures copied in from the Mac is read the same way, a button a set, its
// answers kept in the set's own folder. This page learns counts only.

/** How often each photo is asked: a reading counts as sure only when every answer agrees. */
const RUNS = 3;

type Read =
  | { photos: number; answers: number; failures: number; unwritten: number; seconds: number }
  | { failed: string };
type DisplayModelPlugin = { readKept(options: { folder: string; runs: number }): Promise<Read> };

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplayModel: DisplayModelPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplayModel: registerPlugin<DisplayModelPlugin>("DisplayModel"),
  })));

const FAILED: Record<string, string> = {
  backup: "Stopped: the phone couldn't confirm the photos' folder stays out of its backups.",
  unavailable: "The phone's own model isn't ready on this phone.",
};

export function DisplayModelLook() {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reading = useRef(false);

  async function read(folder: string) {
    if (reading.current) return;
    reading.current = true;
    setBusy(true);
    setSaid("Reading… this can take several minutes. Keep this screen open.");
    try {
      const done = await (await load()).DisplayModel.readKept({ folder, runs: RUNS });
      if ("failed" in done) setSaid(FAILED[done.failed] ?? `Stopped (${done.failed}).`);
      else
        setSaid(
          `Done in ${Math.round(done.seconds)} s: ${done.photos} photos, ${done.answers} answers, ` +
            `${done.failures} without an answer` +
            (done.unwritten ? `, ${done.unwritten} photos whose answers couldn't be kept` : "") +
            ". The answers are scored on your Mac.",
        );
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
