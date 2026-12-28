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
// real reader (how the last one's own turn ended made no difference): how long the last bottle stays with its
// number turned away, what lies between, and what comes.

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

/** Reads of the last bottle, its number turned away: gone before anything showed, and with its values on the screen. */
const STAYS = { "0.4 s": 2, "2.8 s": 14 };
/** Reads of nothing in view: none, and long enough for the last one to have gone. */
const GAPS = { "no gap": 0, "3 s": 15 };
const AWAY = without(LAST, "RX#");
/** The next bottle, by how its name is read, each with the last one's strength and with another, its number away. */
const NAMES = { clean: "METFORMIN ", marked: "METFORMLN ", unlisted: "ZORVEXA ", unread: "" };
const NEXT = Object.entries(NAMES).flatMap(([read, name]) =>
  ["10 MG", "500 MG"].map((strength) => ({
    way: `its name ${read}, ${strength}`,
    rows: without(named(`${name}${strength} TABLET`), "RX#"),
    // Neither a name nor a strength of its own: nothing tells it from the last one.
    tells: name !== "" || strength !== "10 MG",
  })),
);
NEXT.push({ way: "its number seen", rows: OTHER, tells: true });

describe("after Done, scan another", () => {
  for (const [gap, empty] of Object.entries(GAPS))
    for (const [seen, stay] of Object.entries(STAYS)) {
      const between = `the last one seen ${seen} more, ${gap} between`;
      const gone = gap === "3 s" && seen === "0.4 s";

      for (const { way, rows, tells } of NEXT)
        test(`the next bottle, ${way}: ${between}`, async () => {
          const { kept, scan, reads, done } = await start();
          await reads(LAST, 80, () => scan().resting);
          expect(scan().resting).toBe(true);
          await done();
          await reads(AWAY, stay);
          await reads([], empty);
          expect(scan().resting).toBe(false);
          const buzzed = capture.buzzes;
          // Three seconds of it alone, and nothing of the last one stands, sure or not.
          await reads(rows, 15);
          const { values } = scan().reading;
          const ofLast =
            way === "its number seen" ? LASTS : /lisinopril|maple|6104427|placeholder|take 1 tablet/i;
          expect(Object.values(values).join("\n")).not.toMatch(ofLast);
          await reads(rows, 80, () => scan().resting);
          expect(scan().resting).toBe(tells || gone);
          // Its one ask at most, and its end.
          expect(capture.buzzes - buzzed).toBeLessThanOrEqual(2);
          await done();
          const next = kept[1]!;
          expect(
            JSON.stringify([
              next.name,
              next.nameRead,
              next.pharmacyName,
              next.prescriberName,
              next.quantity,
              next.directions,
            ]),
          ).not.toMatch(ofLast);
        });

      for (const [name, rows] of Object.entries({
        "its number shown": LAST,
        "its number away": AWAY,
        "its name cut": AWAY.map((row) => (row.startsWith("LISINOPRIL") ? "LISINOP" : row)),
      }))
        test(`the last one again, ${name}, is not offered: ${between}`, async () => {
          const { scan, reads, done } = await start();
          await reads(LAST, 80, () => scan().resting);
          await done();
          await reads(AWAY, stay);
          await reads([], empty);
          await reads(rows, 80, () => scan().resting);
          // Taken away before anything of it showed, it has gone: what is shown then is read, as it always was.
          expect(scan().resting).toBe(gone);
          if (rows === LAST && !gone) expect([scan().next, scan().reading.values]).toEqual([true, {}]);
        });
    }

  // Done in the next one's first moments, before the two are told apart.
  for (const [read, name] of Object.entries(NAMES).slice(0, 3))
    for (const [after, times] of Object.entries({ "0.2 s": 1, "0.8 s": 4, "2 s": 10, "3 s": 15 }))
      for (const [seen, stay] of Object.entries(STAYS))
        test(`Done ${after} into the next bottle, its name ${read}, the last one seen ${seen} more`, async () => {
          const { kept, scan, reads, done } = await start();
          await reads(LAST, 80, () => scan().resting);
          await done();
          await reads(AWAY, stay);
          await reads(without(named(`${name}10 MG TABLET`), "RX#"), times);
          const { values, doubt = [] } = scan().reading;
          await done();
          const next = kept[1]!;
          const said = {
            name: next.name || next.nameRead?.text,
            strength: next.strength,
            pharmacyName: next.pharmacyName,
            prescriberName: next.prescriberName,
            directions: next.directions,
          };
          const ofLast = Object.entries(said).filter(([, value]) =>
            /lisinopril|maple|placeholder|take 1/i.test(value ?? ""),
          );
          const sure = (keys: string[]) => keys.filter((key) => !next.doubt?.includes(key as never));
          expect(sure(ofLast.map(([key]) => key))).toEqual([]);
          // A strength both have is no surer than the name it stands with.
          if (ofLast.length) expect(sure(["strength"])).toEqual([]);
          if (/lisinopril/i.test(values.name ?? ""))
            expect(sure(doubt.filter((key) => key in said))).toEqual([]);
        });
});
