import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { recordTag, tag } from "../../../../../test/fixtures";
import { holdTags } from "../../../../../test/heldTags";
import {
  ALVAREZ,
  chooseFilter,
  CORNERSTONE,
  directory,
  filterButton,
  filterChips,
  listNames,
  openFilterSheet,
  PATEL,
  PROVIDER_ROUTES,
  providerUrl,
  sheetSections,
  PROVIDERS_URL,
  SEARCH,
  WHITFORD,
} from "./providerWorld";

// Tags on providers: chips on the directory's rows and the
// provider's page for every role, `QuickTags` on the page and the edit sheet
// for writers (the picker is entry/entryTags'), and the
// directory's Tag filter (`?tag=`) beside Type and the search. The rows tag
// too (`QuickTags`), without opening the provider. The filter
// functions are providerDirectory.test.ts's.

const HEART = tag("Heart");
const MOVE = tag("Care home move");
const KNEE = tag("Knee");
const tagged = () => [
  ...directory(),
  HEART,
  MOVE,
  KNEE,
  recordTag(HEART.id, PATEL.id, "providerId"),
  recordTag(MOVE.id, PATEL.id, "providerId"),
  recordTag(KNEE.id, PATEL.id, "providerId"),
  recordTag(HEART.id, WHITFORD.id, "providerId"),
  recordTag(MOVE.id, CORNERSTONE.id, "providerId"),
];

const open = (url: string, role: "owner" | "viewer" = "owner", fixtures = tagged()) =>
  renderWithDevice({ route: PROVIDER_ROUTES, url, fixtures, role });

/** A row's chips: the names, then "+N" when some are folded. */
const rowChips = (id: string) =>
  [
    ...document.querySelectorAll(
      `main li[data-provider-id="${id}"] [data-tag-chip], main li[data-provider-id="${id}"] [data-tag-more] [aria-hidden]`,
    ),
  ]
    .map((c) => c.textContent?.trim())
    .join(",");
const pageChips = () =>
  [...document.querySelectorAll('main header [data-region="details"] [data-tag-chip]')]
    .map((c) => c.textContent?.trim())
    .join(",");
const sheetChips = () =>
  [...document.querySelectorAll("[role=dialog] [data-provider-edit-tags] [data-tag-chip]")]
    .map((c) => c.textContent?.trim())
    .join(",");
/** The header's ⋯ (Edit, Manage tags, and Copy to another group). */
const ACTIONS = () => document.querySelector<HTMLButtonElement>("main header [data-provider-actions]");
const params = (device: { location: () => string }) =>
  Object.fromEntries(new URLSearchParams(device.location().split("?")[1] ?? ""));
const linksOf = async (device: Awaited<ReturnType<typeof open>>, providerId: string) =>
  (
    await device.query<{ name: string }>(
      "SELECT t.name FROM record_tag r JOIN tag t ON t.id = r.tag_id WHERE r.provider_id = ? ORDER BY t.name_key",
      [providerId],
    )
  ).map((r) => r.name);
/**
 * Add tag in `scope` (the edit sheet), then the picker's toggle for `name` (the
 * picker stays open).
 */
const pick = async (name: string, scope: "[role=dialog]") => {
  await userEvent.click(page.getByCss(scope).getByRole("button", { name: "Add tag" }));
  await found(() => document.querySelector("[data-tag-picker]"));
  await userEvent.click(page.getByRole("checkbox", { name }));
};

