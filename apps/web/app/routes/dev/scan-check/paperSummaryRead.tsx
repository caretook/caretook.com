import type { PapersDone, PaperSummaryPlugin } from "./paperSummaryRun";

import { useEffect, useRef, useState } from "react";
import { Button, ToggleField } from "~/components/ui";
import { PAPER_BUTTON, PAPER_FOLDER, PAPER_LOOK_MS } from "./paperSummaryNames";
import { keepReading, papersLine, summarizePapers } from "./paperSummaryRun";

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

/**
 * One read at a time, of papers or of pictures (displaySetRead.tsx), whichever mount of this screen began it: a
 * read goes on to the end of the one in hand, the phone's model answers one at a time, and a read's end lets the
 * screen sleep.
 */
export const reading = { current: false };
export const STILL_READING =
  "Another read is still going. Let it finish, or turn Keep reading off, and try again.";

type Hooks = { say(line: string): void; left(): boolean };

/** `body` with the screen kept on, alone; its line, or why it didn't run. */
async function alone(hooks: Hooks, body: (look: () => Promise<PapersDone>) => Promise<string>) {
  if (reading.current) return STILL_READING;
  reading.current = true;
  try {
    const { PaperSummary, DisplaySets } = await load();
    // Asked at every look and every paper: the camera's screen, closed again, lets the phone sleep.
    const stayOn = () => DisplaySets.awake({ on: true }).catch(() => undefined);
    const tries = new Map<string, number>();
    try {
      return await body(async () => {
        await stayOn();
        return summarizePapers(PaperSummary, PAPER_FOLDER, {
          left: () => hooks.left(),
          say: (line) => {
            void stayOn();
            hooks.say(line);
          },
          tries,
          now: () => performance.now() / 1000,
          build: import.meta.env.VITE_SCAN_BUILD ?? "unknown",
        });
      });
    } finally {
      await DisplaySets.awake({ on: false }).catch(() => undefined);
    }
  } catch {
    return "This build can't summarize a paper.";
  } finally {
    reading.current = false;
  }
}

/**
 * Summarizes every waiting paper, the screen kept on, and answers the line to show at its end. For this
 * screen's own button and for the sitting's one tap (displaySetRead.tsx).
 */
export const runPapers = (hooks: Hooks) => alone(hooks, async (look) => papersLine(await look()));

export function PaperSummaryRead() {
  const [said, setSaid] = useState<string | null>(null);
  /** `keep`: the switch's reading, which may still be finishing its paper after the switch went off. */
  const [busy, setBusy] = useState<"once" | "keep" | null>(null);
  const [keep, setKeep] = useState(false);
  const left = useRef(false);
  /** The switch as it stands now, for a read under way. */
  const keeping = useRef(false);
  /** Ends the wait between two looks at once. */
  const wake = useRef<() => void>(() => undefined);

  useEffect(() => {
    left.current = false;
    return () => {
      // Leaving this screen stops the read after the paper in hand.
      left.current = true;
      wake.current();
    };
  }, []);

  async function read() {
    setBusy("once");
    setSaid("Reading… the screen stays on by itself.");
    setSaid(await runPapers({ say: setSaid, left: () => left.current }));
    setBusy(null);
  }

  function turn(on: boolean) {
    keeping.current = on;
    setKeep(on);
    if (!on) wake.current();
    // Turned on again while the last paper is finishing, the read under way just goes on.
    else if (!busy) void readOn();
  }
  async function readOn() {
    setBusy("keep");
    const wait = () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, PAPER_LOOK_MS);
        wake.current = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    let renewed: boolean;
    do {
      setSaid("Reading… the screen stays on by itself.");
      /** Whether the read last saw the switch off: it is ending for that, and not by itself. */
      const seen = { off: false };
      const hooks = {
        say: setSaid,
        left: () => (seen.off = left.current || !keeping.current),
      };
      setSaid(await alone(hooks, (look) => keepReading(look, { ...hooks, wait })));
      // Turned on again after the read saw it off, while that read was still ending.
      renewed = seen.off && keeping.current && !left.current;
    } while (renewed);
    keeping.current = false;
    setKeep(false);
    setBusy(null);
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">Summarize with the phone's own model</h2>
      <div className="flex flex-wrap items-center gap-4">
        <Button disabled={busy !== null} onClick={() => void read()}>
          {PAPER_BUTTON}
        </Button>
        <ToggleField
          label="Keep reading"
          checked={keep}
          disabled={busy === "once"}
          onChange={(event) => turn(event.target.checked)}
        />
      </div>
      {said && <p role="status">{said}</p>}
    </section>
  );
}
