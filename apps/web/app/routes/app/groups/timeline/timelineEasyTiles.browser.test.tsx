import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { rgba, textContrast } from "../../../../../test/contrast";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import * as newDose from "./new-dose/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import { chooseEasyMode, TIMELINE_URL } from "./timelineWorld";
import { waitUntil } from "../../../../../test/found";

// Easy mode's tiles, on the test device and offline:
// which four show for each of the group's choices (learned from use, the
// fixed set, four picked), their labels about the recipient, the first-run
// link to choose them, and each tile's easy sheet saving an entry locally. The choices
// themselves are group settings Details' (easyTiles.browser.test.tsx);
// learnedTiles and the labels have unit tests (lib/assistant/easyTiles.test.ts).

/** Stands in for the note page a note tile opens. */
function EntryProbe() {
  return <h1>Entry page</h1>;
}

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [
      { path: "/app/groups/:groupId/timeline/new/dose", module: newDose },
      { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
    ],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: EntryProbe } },
];

const METFORMIN = fx.medication({ name: "Metformin", strength: "500 mg", dose: "1 tablet" });

const open = ({
  role = "caretaker",
  easyTiles = null,
  pronouns = "she/her",
  entries = [],
  theme,
}: {
  role?: GroupRole;
  easyTiles?: object | null;
  pronouns?: string | null;
  entries?: ReturnType<typeof fx.note>[];
  theme?: "light" | "dark";
} = {}) => {
  chooseEasyMode();
  return renderWithDevice({
    route: ROUTES,
    url: TIMELINE_URL,
    role: null,
    theme,
    fixtures: [
      fx.member({ userId: TEST_USER.id, role }),
      fx.group({ easyTiles: easyTiles ? JSON.stringify(easyTiles) : null }),
      fx.recipient({ pronouns }),
      METFORMIN,
      ...entries,
    ],
  });
};

const tiles = () => [...document.querySelectorAll<HTMLAnchorElement>("[data-tile]")];
const tileLabels = () => tiles().map((t) => t.textContent?.trim());
const hint = () => document.querySelector("[data-tiles-hint]")?.textContent?.trim() ?? null;
/** The tiles, once the recipient's pronouns have loaded (labels use their name until then). */
const ready = () =>
  waitUntil(() => tiles().length === 4 && !tileLabels().join().includes("June"), "the tiles");
const queuedEntries = async (device: Awaited<ReturnType<typeof open>>) =>
  (await device.queued()).filter((w) => w.type === "timeline_entry");

const FIXED = ["How she feels", "Blood pressure", "Her medicines", "A note about her day"];

