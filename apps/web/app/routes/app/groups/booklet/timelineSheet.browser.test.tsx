import type { Fixture } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { commands } from "vitest/browser";
import { cacheSettings } from "~/lib/app-shell/me";
import { sheetSide } from "~/lib/booklet/sheetMap";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, symptomType, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { page as timelinePage } from "./pages/timeline";
import * as booklet from "./route";
import { SHEET_SCALE } from "./WriteIn";

// The booklet's Timeline sheet, a front and a back to fill in by hand. A photo of a filled one is read by the
// sheet's map, so what is drawn here stands where the map has it.

const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
const open = (fixtures: Fixture[] = []) =>
  renderWithDevice({
    route: ROUTE,
    url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${timelinePage.id}`,
    role: "owner",
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role: "owner" }), ...fixtures],
  });
const sideOf = (side: "front" | "back") =>
  document.querySelector<HTMLElement>(`main [data-timeline-side="${side}"]`);
const all = (root: ParentNode | null, selector: string) => [
  ...(root?.querySelectorAll<HTMLElement>(selector) ?? []),
];

/** The names over the squares of each check-in on both sides. */
const printedSymptoms = () =>
  all(document, "main [data-timeline-checkin]").map((block) =>
    all(block, "[data-sheet-symptom]").map((name) => name.textContent),
  );
const DRAWN = ["Dizziness", "Nausea", "Shortness of breath", "Swelling"];
const onEvery = (names: string[]) => Array.from({ length: 7 }, () => names);

/** A unit of the map on the sheet as it prints, in CSS pixels; the sheet starts at its corner marks. */
const UNIT = SHEET_SCALE / 2;
const CORNER = 73.34;
/** Each box further than a millimeter from its place in the map, or of another size. */
const misplaced = (side: "front" | "back") => {
  const sheet = sideOf(side)!;
  const from = sheet.getBoundingClientRect();
  return sheetSide(side).boxes.flatMap(({ id, rect }) => {
    const at = sheet.querySelector(`[data-sheet-box="${id}"]`)?.getBoundingClientRect();
    if (!at) return [`${id}: not drawn`];
    const off = Math.max(
      Math.abs(at.left - from.left - (rect.x - CORNER) * UNIT),
      Math.abs(at.top - from.top - (rect.y - CORNER) * UNIT),
      Math.abs(at.width - rect.width * UNIT),
      Math.abs(at.height - rect.height * UNIT),
    );
    return off > 96 / 25.4 ? [`${id}: ${off.toFixed(1)}px off`] : [];
  });
};

afterEach(async () => {
  await commands.media(null);
  cacheSettings(TEST_USER.id, { units: { temperature: "f" } });
});

describe("the Timeline sheet", () => {
  test("every square and digit's box stands at its place in the map, on both sides, and none besides", async () => {
    await open();
    await commands.media("print");
    await expect.poll(() => sideOf("back")).not.toBeNull();
    for (const side of ["front", "back"] as const) {
      expect(misplaced(side)).toEqual([]);
      expect(all(sideOf(side), "[data-sheet-box]")).toHaveLength(sheetSide(side).boxes.length);
    }
    expect(all(sideOf("front"), "[data-timeline-checkin]")).toHaveLength(3);
    expect(all(sideOf("front"), "[data-timeline-handoff]")).toHaveLength(1);
    expect(all(sideOf("front"), "[data-booklet-new-todo]")).toHaveLength(3);
    expect(all(sideOf("back"), "[data-timeline-checkin]")).toHaveLength(4);
    expect(all(sideOf("back"), "[data-timeline-handoff], [data-booklet-new-todo]")).toEqual([]);
    expect(all(sideOf("front"), "[data-timeline-back]")).toEqual([]);
    expect(all(sideOf("back"), "[data-timeline-back]")).toHaveLength(1);
  });

  test("its squares for who wrote it are the members' who can add entries, a viewer's never", async () => {
    await open([
      fx.person({ name: "Ben Ortiz", role: "caretaker" }),
      fx.person({ name: "Ada Vale", role: "viewer" }),
    ]);
    const names = (side: "front" | "back") =>
      all(sideOf(side), "[data-sheet-person]").map((one) => one.textContent?.trim());
    await expect.poll(() => names("front").some((one) => one === "BO Ben Ortiz")).toBe(true);
    expect(names("front")).toHaveLength(2);
    expect(names("front").join()).not.toContain("Ada Vale");
    expect(names("back")).toEqual(names("front"));
  });

  test("its symptom squares are the four the group logged most this month; the drawn four until then", async () => {
    const logged = (name: string, times: number, hours = 1) =>
      Array.from({ length: times }, (_, n) => fx.symptom({ name, occurredAt: hoursAgo(hours + n) }));
    await open([
      ...["Cough", "Rash", "Itching", "Fever", "Chills", "Pain"].map((name) => symptomType(name)),
      ...logged("Rash", 4),
      ...logged("Cough", 3),
      ...logged("Pain", 5),
      ...logged("Chills", 2),
      ...logged("Itching", 1),
      // Longer ago than a month.
      ...logged("Fever", 6, 24 * 40),
    ]);
    await expect.poll(printedSymptoms).toEqual(onEvery(["Rash", "Cough", "Chills", "Itching"]));
  });

  test("a group with no symptoms yet prints the drawn four", async () => {
    await open([symptomType("Cough")]);
    await expect.poll(printedSymptoms).toEqual(onEvery(DRAWN));
  });

  test("a name too long for its room is shortened to fit and moves no square", async () => {
    const long = "Tingling and numbness in the left hand and all of its fingers after waking";
    await open([symptomType(long), fx.symptom({ name: long, occurredAt: hoursAgo(1) })]);
    await commands.media("print");
    await expect.poll(() => printedSymptoms()[0]?.[0]).toMatch(/^Tingling and .*…$/);
    const name = sideOf("front")!.querySelector<HTMLElement>("[data-sheet-symptom='1']")!;
    const next = sideOf("front")!.querySelector("[data-sheet-box='front.1.symptom.2']")!;
    expect(name.getBoundingClientRect().right).toBeLessThan(next.getBoundingClientRect().left);
    expect(misplaced("front")).toEqual([]);
  });

  test("the temperature's boxes are in the account's unit", async () => {
    cacheSettings(TEST_USER.id, { units: { temperature: "c" } });
    await open();
    await expect
      .poll(
        () =>
          new Set(all(document, "main [data-timeline-unit='temperature']").map((unit) => unit.textContent)),
      )
      .toEqual(new Set(["°C"]));
  });
});
