import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { holdTags } from "../../../../../test/heldTags";
import { sheetFits } from "../../../../../test/sheet";
import { renderWithDevice } from "../../../../../test/device";
import { recordTag, tag } from "../../../../../test/fixtures";
import { medicationStatus as STATUS_LABELS } from "@caretook/data/labels/medications";
import {
  AMOXICILLIN,
  LISINOPRIL,
  LIST,
  listNames,
  MEDICATION_ROUTES,
  medicationUrl,
  METFORMIN,
  pageAction,
  world,
} from "./medicationWorld";

// Tags on medications: chips on the list's rows and the
// medication's page for every role, `QuickTags` on the page and the edit
// sheet for writers (the picker is entry/entryTags'), and the
// list's Tag filter (`?tag=`) beside Status, Type and the search. The rows
// tag too (`QuickTags`), without opening the medication. The filter
// functions are medicationList.test.ts's.

const HEART = tag("Heart", { color: "coral" });
const MOVE = tag("Care home move");
const KNEE = tag("Knee");
const tagged = () => [
  ...world(),
  HEART,
  MOVE,
  KNEE,
  recordTag(HEART.id, LISINOPRIL.id, "medicationId"),
  recordTag(MOVE.id, LISINOPRIL.id, "medicationId"),
  recordTag(KNEE.id, LISINOPRIL.id, "medicationId"),
  recordTag(HEART.id, AMOXICILLIN.id, "medicationId"),
];

const open = (url: string, role: "owner" | "viewer" = "owner", fixtures = tagged()) =>
  renderWithDevice({ route: MEDICATION_ROUTES, url, fixtures, role });

const CURRENT = "Current medications";
const STOPPED = "Completed and discontinued medications";
const row = (id: string) => `main li[data-medication-id="${id}"]`;
/** A row's chips: the names, then "+N" when some are folded. */
const rowChips = (id: string) =>
  [...document.querySelectorAll(`${row(id)} [data-tag-chip], ${row(id)} [data-tag-more] [aria-hidden]`)]
    .map((c) => c.textContent?.trim())
    .join(",");
const chipsIn = (selector: string) =>
  [...document.querySelectorAll(`${selector} [data-tag-chip]`)].map((c) => c.textContent?.trim()).join(",");
const pageChips = () => chipsIn('main header [data-region="details"]');
const sheetChips = () => chipsIn("[role=dialog] [data-medication-tags]");
const linksOf = async (device: Awaited<ReturnType<typeof open>>, medicationId: string) =>
  (
    await device.query<{ name: string }>(
      "SELECT t.name FROM record_tag r JOIN tag t ON t.id = r.tag_id WHERE r.medication_id = ? ORDER BY t.name_key",
      [medicationId],
    )
  ).map((r) => r.name);
/** Add tag in `scope` (the edit sheet's, over the list's rows), then the picker's toggle for `name` (the picker stays open). */
const pick = async (name: string, scope = "main") => {
  await userEvent.click(page.getByCss(scope).getByRole("button", { name: "Add tag" }));
  await found(() => document.querySelector("[data-tag-picker]"));
  await userEvent.click(page.getByRole("checkbox", { name }));
};
const params = (device: { location: () => string }) =>
  Object.fromEntries(new URLSearchParams(device.location().split("?")[1] ?? ""));
const SEARCH = () => document.querySelector<HTMLInputElement>('main input[type="search"]');
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const SHEET = () => page.getByRole("dialog", { name: "Filter medications" });
const openSheet = async () => {
  await userEvent.click(filterButton());
  await expect.element(SHEET()).toBeVisible();
  await sheetFits();
};
/** Opens the filter sheet, taps a choice and closes it. */
const choose = async (option: string) => {
  await openSheet();
  await userEvent.click(SHEET().getByRole("button", { name: option, exact: true }));
  await userEvent.keyboard("{Escape}");
  await expect.element(SHEET()).not.toBeInTheDocument();
};
const filterChips = () =>
  [...document.querySelectorAll<HTMLElement>('main ul[aria-label="Filters on"] button')].map((b) =>
    b.textContent?.trim(),
  );