describe("the row", () => {
  test("two by two at phone width, each a 44 px target at least", async () => {
    await open();
    await ready();
    const tops = tiles().map((t) => t.getBoundingClientRect().top);
    expect(new Set(tops).size).toBe(2);
    expect(tops.filter((top) => top === tops[0])).toHaveLength(2);
    for (const t of tiles()) expect(t.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });
});

describe("which tiles", () => {
  test("a new group's are learned: the fixed set until something is logged, and a member sees no hint or link", async () => {
    await open();
    await ready();
    expect(tileLabels()).toEqual(FIXED);
    expect(hint()).toBeNull();
    expect(page.getByRole("link", { name: "Choose the tiles" }).elements()).toHaveLength(0);
  });

  test("learned from the last 30 days: the most-logged first, padded with the fixed set", async () => {
    const sugar = (h: number) =>
      fx.vital({ readings: [{ type: "bloodGlucose", value: 120 }], occurredAt: hoursAgo(h) });
    await open({
      pronouns: null,
      entries: [sugar(2), sugar(5), sugar(30), fx.symptom({ occurredAt: hoursAgo(3) }), sugar(24 * 40)],
    });
    await waitUntil(() => tileLabels()[0] === "Blood sugar", "the learned tiles");
    // Without pronouns, the labels use the recipient's name.
    expect(tileLabels()).toEqual([
      "Blood sugar",
      "How Grandma June feels",
      "Blood pressure",
      "Grandma June's medicines",
    ]);
  });

  test("an owner gets only the way to choose them, with no hint text", async () => {
    await open({ role: "owner" });
    await ready();
    await expect
      .element(page.getByRole("link", { name: "Choose the tiles" }))
      .toHaveAttribute("href", `/app/groups/${TEST_GROUP.id}/settings/details`);
    expect(hint()).not.toBeNull();
  });

  test("the fixed set, or four picked, and no hint once someone has chosen", async () => {
    const device = await open({ easyTiles: { mode: "fixed" } });
    await ready();
    expect(tileLabels()).toEqual(FIXED);
    expect(hint()).toBeNull();

    // Another device picks four; the tiles follow without a reload.
    await device.sync(
      fx.group({
        easyTiles: JSON.stringify({
          mode: "custom",
          tiles: [
            { kind: "vital", vitalType: "bloodGlucose" },
            { kind: "dose" },
            { kind: "vital", vitalType: "weight" },
            { kind: "symptom" },
          ],
        }),
      }),
    );
    await waitUntil(() => tileLabels()[0] === "Blood sugar", "the picked tiles");
    expect(tileLabels()).toEqual(["Blood sugar", "Her medicines", "Weight", "How she feels"]);
  });
});

describe("each tile's sheet saves an entry, offline", () => {
  test("How she feels: the 0–10 face scale, saved as a symptom named Feeling", async () => {
    const device = await open();
    await ready();
    await userEvent.click(page.getByRole("link", { name: "How she feels" }));
    const sheet = page.getByRole("dialog", { name: "How she feels" });
    await expect.element(sheet).toBeVisible();
    // The scale, its numbers and words, and nothing else to pick.
    const scale = sheet.getByRole("radiogroup", { name: "How she feels" });
    expect(scale.getByRole("radio").elements()).toHaveLength(11);
    expect(sheet.getByRole("button", { name: /^Vitals|^Symptom$/ }).elements()).toHaveLength(0);
    expect(sheet.getByRole("textbox", { name: "Notes", exact: true }).elements()).toHaveLength(0);
    // The radio itself is hidden under its face; a tap lands on the face.
    await userEvent.click(scale.getByRole("radio", { name: "4, unwell" }), { force: true });
    await expect.element(scale.getByRole("radio", { name: "4, unwell" })).toBeChecked();
    await userEvent.click(sheet.getByRole("button", { name: "Add to timeline" }));

    await expect.poll(async () => (await queuedEntries(device)).length).toBe(1);
    const [saved] = await queuedEntries(device);
    expect(saved?.data).toMatchObject({ kind: "symptom" });
    expect(JSON.parse(saved?.data?.details as string)).toEqual({ name: "Feeling", severity: 4 });
    await waitUntil(() => !document.querySelector('[role="dialog"]'), "the sheet to close");
  });

  describe.each(["light", "dark"] as const)("the face scale in %s", (theme) => {
    const devtools = () =>
      cdp() as unknown as { send: (method: string, params?: Record<string, unknown>) => Promise<unknown> };
    afterEach(async () => {
      await devtools().send("Emulation.setEmulatedMedia", { features: [] });
    });

    /** A theme token's colour, as painted. */
    const token = (name: string) =>
      rgba(getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`));
    const fill = (el: Element) => rgba(getComputedStyle(el).backgroundColor);
    const ink = (el: Element) => rgba(getComputedStyle(el).color);
    const edge = (el: Element) => rgba(getComputedStyle(el).borderTopColor);

    /** The sheet open with 4 really checked: its tile and the unchecked 5's. */
    const openScale = async () => {
      // No fades: a state's colours are read the moment it starts.
      await devtools().send("Emulation.setEmulatedMedia", {
        features: [{ name: "prefers-reduced-motion", value: "reduce" }],
      });
      await open({ theme });
      await ready();
      await userEvent.click(page.getByRole("link", { name: "How she feels" }));
      const sheet = page.getByRole("dialog", { name: "How she feels" });
      const radio = sheet.getByRole("radio", { name: "4, unwell" });
      await userEvent.click(radio, { force: true });
      await expect.element(radio).toBeChecked();
      const tile = radio.element().closest("label");
      const other = sheet.getByRole("radio", { name: "5, unwell" }).element().closest("label");
      if (!tile || !other) throw new Error("no tile");
      await userEvent.hover(sheet.getByRole("button", { name: "Add to timeline" }));
      expect(tile.matches(":hover")).toBe(false);
      expect(tile.getAnimations({ subtree: true })).toHaveLength(0);
      return { radio, tile, other };
    };

    test("a checked face is filled, its text 4.5:1 on the fill, at rest, focused, hovered and pressed", async () => {
      const { radio, tile, other } = await openScale();
      const look = () => ({ fill: fill(tile), ink: ink(tile), contrast: textContrast(tile) });

      const rest = look();
      expect(edge(tile), "the chosen edge differs").not.toEqual(edge(other));
      await userEvent.keyboard("{ArrowRight}{ArrowLeft}");
      await expect.element(radio).toBeChecked();
      expect(tile.matches(":has(:focus-visible)")).toBe(true);
      const focused = look();
      await userEvent.hover(tile, { force: true });
      expect(tile.matches(":hover")).toBe(true);
      const hovered = look();
      const presses: ReturnType<typeof look>[] = [];
      tile.addEventListener("mousedown", () => {
        if (tile.matches(":active")) presses.push(look());
      });
      await userEvent.click(tile, { force: true });
      expect(presses).toHaveLength(1);

      expect(rest.fill, `fill at rest, ${theme}`).toEqual(token("primary"));
      expect(focused.fill, `fill focused, ${theme}`).toEqual(token("primary"));
      const states = { rest, focused, hovered, pressed: presses[0] };
      for (const [state, seen] of Object.entries(states)) {
        expect.soft(seen?.fill[3], `opaque fill ${state}, ${theme}`).toBe(1);
        expect.soft(seen?.ink, `text ${state}, ${theme}`).toEqual(token("primary-content"));
        expect.soft(seen?.contrast, `${state}, ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
      const face = tile.querySelector("svg");
      expect(face && rgba(getComputedStyle(face).stroke), "the face").toEqual(token("primary-content"));
    });

    test("an unchecked face stays outlined: no fill, its edge and text the page's text colour", async () => {
      const { other } = await openScale();
      expect(fill(other)[3]).toBe(0);
      expect(edge(other)).toEqual(token("base-content"));
      expect(ink(other)).toEqual(token("base-content"));
      expect(textContrast(other), `unchecked, ${theme}`).toBeGreaterThanOrEqual(4.5);
    });
  });

  test("a vital: only that type's fields, saved as a vital", async () => {
    const device = await open();
    await ready();
    await userEvent.click(page.getByRole("link", { name: "Blood pressure" }));
    const sheet = page.getByRole("dialog", { name: "Blood pressure" });
    await expect.element(sheet).toBeVisible();
    expect(sheet.getByRole("button", { name: "+ Add a reading" }).elements()).toHaveLength(0);
    await userEvent.fill(sheet.getByRole("spinbutton", { name: /Systolic/ }), "128");
    await userEvent.fill(sheet.getByRole("spinbutton", { name: /Diastolic/ }), "82");
    await userEvent.click(sheet.getByRole("button", { name: "Add to timeline" }));

    await expect.poll(async () => (await queuedEntries(device)).length).toBe(1);
    const [saved] = await queuedEntries(device);
    expect(JSON.parse(saved?.data?.details as string)).toEqual({
      readings: [{ type: "bloodPressure", systolic: 128, diastolic: 82 }],
    });
  });

  test("her medicines: the Dose sheet, saved as a dose", async () => {
    const device = await open();
    await ready();
    await userEvent.click(page.getByRole("link", { name: "Her medicines" }));
    const sheet = page.getByRole("dialog", { name: "Log a dose" });
    await expect.element(sheet).toBeVisible();
    await userEvent.click(sheet.getByRole("button", { name: /^Log (dose|anyway)$/ }));
    await expect.poll(async () => (await queuedEntries(device)).length).toBe(1);
    const [saved] = await queuedEntries(device);
    expect(saved?.data).toMatchObject({ kind: "dose" });
    expect(JSON.parse(saved?.data?.details as string)).toMatchObject({ medicationId: METFORMIN.id });
  });

  test("a note: opens a new note's page", async () => {
    await open();
    await ready();
    await expect
      .element(page.getByRole("link", { name: "A note about her day" }))
      .toHaveAttribute("href", `/app/groups/${TEST_GROUP.id}/entries/new?kind=note`);
  });
});
