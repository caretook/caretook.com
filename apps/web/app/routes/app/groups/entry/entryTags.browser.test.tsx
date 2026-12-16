import type { GroupRole } from "../../../../../test/fixtures";

import { TAG_COLORS } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, recordTag, tag, TEST_GROUP } from "../../../../../test/fixtures";
import * as entryRoute from "./route";

// Tags on the entry page, with quick tags: every
// chip on the time's line, for every role; whoever may tag it gets an × on
// each chip and Add tag there, and ⋯ → Manage tags (the picker). The
// chips follow live. Adding a tag in the picker gives it a color no other
// group tag has. The rows' chips and the roles in full are
// timeline/timelineTags.browser.test.tsx's.

const ROUTES = [{ path: "/app/groups/:groupId/entries/:entryId", module: entryRoute }];
const SAM = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d02", name: "Sam Okafor", role: "caretaker" });
const VISIT = fx.event({
  title: "Knee check",
  occurredAt: at(new Date(Date.now() - 20 * 60_000)),
  text: "Fine.",
});
const SAMS = fx.note({ text: "Sam's visit notes", createdBy: SAM.id });
const URGENT = tag("Urgent");
const KNEE = tag("Knee");
const MOVE = tag("Care home move");
const world = () => [
  SAM,
  VISIT,
  SAMS,
  URGENT,
  KNEE,
  MOVE,
  recordTag(URGENT.id, VISIT.id),
  recordTag(KNEE.id, VISIT.id),
  recordTag(KNEE.id, SAMS.id),
];
const openEntry = (role: GroupRole, fixtures = world(), id = VISIT.id) =>
  renderWithDevice({
    route: ROUTES,
    url: `/app/groups/${TEST_GROUP.id}/entries/${id}`,
    fixtures,
    role,
  });

const chips = () =>
  [...document.querySelectorAll('[data-region="tags"] [data-tag-chip]')]
    .map((c) => c.textContent?.trim())
    .join(",");
const tagButtons = () =>
  [...document.querySelectorAll('[data-region="tags"] button')].map(
    (b) => b.getAttribute("aria-label") ?? b.textContent?.trim(),
  );
const MENU = () =>
  document.querySelector<HTMLButtonElement>(
    'main header [data-region="actions"] button[aria-label^="Actions for"]',
  );
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
const openPicker = async () => {
  await userEvent.click(await found(MENU));
  await waitUntil(() => menuItems().length > 0, "the menu");
  await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
  await found(() => document.querySelector("[data-tag-picker]"));
};
const linksOf = async (device: Awaited<ReturnType<typeof openEntry>>, entryId: string) =>
  (
    await device.query<{ name: string }>(
      "SELECT t.name FROM record_tag r JOIN tag t ON t.id = r.tag_id WHERE r.entry_id = ? ORDER BY t.name_key",
      [entryId],
    )
  ).map((r) => r.name);

