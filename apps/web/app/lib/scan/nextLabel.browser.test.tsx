import type { ScannedMedication } from "@caretook/data/domain";
import type { ScanFound } from "./scanFound";

import { drugNames } from "@caretook/data/domain";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { capture, onPhone } from "../../../test/standInCapture";
import { medicationReaders } from "../medications/medicationReaders";
import { READ_EVERY_MS } from "./liveReading";
import { useScan } from "./useScan";

// Every way from one bottle to the next after "Done, scan another", through the scan's own loop and the label's
// real reader (how the last one's own turn ended made no difference): how long the last bottle stays with its number turned away, what lies between, and what comes.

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
const named = (drug: string) => OTHER.map((row) => (row.startsWith("LISINOPRIL") ? drug : row));
const without = (rows: string[], ...starts: string[]) =>
  rows.filter((row) => !starts.some((start) => row.startsWith(start)));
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

/** Reads of the last bottle, its number turned away: none, before anything shows, as it turns, and after its turn. */
const STAYS = [0, 5, 14, 70];
const GAPS = { none: 0, "1 s": 5, "3 s": 15 };
const NEXT = {
  "another name": { rows: named("METFORMIN 500 MG TABLET"), says: ["Metformin", "500 mg"] },
  "another name, no number": {
    rows: without(named("METFORMIN 500 MG TABLET"), "RX#"),
    says: ["Metformin", "500 mg"],
  },
  "another strength": { rows: named("LISINOPRIL 20 MG TABLET"), says: ["Lisinopril", "20 mg"] },
  "another strength, no number": {
    rows: without(named("LISINOPRIL 20 MG TABLET"), "RX#"),
    says: ["Lisinopril", "20 mg"],
  },
  "another number": { rows: OTHER, says: ["Lisinopril", "10 mg"] },
};

describe("after Done, scan another", () => {
  const away = without(LAST, "RX#");
  for (const [gap, empty] of Object.entries(GAPS))
    for (const stay of STAYS) {
      const way = `the last one seen ${stay} reads more, ${gap} between`;

      for (const [name, { rows, says }] of Object.entries(NEXT))
        test(`${name} is read alone and once: ${way}`, async () => {
          const { kept, scan, reads, done } = await start();
          await reads(LAST, 80, () => scan().resting);
          expect(scan().resting).toBe(true);
          await done();
          await reads(away, stay);
          await reads([], empty);
          expect(scan().resting).toBe(false);
          const buzzed = capture.buzzes;
          await reads(rows, 80, () => scan().resting);
          expect(scan().resting).toBe(true);
          // Its one ask at most, and its end.
          expect(capture.buzzes - buzzed).toBeLessThanOrEqual(2);
          await done();
          const next = kept[1]!;
          expect([next.name, next.strength]).toEqual(says);
          for (const value of [
            next.pharmacyName,
            next.prescriberName,
            next.quantity,
            next.rxNumber,
            next.directions,
          ])
            expect(value ?? "").not.toMatch(LASTS);
        });

      for (const [name, rows] of Object.entries({ shown: LAST, away }))
        test(`the last one is never offered again, its number ${name}: ${way}`, async () => {
          const { scan, reads, done } = await start();
          await reads(LAST, 80, () => scan().resting);
          await done();
          await reads(away, stay);
          await reads([], empty);
          await reads(rows, 80, () => scan().resting);
          // Taken away before anything of it showed, it has gone: what is shown then is read, as it always was.
          const gone = empty * READ_EVERY_MS >= 1500 && stay * READ_EVERY_MS < 2000;
          expect(scan().resting).toBe(gone);
          if (name === "shown" && !gone) expect([scan().next, scan().reading.values]).toEqual([true, {}]);
        });
    }
});
