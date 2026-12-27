import { expect, it } from "vitest";
import * as here from "./medicationTarget";
import { drugNames, matchDrug, nearDrug, nearestDrugs } from "./drugMatch";

// `pnpm scan:compare` gives the folder of another commit's rules; with none, nothing runs.
const DIR = process.env.SCAN_COMPARE_DIR;

type Truth = string | null;
/** A row of refills, and the count it says. */
const REFILLS: [row: string, refills: Truth][] = [
  ["REFILLS: 2", "2"],
  ["REFILLS 2", "2"],
  ["2 REFILLS", "2"],
  ["REFILLS LEFT: 2", "2"],
  ["2 REFILLS LEFT", "2"],
  ["NO REFILLS", "0"],
  ["REFILLS: 0", "0"],
  ["RESURTIDOS: 2", "2"],
  ["SIN RESURTIDOS", "0"],
  ["2 RESURTIDOS", "2"],
  ["REFILLS:", null],
  ["REFILLS", null],
  ["REFILLS REMAINING: 2", "2"],
  ["REFILLS AUTH 2", "2"],
];
/** What else a row says beside them: its quantity and its fill date, where it has one. */
const BESIDE: [row: string, quantity: Truth, filled: Truth][] = [
  ["DAYS SUPPLY: 7", null, null],
  ["DAY SVPPLY 7", null, null],
  ["DAYZ SUPPLY 7", null, null],
  ["DAYS SUPLY 30", null, null],
  ["DAYS LEFT: 7", null, null],
  ["DAYS: 9", null, null],
  ["D.S. 7", null, null],
  ["DS 7", null, null],
  ["7 DAYS SUPPLY", null, null],
  ["7 DAY SVPPLY", null, null],
  ["30 DAYS", null, null],
  ["DIAS: 7", null, null],
  ["DIAS SUMIN. 7", null, null],
  ["QTY: 9", "9", null],
  ["QTY 30", "30", null],
  ["QTV: 9", null, null],
  ["QTY LEFT: 9", "9", null],
  ["CANT: 9", "9", null],
  ["9 TABS", null, null],
  ["# 9", null, null],
  ["STORE 12", null, null],
  ["STORE #12", null, null],
  ["CALL 9 TO 5", null, null],
  ["8AM-9PM", null, null],
  ["9 AM TO 5 PM", null, null],
  ["CALL 555-0142", null, null],
  ["CALL 1 800 555 0142", null, null],
  ["RX 6104427", null, null],
  ["RX# 6104427", null, null],
  ["TAKE 1 DAILY", null, null],
  ["MFR EXAMPLOR 3", null, null],
  ["PAGE 1 OF 3", null, null],
  ["FILLED 01/12/2026", null, "01/12/2026"],
  ["DATE FILLED: 01/12/2026", null, "01/12/2026"],
  ["EXP 03/04/2027", null, null],
  ["DISCARD AFTER 03/04/2027", null, null],
  ["USE BY 03/04/2027", null, null],
  ["ORDERED 01/02/2026", null, null],
  ["WRITTEN 01/02/2026", null, null],
  ["DOB 03/04/1950", null, null],
  ["REFILL BY 03/04/2027", null, null],
  ["LOT 4", null, null],
  ["RPH 3", null, null],
  ["PARTIAL 1", null, null],
  ["COPAY 5", null, null],
  ["$5", null, null],
  ["UNIT 5", null, null],
];

const NAMES = drugNames(["Lisinopril (Zestril)"]);
const KEYS = ["refillsLeft", "quantity", "lastFilledOn"] as const;

it.skipIf(!DIR)(
  "is wrong with no question mark on no made-up bottle that the other commit's rules read right or ask about",
  async () => {
    const there = (await import(/* @vite-ignore */ `${DIR}/scan/medicationTarget.ts`)) as typeof here;
    const [other, mine] = [there, here].map(({ medicationTarget }) =>
      medicationTarget({
        matchName: (text) => matchDrug(text, NAMES),
        nearestNames: (text) => nearestDrugs(text, NAMES),
        nearName: (text) => nearDrug(text, NAMES),
        lookUpBarcode: () => null,
        passes: [],
        now: () => new Date("2026-12-23T18:00:00Z"),
      }),
    );
    const worse: string[] = [];
    let [labels, both, mended] = [0, 0, 0];
    const look = (rows: string[], truth: Truth[]) => {
      labels++;
      const lines = ["LISINOPRIL 10 MG TABLET", ...rows].map((text) => ({ text }));
      const [before, now] = [other!, mine!].map((target) => target.read({ lines, barcodes: [] }));
      KEYS.forEach((key, i) => {
        const [was, is] = [before!, now!].map(
          ({ values, doubt }) =>
            values[key] !== undefined && !doubt?.includes(key) && values[key] !== truth[i],
        );
        if (was && is) both++;
        else if (was) mended++;
        else if (is) worse.push(`${key} ${now!.values[key]}, not ${truth[i]}: ${rows.join(" / ")}`);
      });
    };
    for (const [refills, count] of REFILLS)
      for (const [row, quantity, filled] of BESIDE) {
        const truth = [count, quantity, filled];
        for (const between of [" ", "  ", ". ", ", "]) {
          look([refills + between + row], truth);
          look([row + between + refills], truth);
        }
        look([refills, row], truth);
        look([row, refills], truth);
        for (const [more, its, day] of BESIDE) {
          if (more === row || (quantity && its) || (filled && day)) continue;
          const all = [count, quantity ?? its, filled ?? day];
          look([`${row} ${refills} ${more}`], all);
          look([`${refills} ${row} ${more}`], all);
        }
      }
    console.log(
      `${labels} labels; wrong with no "?": ${both} by both, ${mended} mended, ${worse.length} new`,
    );
    expect(labels).toBeGreaterThan(60_000);
    expect(worse.slice(0, 50)).toEqual([]);
  },
  600_000,
);
