import { describe, expect, test } from "vitest";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { renderWithDevice } from "../../../../../test/device";
import { fx, pgJson, TEST_GROUP } from "../../../../../test/fixtures";
import { waitUntil } from "../../../../../test/found";
import * as entryRoute from "./route";

// A lab report's values on its page and on paper.

const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };
const path = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;

const PANEL = fx.labResults({
  title: "Metabolic panel",
  details: pgJson({
    results: [
      { name: "Sodium", value: 131, unit: "mmol/L", low: 135, high: 145 },
      { name: "Potassium", value: 4.1, unit: "mmol/L", low: 3.5, high: 5 },
      { name: "Glucose", value: 92, unit: "mg/dL", low: 70, high: 99 },
    ],
  }),
});
const LINES = [
  ["Sodium", "131 mmol/L", "Low", "Normal range 135 to 145"],
  ["Potassium", "4.1 mmol/L", "Normal range 3.5 to 5"],
  ["Glucose", "92 mg/dL", "Normal range 70 to 99"],
];

const SECTION = () => document.querySelector<HTMLElement>('main header [data-region="lab-results"]');
const PRINT = () => document.querySelector<HTMLElement>('[data-print-entry] [data-print="results"]');
/** Each result's parts, in the order shown. */
const lines = (within: HTMLElement | null) =>
  [...(within?.querySelectorAll("li") ?? [])].map((li) =>
    [...li.querySelectorAll("span, p:not(:first-child)")].map((el) => el.textContent),
  );

describe("a report's values", () => {
  test.each(["caretaker", "viewer"] as const)(
    "a %s sees each value, its range and a flag on the low one alone, on screen and on paper",
    async (role) => {
      await renderWithDevice({ route: ROUTE, url: path(PANEL.id), fixtures: [PANEL], role });
      await waitUntil(() => lines(SECTION()).length === 3, "the Results section");
      expect(lines(SECTION())).toEqual(LINES);
      expect(SECTION()?.querySelector("[data-section-toggle]")?.getAttribute("aria-expanded")).toBe("true");
      await expect.poll(() => lines(PRINT())).toEqual(LINES);
      // Only who may change the values may scan a report into them.
      await expect.poll(() => !!document.querySelector("main [data-scan-button]")).toBe(role === "caretaker");
      // And nobody while its flag is off.
      setFlagOverride("labScan", false);
      await expect.poll(() => !!document.querySelector("main [data-scan-button]")).toBe(false);
      clearFlagOverrides();
    },
  );

  test.each([
    ["text-only lab results show a viewer", "viewer", fx.labResults({ text: "All normal" })],
    ["a note shows a caretaker", "caretaker", fx.note({ text: "All normal" })],
  ] as const)("%s no Results", async (_, role, entry) => {
    const device = await renderWithDevice({ route: ROUTE, url: path(entry.id), fixtures: [entry], role });
    await waitUntil(() => !!document.querySelector("[data-print-entry]"), "the entry");
    await device.settle();
    expect([SECTION(), PRINT()]).toEqual([null, null]);
  });
});
