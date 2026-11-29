import type { AllergyState } from "~/lib/medications/allergies";
import type { ConditionState } from "~/lib/profiles/conditions";

import { describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { PrintAllergies } from "./PrintAllergies";
import { PrintConditions } from "./PrintConditions";

// The printed allergies and conditions blocks, each rendered twice on one page
// (as the care booklet prints them on its front page and its medication list):
// no id repeats, and each section is named by the heading inside it.

const ALLERGIES: AllergyState = {
  kind: "recorded",
  allergies: [{ id: "a1", substance: "Penicillin", reaction: "hives", severity: "severe" }],
};
const CONDITIONS: ConditionState = {
  kind: "recorded",
  active: [
    { id: "c1", name: "Type 2 diabetes", status: "active", sinceYear: 2015, sinceMonth: null, note: null },
  ],
  past: [],
};

const sections = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];

describe("the printed allergies and conditions blocks", () => {
  test("twice on one page: every id is unique and each section is named by its own heading", async () => {
    await render(
      <>
        <PrintAllergies state={ALLERGIES} />
        <PrintConditions state={CONDITIONS} />
        <PrintAllergies state={ALLERGIES} />
        <PrintConditions state={CONDITIONS} />
      </>,
    );

    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const [sel, heading] of [
      ["[data-print-allergies]", "Allergies"],
      ["[data-print-conditions]", "Conditions"],
    ] as const) {
      const found = sections(sel);
      expect(found).toHaveLength(2);
      for (const section of found) {
        const labelledBy = section.getAttribute("aria-labelledby") ?? "";
        const label = document.getElementById(labelledBy);
        expect(label?.tagName).toBe("H2");
        expect(section.contains(label)).toBe(true);
        expect(label?.textContent?.trim()).toBe(heading);
      }
      expect(await page.getByRole("region", { name: heading, exact: true }).all()).toHaveLength(2);
    }
  });
});