describe("tags on the entry page", () => {
  test("a caretaker's chips sit on the time's line with × and Add tag; Manage tags removes and adds a tag", async () => {
    const device = await openEntry("caretaker");
    await expect.poll(chips).toBe("Knee,Urgent");
    expect(tagButtons()).toEqual(["Remove tag Knee", "Remove tag Urgent", "Add tag"]);
    // Beside the time, not under it, and flush with the line's right edge.
    const box = (region: string) =>
      document.querySelector<HTMLElement>(`[data-region="${region}"]`)!.getBoundingClientRect();
    const line = document.querySelector<HTMLElement>('[data-region="time"]')!.parentElement!;
    expect(box("tags").top).toBeLessThan(box("time").bottom);
    expect(box("tags").left).toBeGreaterThanOrEqual(box("time").right);
    const chipsRight = document
      .querySelector('[data-region="tags"] [data-tag-chips]')!
      .getBoundingClientRect().right;
    const add = document.querySelector('[data-region="tags"] [data-quick-tag-add]')!.getBoundingClientRect();
    const firstChip = document.querySelector('[data-region="tags"] [data-tag-chip]')!.getBoundingClientRect();
    // Add tag at the top row's right end, the chips to its left.
    expect(Math.round(add.right)).toBe(Math.round(line.getBoundingClientRect().right));
    expect(add.top).toBeLessThan(firstChip.bottom);
    expect(chipsRight).toBeLessThan(add.left);

    await openPicker();
    await userEvent.click(page.getByRole("checkbox", { name: "Urgent" }));
    await device.settle();
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(() => document.querySelector("[data-tag-picker]")).toBeNull();
    await expect.poll(chips).toBe("Knee");
    expect(await linksOf(device, VISIT.id)).toEqual(["Knee"]);
    expect((await device.queued()).some((w) => w.type === "record_tag" && w.op === "DELETE")).toBe(true);

    await openPicker();
    await userEvent.click(page.getByRole("checkbox", { name: "Care home move" }));
    await device.settle();
    await expect.poll(chips).toBe("Care home move,Knee");
    expect(document.querySelector('[data-region="tags"] [data-tag-more]')).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
  });

  test("on a narrow phone a long time and many tags never push the page sideways: the tags drop under the time", async () => {
    const LONG = fx.event({
      title: "Hospital stay",
      // A range over days, the time line's longest.
      occurredAt: "2027-03-01T17:00:00.000Z",
      endsAt: "2027-03-04T23:30:00.000Z",
      via: "Claude",
    });
    await openEntry(
      "caretaker",
      [...world(), LONG, recordTag(URGENT.id, LONG.id), recordTag(MOVE.id, LONG.id)],
      LONG.id,
    );
    await page.viewport(320, 700);
    await expect.poll(chips).toBe("Care home move,Urgent");
    expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
    await page.viewport(420, 900);
  });

  test("adding a tag in the picker writes the one color no other group tag has", async () => {
    // Nine of the ten palette colors taken, so the pick has one answer.
    const [free, ...taken] = TAG_COLORS;
    const colored = taken.map((color, i) => tag(`Colored ${i + 1}`, { color }));
    const device = await openEntry("owner", [...world(), ...colored]);
    await openPicker();
    await userEvent.fill(page.getByRole("searchbox", { name: "Find or add a tag" }), "Lab results");
    await userEvent.click(page.getByRole("button", { name: "Add “Lab results”" }));
    await device.settle();
    await expect.poll(chips).toBe("Knee,Lab results,Urgent");
    const [added] = await device.query<{ color: string | null }>(
      "SELECT color FROM tag WHERE group_id = ? AND name = ?",
      [TEST_GROUP.id, "Lab results"],
    );
    expect(added?.color).toBe(free);
  });

  test("a chip carries its tag's color; a tag with no color is the neutral chip", async () => {
    const [color] = TAG_COLORS;
    const painted = tag("Knee", { color });
    await openEntry("viewer", [
      VISIT,
      URGENT,
      painted,
      recordTag(URGENT.id, VISIT.id),
      recordTag(KNEE.id, VISIT.id),
    ]);
    await expect.poll(chips).toBe("Knee,Urgent");
    const chip = (id: string) =>
      document.querySelector<HTMLElement>(`[data-region="tags"] [data-tag-chip="${id}"]`)!;
    expect(chip(KNEE.id).classList).toContain(`bg-avatar-${color}`);
    expect(chip(KNEE.id).dataset.tagColor).toBe(color);
    expect(chip(URGENT.id).className).not.toMatch(/bg-avatar-/);
    expect(chip(URGENT.id).classList).toContain("badge-neutral");
    expect(chip(URGENT.id).dataset.tagColor).toBeUndefined();
  });

  test("a viewer sees the chips and no buttons, and ⋯ has no Manage tags", async () => {
    await openEntry("viewer");
    await expect.poll(chips).toBe("Knee,Urgent");
    expect(tagButtons()).toEqual([]);
    await userEvent.click(await found(MENU));
    await waitUntil(() => menuItems().length > 0, "the menu");
    expect(menuItems()).toEqual(["Print"]);
  });

  test("an Easy helper gets the tag controls and Manage tags on their own entry only", async () => {
    const own = await openEntry("easy_helper");
    await expect.poll(chips).toBe("Knee,Urgent");
    expect(tagButtons()).toEqual(["Remove tag Knee", "Remove tag Urgent", "Add tag"]);
    await openPicker();
    await userEvent.click(page.getByRole("checkbox", { name: "Knee" }));
    await own.settle();
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(chips).toBe("Urgent");
    await own.screen.unmount();

    await openEntry("easy_helper", world(), SAMS.id);
    await expect.poll(chips).toBe("Knee");
    expect(tagButtons()).toEqual([]);
    await userEvent.click(await found(MENU));
    await waitUntil(() => menuItems().length > 0, "the menu");
    expect(menuItems()).not.toContain("Manage tags");
  });
});
