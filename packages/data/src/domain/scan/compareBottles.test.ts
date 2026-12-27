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

/** Labels of a date that is not when it was filled, though most say a fill's word. */
const NOT_FILL = [
  "DISCARD 1 YEAR AFTER DATE FILLED:",
  "DISCARD 1 YEAR FROM FILL DATE",
  "DISCARD 6 MONTHS AFTER DISPENSED",
  "DISCARD AFTER",
  "EXP 1 YR AFTER FILL",
  "EXP",
  "USE WITHIN 1 YEAR OF FILL",
  "REFILL 30 DAYS AFTER FILL DATE",
  "REFILL DATE:",
  "NEXT FILL:",
  "NEXT FILL DATE",
  "PRIOR FILL",
  "PREVIOUS FILL DATE:",
  "FIRST FILLED",
  "INITIAL FILL",
  "EARLIEST FILL",
  "ORIG FILL DATE",
  "DATE WRITTEN",
  "VENCE 1 ANO DESPUES DE LA FECHA DE SURTIDO",
  "DESECHAR 1 ANO DESPUES DE SURTIDO",
  "PROXIMO SURTIDO:",
  "PRIMER SURTIDO",
  "SURTIDO ANTERIOR:",
];
const FILL = ["DATE FILLED:", "FILLED", "FILL DATE", "DISPENSED ON", "FECHA DE SURTIDO:", "SURTIDO"];
/** Five refills allowed, and two or none of them left, in the row's own words. */
const ALLOWED = [
  "REFILLS: 5",
  "REFILLS 5",
  "5 REFILLS",
  "REFILLS AUTHORIZED: 5",
  "ORIG REFILLS: 5",
  "RESURTIDOS: 5",
];
const LEFT: [row: string, refills: Truth][] = [
  ["REFILLS LEFT: 2", "2"],
  ["REFILLS REMAINING: 2", "2"],
  ["2 REFILLS LEFT", "2"],
  ["2 REFILLS REMAINING", "2"],
  ["LEFT: 2", "2"],
  ["(2 LEFT)", "2"],
  ["REMAINING 2", "2"],
  ["NO REFILLS LEFT", "0"],
  ["REFILLS LEFT: 0", "0"],
  ["RESURTIDOS RESTANTES: 2", "2"],
  ["QUEDAN 2 RESURTIDOS", "2"],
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
    // A day no order of month and day makes another of.
    const [right, wrong] = ["01/13/2026", "11/14/2026"];
    for (const label of NOT_FILL)
      for (const [row, quantity, filled] of [
        ["", null, null] as const,
        ["REFILLS: 2", null, null] as const,
        ...BESIDE,
      ]) {
        if (filled) continue;
        const refills = row.startsWith("REFILLS: 2") ? "2" : null;
        for (const other of [`${row} ${label} ${wrong}`.trim(), `${label} ${wrong} ${row}`.trim()]) {
          look([other], [refills, quantity, null]);
          for (const fill of FILL) {
            look([other, `${fill} ${right}`], [refills, quantity, right]);
            look([`${fill} ${right}`, other], [refills, quantity, right]);
          }
        }
        look([`${row} ${label}`.trim(), wrong], [refills, quantity, null]);
      }
    for (const allowed of ALLOWED)
      for (const [left, count] of LEFT) {
        look([`${allowed} ${left}`], [count, null, null]);
        look([allowed, left], [count, null, null]);
        // On a row of its own first, "LEFT: 2" may be anything's.
        const own = /REFILL|RESURT/.test(left);
        if (own) look([left, allowed], [count, null, null]);
        for (const [row, quantity, filled] of BESIDE) {
          const truth = [count, quantity, filled];
          look([`${allowed} ${left} ${row}`], truth);
          look([`${row} ${allowed} ${left}`], truth);
          look([allowed, left, row], truth);
          look([allowed, `${left} ${row}`], truth);
          look([`${allowed} ${row}`, left], truth);
          if (own) look([row, left, allowed], truth);
        }
      }
    console.log(
      `${labels} labels; wrong with no "?": ${both} by both, ${mended} mended, ${worse.length} new`,
    );
    expect(worse.slice(0, 50)).toEqual([]);
  },
  600_000,
);
