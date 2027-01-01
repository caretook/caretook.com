import type { SheetChoice, UnitChoices } from "@caretook/data/schema";
import type { GroupRole } from "../../../../../test/fixtures";

import { DEFAULT_SYMPTOMS, symptomTypeId, VITAL_TYPES } from "@caretook/data/schema";
import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { cacheSettings } from "~/lib/app-shell/me";
import { parseJson } from "~/lib/core/json";
import { sheetSetOf } from "~/lib/booklet/sheetChoice";
import { CHOSEN_SHEET_VERSION, sheetCheckIns, sheetSide } from "~/lib/booklet/sheetMap";
import { applyLanguage } from "~/lib/i18n/language";
import { printedTimelineZSchema } from "@caretook/data/schema";
import { renderWithDevice } from "../../../../../test/device";
import { fx, sheetChoice, symptomType, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import * as booklet from "./route";
import { SHEET_SCALE } from "./WriteIn";

// The Timeline sheet a family made its own. A photo of a filled one is read by what its record says, so each box
// must stand where the map puts it for that, whatever was chosen.

/** One row a group, whatever its choice. */
const ROW_ID = "7c1d2e30-5a6b-4c7d-8e9f-0a1b2c3d0001";
const open = (choice: Partial<SheetChoice>, role: GroupRole = "owner") =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/booklet", module: booklet },
    url: `/app/groups/${TEST_GROUP.id}/booklet?pages=timeline`,
    role,
    bareDevice: true,
    fixtures: [
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role }),
      ...DEFAULT_SYMPTOMS.map((name) => symptomType(name)),
      sheetChoice(choice, { id: ROW_ID }),
    ],
  });
const ids = (names: readonly string[]) => names.map((name) => symptomTypeId(TEST_GROUP.id, name));
const SIX = ids([
  "Loss of appetite",
  "Nausea",
  "Shortness of breath",
  "Swelling",
  "Trouble sleeping",
  "Fatigue",
]);
const FULL: SheetChoice = { pain: true, symptoms: SIX, vitals: [...VITAL_TYPES] };
const CASES: Record<string, { choice: SheetChoice; set: Parameters<typeof sheetSide>[1] & object }> =
  Object.fromEntries(
    Object.entries({
      "symptoms only": { pain: true, symptoms: SIX, vitals: [] },
      "vitals only": { pain: false, symptoms: [], vitals: ["bloodPressure", "heartRate", "bloodGlucose"] },
      neither: { pain: false, symptoms: [], vitals: [] },
      "two lines of vitals": { pain: true, symptoms: SIX.slice(0, 4), vitals: VITAL_TYPES.slice(0, 6) },
      full: FULL,
    } satisfies Record<string, SheetChoice>).map(([name, choice]) => [
      name,
      {
        choice,
        set: {
          symptoms: choice.symptoms.length,
          pain: choice.pain,
          vitals: (choice.vitals as SheetChoice["vitals"]).map((type) => ({
            type,
            unit: type === "temperature" ? "f" : type === "bloodGlucose" ? "mg/dL" : null,
          })),
        },
      },
    ]),
  );