describe("tags on a medication", () => {
  test("a writer's page chips are plain; Manage tags in the ⋯ opens the picker to untag and tag", async () => {
    const device = await open(medicationUrl(LISINOPRIL.id));
    await expect.poll(pageChips).toBe("Care home move,Heart,Knee");
    expect(document.querySelector('main [data-region="details"] button')).toBeNull();
    expect(document.querySelector("main [data-quick-tag-add]")).toBeNull();

    await pageAction("Lisinopril 10 mg", "Manage tags");
    await found(() => document.querySelector("[data-tag-picker]"));
    await userEvent.click(page.getByRole("checkbox", { name: "Heart" }));
    await device.settle();
    await expect.poll(pageChips).toBe("Care home move,Knee");
    expect(await linksOf(device, LISINOPRIL.id)).toEqual(["Care home move", "Knee"]);
    await userEvent.click(page.getByRole("checkbox", { name: "Heart" }));
    await device.settle();
    await expect.poll(pageChips).toBe("Care home move,Heart,Knee");
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(() => document.querySelector("[data-tag-picker]")).toBeNull();
    expect(await linksOf(device, LISINOPRIL.id)).toEqual(["Care home move", "Heart", "Knee"]);
    // Each tap its own write: nothing touched the medication.
    expect((await device.queued()).filter((w) => w.type === "medication")).toEqual([]);
  });

  test("the edit sheet tags and untags at once, never through Save; the sheet's Tags button is gone", async () => {
    const device = await open(`${LIST}/${METFORMIN.id}/edit`);
    await found(() => document.querySelector("[role=dialog] [data-medication-tags]"));
    expect(sheetChips()).toBe("");
    expect(document.querySelector("[role=dialog] [data-tag-record]")).toBeNull();

    await pick("Knee", "[role=dialog]");
    await device.settle();
    await expect.poll(sheetChips).toBe("Knee");
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(() => document.querySelector("[data-tag-picker]")).toBeNull();
    // The row under the sheet follows too.
    await expect.poll(() => rowChips(METFORMIN.id)).toBe("Knee");

    await pick("Heart", "[role=dialog]");
    await device.settle();
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await userEvent.click(page.getByCss("[role=dialog]").getByRole("button", { name: "Remove tag Knee" }));
    await device.settle();
    await expect.poll(sheetChips).toBe("Heart");
    expect(await linksOf(device, METFORMIN.id)).toEqual(["Heart"]);
    expect((await device.queued()).filter((w) => w.type === "medication")).toEqual([]);
  });

  test("the add sheet's tags are saved with the medication", async () => {
    const device = await open(`${LIST}/new`);
    await userEvent.fill(
      await found(() => document.querySelector<HTMLInputElement>('[data-medication-form] [name="name"]')),
      "Fictional balm",
    );
    await userEvent.keyboard("{Escape}");
    await holdTags({ picked: ["Knee"], added: ["Trial"] });
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(pageChips).toBe("Knee,Trial");
    const [made] = await device.query<{ id: string }>(
      "SELECT id FROM medication WHERE name = 'Fictional balm'",
    );
    expect(await linksOf(device, made?.id ?? "")).toEqual(["Knee", "Trial"]);
  });

  test("a writer's list row chips are plain, with no ⋯", async () => {
    await open(LIST);
    await expect.poll(() => rowChips(LISINOPRIL.id)).toBe("Care home move,Heart,+1");
    expect(document.querySelector(`${row(LISINOPRIL.id)} button[aria-label^="Remove tag"]`)).toBeNull();
    expect(document.querySelector(`${row(METFORMIN.id)} [data-quick-tag-add]`)).toBeNull();
    expect(document.querySelector(`${row(LISINOPRIL.id)} button[aria-haspopup]`)).toBeNull();
  });

  test("a viewer sees two chips then +N on the rows, every chip on the page, and nothing to press", async () => {
    const rows = await open(LIST, "viewer");
    await expect.poll(() => rowChips(LISINOPRIL.id)).toBe("Care home move,Heart,+1");
    expect(rowChips(AMOXICILLIN.id)).toBe("Heart");
    expect(rowChips(METFORMIN.id)).toBe("");

    await rows.screen.unmount();
    await open(medicationUrl(LISINOPRIL.id), "viewer");
    await expect.poll(pageChips).toBe("Care home move,Heart,Knee");
    expect(document.querySelectorAll('main header [data-region="details"] button')).toHaveLength(0);
    expect(document.querySelector("main [data-quick-tag-add]")).toBeNull();
  });
});

