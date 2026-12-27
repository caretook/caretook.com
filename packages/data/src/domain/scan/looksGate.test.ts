import { describe, expect, it } from "vitest";
import type { CutEnds, ScanLine } from "./scanText";
import { looksGate } from "./looksGate";
import { labelRules } from "./medicationRules";

// Made-up text at made-up places.

const rules = labelRules(["en", "es"]).directionsGate((text) => /topiramate/i.exec(text)?.[0] ?? null);

type Look = (ScanLine & CutEnds)[];
const box = (text: string, x: number, y: number, cut: CutEnds = {}): Look[number] => ({
  text,
  box: { x, y, width: 6 * text.length, height: 12 },
  ...cut,
});
/** Rows one under the other. */
const look = (...rows: string[]): Look => rows.map((text, i) => box(text, 0, 20 * i));

const asks = (text: string, ...looks: Look[]) => {
  const gate = looksGate();
  for (const one of looks) gate.add(one);
  return gate.asks(text, rules);
};

describe("the last gate on a live scan's directions", () => {
  it("lets directions stand that one look showed whole", () => {
    const whole = look("TOPIRAMATE 25 MG TAB", "CHEW 1 TABLET BY MOUTH", "TWICE DAILY", "QTY: 30");
    expect(asks("Chew 1 tablet by mouth twice daily", whole)).toBe(false);
    expect(asks("Chew 1 tablet by mouth twice daily", look("TWICE DAILY", "QTY: 30"), whole)).toBe(false);
    // A row of it in two boxes, the second a hair higher.
    const parted = [box("CHEW 1 TABLET", 0, 0), box("BY MOUTH", 84, -0.5), box("TWICE DAILY", 0, 20)];
    expect(asks("Chew 1 tablet by mouth twice daily", parted)).toBe(false);
  });

  it("asks where no one look showed the whole of them", () => {
    expect(
      asks("Chew 1 tablet by mouth twice daily", look("CHEW 1 TABLET BY MOUTH"), look("TWICE DAILY")),
    ).toBe(true);
    expect(asks("Chew 1 tablet daily")).toBe(true);
  });

  it.each([
    ["CHEW 1 TABLET", "BY MOUTH EVERY 8 HOURS", "FOR 7 DAYS"],
    ["TOMAR 1 TABLETA", "POR VIA ORAL CADA 12 HORAS", "POR 5 DIAS"],
  ])("asks where another look showed a time beside them: %s, %s", (left, right, below) => {
    const one = [box(left, 0, 0), box(below, 0, 20)];
    const other = [box(right, 6 * left.length + 6, 0), box(below, 0, 20)];
    expect(asks(`${left} ${below}`, one, other)).toBe(true);
    expect(asks(`${left} ${below}`, other, one)).toBe(true);
  });

  it("takes no other field's row, nor how long the medicine keeps, for a time they lack", () => {
    const rows = ["CHEW 1 TABLET BY MOUTH", "TWICE DAILY"];
    expect(asks(rows.join(" "), look(...rows, "USE WITHIN 14 DAYS"))).toBe(false);
    expect(asks(rows.join(" "), look("TOPIRAMATE 25 MG TAB", ...rows, "QTY: 30"))).toBe(false);
  });

  it.each(["GIVE 2 PUFFS BY EVERY NIGHT", "GIVE 2 PUFFS BY", "TOMAR 1 TABLETA POR CADA 8 HORAS"])(
    "asks where the way it is given is missing: %s",
    (text) => {
      expect(asks(text, look(text))).toBe(true);
    },
  );

  it.each([
    ["GIVE 75 ML TWICE DAILY", "GIVE 7 5 ML TWICE DAILY"],
    ["GIVE 25 ML TWICE DAILY", "GIVE 2.5 ML TWICE DAILY"],
    ["GIVE TWO PUFFS EVERY NIGHT", "GIVE TEN PUFFS EVERY NIGHT"],
  ])("asks where another look showed another number in its place: %s, %s", (text, other) => {
    expect(asks(text, look(text), look(other))).toBe(true);
    expect(asks(text, look(text), look(text, "QTY: 30"))).toBe(false);
  });

  it("asks where another look showed the row whose words a misread number swallowed", () => {
    const wrong = look("TAKE 180 MOUTH", "THREE TIMES DAILY");
    const right = look("TAKE 1 TABLET BY MOUTH", "THREE TIMES DAILY");
    expect(asks("TAKE 180 MOUTH THREE TIMES DAILY", wrong)).toBe(false);
    expect(asks("TAKE 180 MOUTH THREE TIMES DAILY", wrong, right)).toBe(true);
    expect(asks("TAKE 1 TABLET BY MOUTH THREE TIMES DAILY", right, look("TAKE 1 TABLET BY MOUTH"))).toBe(
      false,
    );
  });

  it("takes a number the edge of view cut for no other one", () => {
    const cut = [box("CHEW 1 TABLET EVERY 1", 0, 0, { cutRight: true })];
    expect(asks("CHEW 1 TABLET EVERY 12 HOURS", look("CHEW 1 TABLET EVERY 12 HOURS"), cut)).toBe(false);
  });

  it.each([
    "30 DAY SUPPLY",
    "DAYS SUPPLY: 90",
    "USE BEFORE 12/01/27",
    "SHAKE WELL BEFORE EACH USE",
    "OPEN 24 HOURS",
    "HOURS: MON-FRI 9-6 SAT 9-1",
    "TIME FOR A REFILL? CALL US",
    "EACH TABLET CONTAINS 25 MG",
    "AGITE BIEN ANTES DE USAR",
    "DESECHAR DESPUES DE 12/01/27",
  ])("takes a supply, a shake or a shop's hours for no time of a dose: %s", (row) => {
    const text = "CHEW 1 TABLET BY MOUTH";
    expect(asks(text, look(text, row))).toBe(false);
    // A dose's own time on the same row still counts.
    expect(asks(text, look(text, `TWICE DAILY  ${row}`))).toBe(true);
  });

  it("holds a new text against the newest looks only", () => {
    const text = "CHEW 1 TABLET DAILY";
    const others = Array.from({ length: 400 }, (_, i) => look(`LOT ${i}`));
    expect(asks(text, look(text), ...others)).toBe(true);
    expect(asks(text, ...others, look(text))).toBe(false);
  });

  it.each([
    "FOR 7 DAYS",
    "FOR 2 WEEKS",
    "EVERY 3 DAYS",
    "EVERY 3 WEEKS SUNDAY",
    "EVERY TWO MONTHS",
    "EVERY 6 HOURS: MAX 4",
    "OPEN 1 CAPSULE DAILY",
    "USE BEFORE 8 AM",
    "FINISH ALL IN 7 DAYS",
    "ONE EACH DAY. CONTAINS IRON",
    "FOR 7 DAYS. 30 DAY SUPPLY",
    "SHAKE WELL AND GIVE 5 ML EVERY NIGHT",
    "POR 7 DIAS",
    "TERMINE TODO EN 7 DIAS",
    "CADA 12 HORAS",
  ])("swallows no time of a dose with those rows: %s", (row) => {
    const text = "CHEW 1 TABLET BY MOUTH";
    expect(asks(text, look(text, row))).toBe(true);
  });
});