const sides = () => [...document.querySelectorAll<HTMLElement>("main [data-timeline-side]")];
const all = (root: ParentNode, selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const boxes = () => sides().flatMap((side) => all(side, "[data-sheet-box]"));

/** A unit of the map on the sheet as it prints, in CSS pixels; the sheet starts at its corner marks. */
const UNIT = SHEET_SCALE / 2;
const CORNER = 73.34;
const misplaced = (set: Parameters<typeof sheetSide>[1]) =>
  sides().flatMap((side) => {
    const from = side.getBoundingClientRect();
    return sheetSide(side.dataset.timelineSide as "front" | "back", set).boxes.flatMap(({ id, rect }) => {
      const at = side.querySelector(`[data-sheet-box="${id}"]`)?.getBoundingClientRect();
      if (!at) return [`${id}: not drawn`];
      const off = Math.max(
        Math.abs(at.left - from.left - (rect.x - CORNER) * UNIT),
        Math.abs(at.top - from.top - (rect.y - CORNER) * UNIT),
      );
      return off > 96 / 25.4 ? [`${id}: ${off.toFixed(1)}px off`] : [];
    });
  });

/** The words that run past their room, or onto a box. */
const crowded = () => {
  const range = document.createRange();
  return sides().flatMap((side) =>
    all(side, "[data-timeline-checkin]").flatMap((block) => {
      const inBlock = all(block, "[data-sheet-box], [data-sheet-words]").map((box) =>
        box.getBoundingClientRect(),
      );
      return all(block, "[data-sheet-label], [data-sheet-symptom] > span").flatMap((label) => {
        range.selectNodeContents(label);
        const words = range.getBoundingClientRect();
        const room = label.getBoundingClientRect();
        const wide = words.width > room.width + 0.5;
        // A line's own height is more than its letters: only what stands in its middle touches it.
        const middle = (words.top + words.bottom) / 2;
        const onBox = inBlock.some(
          (box) =>
            words.right > box.left + 0.5 &&
            words.left < box.right - 0.5 &&
            middle > box.top &&
            middle < box.bottom,
        );
        return wide || onBox ? [`${label.textContent}${wide ? " is too wide" : " is on a box"}`] : [];
      });
    }),
  );
};

const US = {
  temperature: "f",
  weight: "lb",
  glucose: "mg/dL",
  volume: "fl oz",
} satisfies Partial<UnitChoices>;
const METRIC = {
  temperature: "c",
  weight: "kg",
  glucose: "mmol/L",
  volume: "mL",
} satisfies Partial<UnitChoices>;

afterEach(async () => {
  vi.restoreAllMocks();
  await applyLanguage("en");
  await commands.media(null);
  cacheSettings(TEST_USER.id, { units: US });
});

describe("a sheet of what the family chose", () => {
  test.each(Object.keys(CASES))(
    "%s: its boxes stand where the map has them, and none besides",
    async (name) => {
      const { choice, set } = CASES[name]!;
      cacheSettings(TEST_USER.id, { units: { ...US, volume: "mL" } });
      await open(choice);
      await commands.media("print");
      const counts = sheetCheckIns(set);
      await expect
        .poll(() => sides().map((side) => all(side, "[data-timeline-checkin]").length))
        .toEqual([counts.front, counts.back]);
      // Weight and urine have a unit too, which the set here leaves out: it moves no box, and adds none to these.
      expect(misplaced(set)).toEqual([]);
      expect(boxes()).toHaveLength(
        sheetSide("front", set).boxes.length + sheetSide("back", set).boxes.length,
      );
      const words = new Set(all(document, "main [data-sheet-words]").map((one) => one.dataset.sheetWords));
      expect(words.has("otherSymptom")).toBe(set.symptoms > 0 || set.pain);
      expect(words.has("otherVital")).toBe(set.vitals.length > 0 && set.vitals.length < VITAL_TYPES.length);
    },
  );

  test.each([
    ["en", US],
    ["en", METRIC],
    ["es", US],
    ["es", METRIC],
  ] as const)("a full one's words keep to their room, in %s and %o", async (language, units) => {
    cacheSettings(TEST_USER.id, { units });
    await applyLanguage(language);
    await open(FULL);
    await commands.media("print");
    await expect.poll(() => all(document, "main [data-sheet-symptom]").length).toBe(6 * 5);
    await document.fonts.ready;
    await expect.poll(crowded).toEqual([]);
  });

  test("its record alone says where everything drawn on it is", async () => {
    vi.spyOn(window, "print").mockImplementation(() => undefined);
    const device = await open(FULL);
    await expect.element(page.getByRole("button", { name: "Print" })).toBeEnabled();
    await userEvent.click(page.getByRole("button", { name: "Print" }));
    const records = () =>
      device.query<{ layout_version: number; shown: string }>(
        "SELECT layout_version, shown FROM printed_sheet",
      );
    await expect.poll(async () => (await records()).length).toBe(1);
    const record = (await records())[0]!;
    const shown = printedTimelineZSchema.parse(parseJson(record.shown));
    expect(record.layout_version).toBe(CHOSEN_SHEET_VERSION);
    await commands.media("print");
    expect(misplaced(sheetSetOf(shown))).toEqual([]);
    expect(shown.sides.map(({ checkIns }) => checkIns.length)).toEqual([2, 3]);
  });

  test("another choice made meanwhile shows at once, and the code of the last print goes", async () => {
    vi.spyOn(window, "print").mockImplementation(() => undefined);
    const device = await open(FULL);
    await userEvent.click(page.getByRole("button", { name: "Print" }));
    await expect.poll(() => all(document, "main [data-sheet-code]").length).toBeGreaterThan(0);
    await device.sync(sheetChoice({ vitals: ["sleep"] }, { id: ROW_ID }));
    await expect.poll(() => all(document, "main [data-timeline-checkin]").length).toBe(7);
    expect(all(document, "main [data-sheet-symptom]")).toEqual([]);
    expect(all(document, "main [data-sheet-code]")).toEqual([]);
  });

  test.each(["caretaker", "viewer"] as const)("a %s prints it as chosen", async (role) => {
    await open({ vitals: ["weight"] }, role);
    await expect
      .poll(() => new Set(all(document, "main [data-timeline-unit]").map((one) => one.dataset.timelineUnit)))
      .toEqual(new Set(["weight"]));
  });
});
