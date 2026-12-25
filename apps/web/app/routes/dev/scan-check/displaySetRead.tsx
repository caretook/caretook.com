import type { DisplaySetsPlugin } from "./displaySetRun";

import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui";
import { askPicture, displayModel, dropPicture, holdPicture } from "~/lib/native/displayPhoto";
import { DISPLAY_SET_NAMES, DISPLAY_SETS } from "./displaySetNames";
import { doneLine, readSet } from "./displaySetRun";

// A measure, in the label check alone: the app's own reader (the plugin every build has, asked as the app asks
// it) reads each picture of a set, a button a set, and what it said is written beside the pictures for the Mac
// to fetch and score (`pnpm scan:display-sets`). This page learns counts only, and shows no number read.

/** Once, and in an object, never bare: the plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ DisplaySets: DisplaySetsPlugin }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    DisplaySets: registerPlugin<DisplaySetsPlugin>("DisplaySets"),
  })));

const FAILED: Record<string, string> = {
  backup: "Stopped: the phone couldn't confirm the pictures' folder stays out of its backups.",
};
const NO_MODEL: Record<string, string> = {
  system: "The phone's own model needs a newer iOS than this phone has.",
  build: "This build can't ask the phone's model (it needs the build made on GitHub).",
  off: "Apple Intelligence is switched off on this phone.",
  notReady: "The phone's own model is still being fetched. Try again in a while.",
};

export function DisplaySetRead() {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reading = useRef(false);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      // Leaving this screen stops the read after the picture in hand.
      left.current = true;
    };
  }, []);

  async function read(folder: string) {
    if (reading.current) return;
    reading.current = true;
    setBusy(true);
    setSaid("Reading… the screen stays on by itself.");
    try {
      const here = await displayModel();
      if (!here.model) return setSaid(NO_MODEL[here.why] ?? "The phone's own model isn't on this phone.");
      const done = await readSet(
        (await load()).DisplaySets,
        { hold: holdPicture, ask: askPicture, drop: dropPicture, now: () => performance.now() / 1000 },
        folder,
        { say: setSaid, left: () => left.current },
      );
      setSaid("failed" in done ? (FAILED[done.failed] ?? `Stopped (${done.failed}).`) : doneLine(done));
    } catch {
      setSaid("This build can't read a set.");
    } finally {
      reading.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Read with the app's own reader</h2>
      <div className="flex flex-wrap gap-2">
        {DISPLAY_SET_NAMES.map((set) => (
          <Button key={set} disabled={busy} onClick={() => void read(DISPLAY_SETS[set].phone)}>
            {DISPLAY_SETS[set].button}
          </Button>
        ))}
      </div>
      {said && <p role="status">{said}</p>}
    </section>
  );
}
