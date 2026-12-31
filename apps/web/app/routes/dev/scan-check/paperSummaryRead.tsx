import type { PaperSummaryPlugin } from "./paperSummaryRun";

import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui";
import { PAPER_BUTTON, PAPER_FOLDER } from "./paperSummaryNames";
import { papersLine, summarizePapers } from "./paperSummaryRun";

// A measure, in the label check alone (B-3474): the phone's own model summarizes made-up papers the Mac sent,
// and what it said is written beside them for the Mac to fetch (`pnpm scan:paper-summaries`). This page learns
// counts and seconds only, and shows nothing the model said.

type Awake = { awake(options: { on: boolean }): Promise<void> };
/** Once, and in an object, never bare: a plugin is a proxy whose `then` never answers. */
let plugin: Promise<{ PaperSummary: PaperSummaryPlugin; DisplaySets: Awake }> | undefined;
const load = () =>
  (plugin ??= import("@capacitor/core").then(({ registerPlugin }) => ({
    PaperSummary: registerPlugin<PaperSummaryPlugin>("PaperSummary"),
    // The sets' plugin, by its name, for the one call that keeps the screen on.
    DisplaySets: registerPlugin<Awake>("DisplaySets"),
  })));

/** One read at a time, whichever mount of this screen began it: a read goes on to the end of its paper. */
const reading = { current: false };

/**
 * Summarizes every waiting paper, the screen kept on, and answers the line to show at its end. For this
 * screen's own button and for the sitting's one tap (displaySetRead.tsx).
 */
export async function runPapers(hooks: { say(line: string): void; left(): boolean }): Promise<string> {
  if (reading.current) return "A read is still finishing its paper. Try again in a moment.";
  reading.current = true;
  try {
    const { PaperSummary, DisplaySets } = await load();
    await DisplaySets.awake({ on: true }).catch(() => undefined);
    try {
      const done = await summarizePapers(PaperSummary, PAPER_FOLDER, {
        ...hooks,
        now: () => performance.now() / 1000,
        build: import.meta.env.VITE_SCAN_BUILD ?? "unknown",
      });
      return papersLine(done);
    } finally {
      await DisplaySets.awake({ on: false }).catch(() => undefined);
    }
  } catch {
    return "This build can't summarize a paper.";
  } finally {
    reading.current = false;
  }
}

export function PaperSummaryRead() {
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const left = useRef(false);

  useEffect(() => {
    left.current = false;
    return () => {
      // Leaving this screen stops the read after the paper in hand.
      left.current = true;
    };
  }, []);

  async function read() {
    setBusy(true);
    setSaid("Reading… the screen stays on by itself.");
    setSaid(await runPapers({ say: setSaid, left: () => left.current }));
    setBusy(false);
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Summarize with the phone's own model</h2>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void read()}>
          {PAPER_BUTTON}
        </Button>
      </div>
      {said && <p role="status">{said}</p>}
    </section>
  );
}