describe("tags on a provider", () => {
  test("a writer tags and untags through Manage tags in the page's ⋯; the chips are plain", async () => {
    const device = await open(providerUrl(PATEL.id));
    await expect.poll(pageChips).toBe("Care home move,Heart,Knee");
    expect(document.querySelector("main [data-tag-record]")).toBeNull();
    expect(
      document.querySelectorAll('main header [data-region="details"] :is(button, [data-quick-tag-add])'),
    ).toHaveLength(0);

    await userEvent.click(await found(ACTIONS));
    await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
    await found(() => document.querySelector("[data-tag-picker]"));
    await userEvent.click(page.getByRole("checkbox", { name: "Knee" }));
    await device.settle();
    await expect.poll(pageChips).toBe("Care home move,Heart");
    expect(await linksOf(device, PATEL.id)).toEqual(["Care home move", "Heart"]);
    await userEvent.click(page.getByRole("checkbox", { name: "Knee" }));
    await device.settle();
    await expect.poll(pageChips).toBe("Care home move,Heart,Knee");
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(() => document.querySelector("[data-tag-picker]")).toBeNull();
    expect(await linksOf(device, PATEL.id)).toEqual(["Care home move", "Heart", "Knee"]);
  });

  test("the edit sheet tags and untags at once, never through Save", async () => {
    const device = await open(`${providerUrl(ALVAREZ.id)}/edit`);
    const sheet = "[role=dialog] [data-provider-edit-tags]";
    await found(() => document.querySelector(sheet));
    expect(sheetChips()).toBe("");

    await pick("Knee", "[role=dialog]");
    await device.settle();
    await expect.poll(sheetChips).toBe("Knee");
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await expect.poll(() => document.querySelector("[data-tag-picker]")).toBeNull();
    // The row under the sheet follows too.
    await expect.poll(() => rowChips(ALVAREZ.id)).toBe("Knee");

    await userEvent.click(page.getByCss("[role=dialog]").getByRole("button", { name: "Remove tag Knee" }));
    await device.settle();
    await expect.poll(sheetChips).toBe("");
    expect(await linksOf(device, ALVAREZ.id)).toEqual([]);
    // Each tap its own write: nothing touched the provider, and the sheet is still open.
    expect((await device.queued()).filter((w) => w.type === "provider")).toEqual([]);
    await expect.element(page.getByRole("dialog", { name: "Edit Dr. Elena Alvarez" })).toBeInTheDocument();
    // Tagging isn't an edit to discard: the sheet closes without asking. The removed chip took
    // focus with it, to the body, and React Aria brings it back into the sheet a frame later;
    // an Escape before that lands on the body, which the sheet never hears.
    await expect
      .poll(() => document.querySelector("[role=dialog]")?.contains(document.activeElement))
      .toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector(sheet)).toBeNull();
  });

  test("the add sheet's tags are saved with the provider", async () => {
    const device = await open(`${PROVIDERS_URL}/new`);
    await userEvent.fill(page.getByRole("textbox", { name: "Name" }), "Dr. Imani Castellanos");
    await holdTags({ picked: ["Knee"], added: ["Trial"] });
    await userEvent.click(page.getByRole("button", { name: "Add provider" }));
    await expect.poll(pageChips).toBe("Knee,Trial");
    const [made] = await device.query<{ id: string }>(
      "SELECT id FROM provider WHERE name = 'Dr. Imani Castellanos'",
    );
    expect(await linksOf(device, made?.id ?? "")).toEqual(["Knee", "Trial"]);
  });

  test("a viewer sees every chip on the page, and nothing to press", async () => {
    await open(providerUrl(PATEL.id), "viewer");
    await expect.poll(pageChips).toBe("Care home move,Heart,Knee");
    expect(document.querySelectorAll('main header [data-region="details"] button')).toHaveLength(0);
    expect(document.querySelector("main [data-quick-tag-add]")).toBeNull();
    expect(ACTIONS()).toBeNull();
  });

  test("the directory's rows show two chips, then +N, for a viewer too", async () => {
    await open(PROVIDERS_URL, "viewer");
    await expect.poll(() => rowChips(PATEL.id)).toBe("Care home move,Heart,+1");
    expect(rowChips(CORNERSTONE.id)).toBe("Care home move");
    expect(rowChips(ALVAREZ.id)).toBe("");
  });
});

describe("the directory's Tag filter", () => {
  test("a directory row's chips are plain, with no ⋯; a tap beside the chips opens it; ?tag= narrows the list, keeps the type and the search, and survives as a chip", async () => {
    const device = await open(PROVIDERS_URL);
    const row = `main li[data-provider-id="${ALVAREZ.id}"]`;
    await found(() => document.querySelector(row));
    expect(
      document.querySelector(`${row} :is([data-quick-tag-add], [data-tag-remove], [data-menu-trigger])`),
    ).toBeNull();
    expect(device.location()).toBe(PROVIDERS_URL);

    // Just beside a row's chips is still the row's open target.
    const patel = document.querySelector<HTMLElement>(`main li[data-provider-id="${PATEL.id}"]`)!;
    const line = patel.querySelector<HTMLElement>("[data-tag-chips]")!.getBoundingClientRect();
    expect(document.elementFromPoint(line.left - 4, line.top + line.height / 2)).toBe(
      patel.querySelector("a[data-provider-name]"),
    );

    await chooseFilter("Heart");
    await expect.poll(() => params(device).tag).toBe(HEART.id);
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Samuel Patel"]);
    expect(listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    expect(filterChips()).toEqual(["Heart"]);

    await chooseFilter("Clinicians");
    await expect.poll(() => params(device)).toEqual({ type: "clinician", tag: HEART.id });
    await userEvent.type(await found(SEARCH), "whit");
    await expect.poll(() => listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    expect(listNames("Current providers")).toEqual([]);
    await expect.poll(() => params(device)).toEqual({ q: "whit", type: "clinician", tag: HEART.id });

    // A second tap of the chosen tag turns it off.
    await chooseFilter("Heart");
    await expect.poll(() => params(device)).toEqual({ q: "whit", type: "clinician" });
  });

  test("an unknown tag reads as no filter", async () => {
    await open(`${PROVIDERS_URL}?tag=9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d`);
    await expect.poll(() => listNames("Current providers").length).toBeGreaterThan(1);
    expect(filterChips()).toEqual([]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
  });

  test("a group with no tags shows no Tag section", async () => {
    await open(PROVIDERS_URL, "owner", directory());
    await openFilterSheet();
    expect(sheetSections().map(([title]) => title)).toEqual(["Type"]);
    // Each type leads with its own mark, as its rows do.
    const types = [...document.querySelectorAll<HTMLElement>("[data-filter-option]")];
    expect(types.length).toBeGreaterThan(0);
    for (const type of types)
      expect(type.querySelector(`[data-provider-type="${type.dataset.filterOption}"]`)).not.toBeNull();
  });
});
