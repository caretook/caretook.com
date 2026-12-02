import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { fx } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { JUNE, openProfile, sections } from "./profileWorld";

// The profile's "Daily routine" band: each filled field under its label in
// the fixed order (meals, mobility, sleep, likes, dislikes), text kept with
// its line breaks, blanks left out, no edit control of its own. Empty, a
// viewer sees no band and a writer the line saying what to add. It reads the
// device's copy, so it shows offline too. The routine fields arrive the way
// sync brings them: a recipient row with the fields set.

const ROUTINE = {
  routineMeals: "Oatmeal at 8.\nSoft foods; no nuts.",
  routineMobility: "Walker indoors, wheelchair for outings.",
  routineSleep: "   ",
  likes: "Crossword puzzles, big band records",
  dislikes: "Loud television",
};

const onPage = () => !!document.querySelector("main [data-profile-header] h1");
const band = () => document.querySelector<HTMLElement>('main [data-section="routine"]');
const lines = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-section=routine] [data-routine]")].map((el) => ({
    id: el.dataset.routine,
    label: el.querySelector("dt")?.textContent?.trim(),
    value: el.querySelector("dd")?.textContent,
  }));

const FILLED_LINES = [
  { id: "routineMeals", label: "Meals", value: ROUTINE.routineMeals },
  { id: "routineMobility", label: "Mobility", value: ROUTINE.routineMobility },
  { id: "likes", label: "Likes", value: ROUTINE.likes },
  { id: "dislikes", label: "Dislikes", value: ROUTINE.dislikes },
];

describe("the daily routine band", () => {
  test("a viewer sees each filled field under its label, in order, after the note, with no edit control", async () => {
    const device = await openProfile({ role: "viewer" });
    await expect.poll(onPage).toBe(true);
    await device.sync(fx.recipient({ ...JUNE, ...ROUTINE }));
    await expect.poll(lines).toEqual(FILLED_LINES);
    await expect.element(getByCss('main [data-section="routine"] h2')).toHaveTextContent("Daily routine");
    const meals = await found(() => band()?.querySelector("dd"));
    expect(getComputedStyle(meals).whiteSpace).toBe("pre-line");
    expect(sections().indexOf("routine")).toBe(sections().indexOf("note") + 1);
    expect(band()?.querySelector("a, button")).toBeNull();
  });

  test("an empty routine shows no band to a viewer", async () => {
    await openProfile({ role: "viewer" });
    await expect.poll(() => sections().includes("note")).toBe(true);
    expect(band()).toBeNull();
  });

  test.each<GroupRole>(["owner", "caretaker"])(
    "an empty routine shows a %s the band with what to add",
    async (role) => {
      await openProfile({ role });
      await expect.poll(() => sections().includes("routine")).toBe(true);
      expect(lines()).toEqual([]);
      await expect
        .poll(() => band()?.textContent)
        .toContain("No routine yet. Add how they eat, get around and sleep");
    },
  );

  test("offline, the band still shows", async () => {
    const device = await openProfile({ role: "caretaker", connected: false });
    await expect.poll(onPage).toBe(true);
    await device.sync(fx.recipient({ ...JUNE, ...ROUTINE }));
    await expect.poll(lines).toEqual(FILLED_LINES);
  });
});