describe("the list's Tag filter", () => {
  test("?tag= narrows the list, keeps the status and the search, and shows a chip; an unknown tag reads as no filter", async () => {
    const device = await open(LIST);
    await choose("Heart");
    await expect.poll(() => params(device).tag).toBe(HEART.id);
    await expect.poll(() => listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
    expect(listNames(STOPPED)).toEqual(["Amoxicillin 500 mg"]);
    expect(filterChips()).toEqual(["Heart"]);

    await choose(STATUS_LABELS.completed);
    await expect.poll(() => params(device)).toEqual({ status: "completed", tag: HEART.id });
    await expect.poll(() => listNames(CURRENT)).toEqual([]);

    // Typing at once: the choice's navigation can render after the first keystroke,
    // and the box keeps every one.
    await choose(STATUS_LABELS.completed);
    const search = await found(SEARCH);
    await userEvent.type(search, "lisin");
    await expect.poll(() => search.value).toBe("lisin");
    await expect.poll(() => params(device)).toEqual({ q: "lisin", tag: HEART.id });
    await expect.poll(() => listNames(CURRENT)).toEqual(["Lisinopril 10 mg"]);
    expect(listNames(STOPPED)).toEqual([]);

    await choose("Heart");
    await expect.poll(() => params(device)).toEqual({ q: "lisin" });

    // An unknown tag reads as no filter.
    await device.screen.unmount();
    await open(`${LIST}?tag=9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d`);
    await expect.poll(() => listNames(CURRENT).length).toBe(4);
    expect(filterChips()).toEqual([]);
  });

  test("a keystroke before a filter choice renders keeps the choice", async () => {
    const device = await open(`${LIST}?status=completed&tag=${HEART.id}`);
    const search = await found(SEARCH);
    await openSheet();
    const all = await found(() =>
      [...document.querySelectorAll<HTMLElement>("[data-filter-sheet] button[aria-pressed]")].find(
        (item) => item.textContent?.trim() === STATUS_LABELS.completed,
      ),
    );
    // The choice reaches the router at once, but React renders it in a
    // transition (a later task), so this keystroke lands while the screen
    // still shows the old search.
    all.click();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(search, "l");
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await expect.poll(() => params(device)).toEqual({ q: "l", tag: HEART.id });
  });

  test("each Tag choice leads with its tag's swatch, an uncolored tag's an empty ring", async () => {
    await open(LIST);
    await openSheet();
    const swatch = (name: string) =>
      SHEET()
        .getByRole("button", { name, exact: true })
        .element()
        .querySelector<HTMLElement>("[data-tag-swatch]")?.dataset.tagSwatch;
    expect(swatch("Heart")).toBe("coral");
    expect(swatch("Knee")).toBe("");
  });

  test("a group with no tags shows no Tag section", async () => {
    await open(LIST, "owner", world());
    await openSheet();
    const titles = [...SHEET().element().querySelectorAll("[data-filter-sheet] h3")].map((h) =>
      h.textContent?.trim(),
    );
    expect(titles).toEqual(["Status", "Type"]);
  });
});
