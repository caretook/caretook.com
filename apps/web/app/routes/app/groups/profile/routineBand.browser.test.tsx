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
  test("a viewer sees no band when empty, then each filled field under its label, in order, after the note, with no edit control", async () => {
    const device = await openProfile({ role: "viewer" });
    await expect.poll(() => sections().includes("note")).toBe(true);
    expect(band()).toBeNull();
    await device.sync(fx.recipient({ ...JUNE, ...ROUTINE }));
    await expect.poll(lines).toEqual(FILLED_LINES);
    await expect.element(getByCss('main [data-section="routine"] h2')).toHaveTextContent("Daily routine");
    const meals = await found(() => band()?.querySelector("dd"));
    expect(getComputedStyle(meals).whiteSpace).toBe("pre-line");
    expect(sections().indexOf("routine")).toBe(sections().indexOf("note") + 1);
    expect(band()?.querySelector("a, button")).toBeNull();
  });

  const ADD_LINE = "No routine yet. Add how they eat, get around and sleep";

  test("an empty routine shows an owner the band with what to add", async () => {
    await openProfile({ role: "owner" });
    await expect.poll(() => sections().includes("routine")).toBe(true);
    expect(lines()).toEqual([]);
    await expect.poll(() => band()?.textContent).toContain(ADD_LINE);
  });

  test("offline, a caretaker sees the band with what to add, and it still shows the routine once it arrives", async () => {
    const device = await openProfile({ role: "caretaker", connected: false });
    await expect.poll(() => sections().includes("routine")).toBe(true);
    expect(lines()).toEqual([]);
    await expect.poll(() => band()?.textContent).toContain(ADD_LINE);
    await device.sync(fx.recipient({ ...JUNE, ...ROUTINE }));
    await expect.poll(lines).toEqual(FILLED_LINES);
  });
});
