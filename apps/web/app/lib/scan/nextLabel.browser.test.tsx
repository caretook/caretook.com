import type { ScannedMedication } from "@caretook/data/domain";
import type { ScanFound } from "./scanFound";

import { drugNames } from "@caretook/data/domain";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { capture, onPhone } from "../../../test/standInCapture";
import { medicationReaders } from "../medications/medicationReaders";
import { READ_EVERY_MS } from "./liveReading";
import { useScan } from "./useScan";

// From one bottle to the next after "Done, scan another", through the scan's own loop and the label's real reader.
// The next scan starts at once from nothing, whatever is in view (the user, 2026-12-28: "we don't wait to be sure
// of anything we assume the user isn't stupid").

vi.mock("@capacitor/core", () => import("../../../test/standInCapture"));

const LAST = [
  "MAPLE EXAMPLE PHARMACY",
  "RX# 6104427",
  "LISINOPRIL 10 MG TABLET",
  "TAKE 1 TABLET BY MOUTH DAILY",
  "QTY: 30",
  "PRESCRIBER: A. PLACEHOLDER",
];
const OTHER = [
  "BRASS EXAMPLE PHARMACY",
  "RX# 7205538",
  "LISINOPRIL 10 MG TABLET",
  "TAKE 2 TABLETS TWICE DAILY",
  "QTY: 60",
  "PRESCRIBER: B. SAMPLE",
];
/** What only the last bottle says. */
const LASTS = /maple|6104427|placeholder|take 1 tablet|^30$/i;

const { label } = medicationReaders({
  names: drugNames(["Lisinopril", "Metformin"]),
  passes: [],
  labelWords: { label: (key) => key },
  contacts: [],
});

/** The scan's loop, each read made when the test says: nothing here waits on a clock. */
const start = async () => {
  onPhone();
  // Each way starts anew: the one before it is gone, its clock too.
  await cleanup();
  vi.restoreAllMocks();
  const [now, every] = [performance.now.bind(performance), window.setInterval.bind(window)];
  let ahead = 0;
  let tick = () => {};
  vi.spyOn(performance, "now").mockImplementation(() => now() + ahead);
  vi.spyOn(window, "setInterval").mockImplementation(((run: () => void, ms?: number) => {
    if (ms !== READ_EVERY_MS) return every(run, ms);
    tick = run;
    return 0;
  }) as typeof setInterval);
  onTestFinished(() => void vi.restoreAllMocks());
  const kept: ScannedMedication[] = [];
  const keep = (found: ScanFound<"medicationLabel">) => {
    const [one] = found.readings;
    if (one?.rows === "one") kept.push(one.draft as ScannedMedication);
  };
  let scan!: ReturnType<typeof useScan<"medicationLabel">>;
  const readers = [label];
  function Scan() {
    scan = useScan({ readers, ready: true, canCapture: true, loading: false, onDone: keep, onAnother: keep });
    return <div ref={scan.windowRef} style={{ width: 300, height: 300 }} />;
  }
  await render(<Scan />);
  await expect.poll(() => scan.running).toBe(true);
  const settled = async () => {
    // A message is a task of its own, as React's are, with none of a timer's least wait.
    for (let i = 0; i < 4; i++)
      await new Promise((done) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => (port1.close(), done(null));
        port2.postMessage(null);
      });
  };
  let at = 0;
  return {
    kept,
    scan: () => scan,
    /** So many reads of what is in view, turned a little at each; `until` ends them sooner. */
    reads: async (rows: readonly string[], times: number, until?: () => boolean) => {
      for (let i = 0; i < times && !until?.(); i++) {
        // A row by the edge comes and goes, so each is a look of its own.
        const seen = rows.length && at++ % 2 ? [...rows, "KEEP OUT OF REACH OF CHILDREN"] : rows;
        capture.show({ lines: seen.map((text) => ({ text })) });
        ahead += READ_EVERY_MS;
        tick();
        await settled();
      }
    },
    done: async () => {
      const had = kept.length;
      void scan.finish(true);
      await expect.poll(() => [kept.length, scan.running]).toEqual([had + 1, true]);
      await settled();
    },
  };
};

beforeEach(() => capture.reset());

describe("after Done, scan another", () => {
  test("a second bottle of the same medicine and strength is read at once, ends by itself, and has nothing of the first", async () => {
    const { kept, scan, reads, done } = await start();
    await reads(LAST, 80, () => scan().resting);
    expect(scan().resting).toBe(true);
    await done();
    // One short scan's time.
    await reads(OTHER, 15, () => scan().resting);
    expect(scan().resting).toBe(true);
    await done();
    expect(kept[1]).toMatchObject({ name: "Lisinopril", strength: "10 mg", rxNumber: "7205538" });
    expect(JSON.stringify(kept[1])).not.toMatch(LASTS);
  });

  test("what is in view as Done is tapped before the end is read, though the camera has nothing new to say of it", async () => {
    const { scan, reads, done } = await start();
    await reads(LAST, 3);
    expect(scan().resting).toBe(false);
    await done();
    expect(scan().lines.length).toBeGreaterThan(0);
    await reads(LAST, 80, () => scan().resting);
    expect(scan().reading.values).toMatchObject({ name: "Lisinopril", rxNumber: "6104427" });
  });
});
