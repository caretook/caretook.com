import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { fx, recordTag, tag, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { pageHeader } from "../../../../../test/pageHeader";
import { common, importText } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import * as booklet from "../booklet/route";
import { importButtonLabel, importSummary, notesStayIn } from "~/lib/providers/importWording";
import {
  ADD_PROVIDER,
  filterChips,
  chooseFilter,
  CORNERSTONE,
  CURRENT_NAMES,
  directory,
  filterButton,
  filterSheet,
  FORM,
  GROUP,
  LINDQVIST,
  listNames,
  openFilterSheet,
  PATEL,
  PROVIDER_ROUTES,
  PROVIDERS_URL,
  SEARCH,
  SECOND_GROUP,
  secondGroup,
  SHEET,
  sheetSections,
  WESTSIDE,
  WHITFORD,
} from "./providerWorld";

// The provider directory on the test device (providers.mjs's list steps):
// display order with past providers under their label, search and the filter
// sheet's types and tags in the URL (so a reload keeps them), Condensed rows by default and
// Full (the fuller items) from View options, saved as `providersView`
// (B-909), each row as one target (Full rows with their first number, address
// and an email button above it, B-940), nothing
// wider than a phone, a viewer's view-only list and
// sheet URLs, and a non-member's 404. The device is offline throughout, so
// all of it is the offline directory too. The order, matching and contact
// links are pure rules with unit tests (providerDirectory.test.ts,
// contactActions.test.ts); these cover the screen. A provider reaching
// another device is roundtrip.mjs's sync matrix (6b).

const BOOKLET_ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: PROVIDER_ROUTES, url: PROVIDERS_URL, fixtures: directory(), ...options });

/** The viewer's saved layout, in the device's settings cache (as a sign-in leaves it). */
const withView = (providersView: "rows" | "cards") =>
  localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ providersView }));
const openFull = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) => {
  withView("cards");
  return open(options);
};
const providerRows = () => [...document.querySelectorAll<HTMLElement>("main li[data-provider-id]")];
const rowOf = (id: string) => providerRows().find((row) => row.dataset.providerId === id)!;
const layout = () =>
  document.querySelector<HTMLElement>('main ul[aria-label="Current providers"]')?.dataset.view;

const params = (device: { location: () => string }) =>
  Object.fromEntries(new URLSearchParams(device.location().split("?")[1] ?? ""));
/** Every value of one parameter, in the URL's order. */
const all = (device: { location: () => string }, key: string) =>
  new URLSearchParams(device.location().split("?")[1] ?? "").getAll(key);

const HEART = tag("Heart");
const MOVE = tag("Care home move");
/** The directory with two tags: Heart on Patel and past Whitford, Care home move on Patel and Cornerstone. */
const tagged = () => [
  ...directory(),
  HEART,
  MOVE,
  recordTag(HEART.id, PATEL.id, "providerId"),
  recordTag(HEART.id, WHITFORD.id, "providerId"),
  recordTag(MOVE.id, PATEL.id, "providerId"),
  recordTag(MOVE.id, CORNERSTONE.id, "providerId"),
];

describe("the directory", () => {
  test("lists primary first, then current by name; past providers show below under their label, with no expand step; Condensed by default with the specialty and one contact action", async () => {
    await open();
    await expect.poll(() => document.querySelector<HTMLElement>("main h1")?.textContent).toBe("Providers");
    await expect.poll(() => listNames("Current providers")).toEqual(CURRENT_NAMES);
    await expect.poll(() => listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    await expect.element(page.getByRole("heading", { name: "Past providers" })).toBeVisible();
    expect(page.getByRole("link", { name: /(Show|Hide) past/ }).query()).toBeNull();

    expect(layout()).toBe("rows");
    expect(providerRows().every((row) => row.hasAttribute("data-condensed"))).toBe(true);
    const patel = rowOf(PATEL.id);
    expect(patel.textContent).toContain("Cardiology");
    expect(patel.querySelector("p.text-sm")).toBeNull();
    // Patel's main action is calling his first number; the row's links are his page, then that.
    const links = [...patel.querySelectorAll("a")].map((a) => [
      a.getAttribute("href"),
      a.getAttribute("aria-label"),
    ]);
    expect(links).toEqual([
      [`${PROVIDERS_URL}/${PATEL.id}`, null],
      ["tel:5550103300", "Call Dr. Samuel Patel, office"],
    ]);
    // Each row has at most one contact action.
    for (const row of providerRows())
      expect(row.querySelectorAll("[data-contact-actions] a").length).toBeLessThanOrEqual(1);
  });

  test("search by specialty (or one matching only a past provider) filters as you type and goes in the URL, with no empty message; a reload (a fresh load of that URL) keeps the box and the list", async () => {
    const device = await open();
    const box = await found(SEARCH);
    await userEvent.type(box, "ortho");
    await expect.poll(() => listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    await expect.poll(() => listNames("Current providers")).toEqual([]);
    await expect.poll(() => params(device).q).toBe("ortho");
    expect(document.querySelector("main [data-empty]")).toBeNull();

    await userEvent.clear(box);
    await userEvent.type(box, "cardio");
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Samuel Patel"]);
    await expect.poll(() => params(device).q).toBe("cardio");
    await expect.poll(() => listNames("Past providers")).toEqual([]);

    const url = device.location();
    await device.screen.unmount();
    await open({ url });
    await expect.poll(() => SEARCH()?.value).toBe("cardio");
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Samuel Patel"]);
  });

  test("a practice's name finds its clinicians too; choosing Clinicians in the filter sheet keeps the search (?q=westside&type=clinician), and survives a reload", async () => {
    const device = await open();
    await userEvent.type(await found(SEARCH), "westside");
    await expect
      .poll(() => listNames("Current providers"))
      .toEqual(["Dr. Elena Alvarez", "Westside Family Medicine"]);
    await expect.poll(() => params(device).q).toBe("westside");
    await chooseFilter("Clinicians");
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Elena Alvarez"]);
    await expect.poll(() => params(device)).toEqual({ q: "westside", type: "clinician" });
    await expect.poll(filterChips).toEqual(["Clinicians"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
    await expect.poll(() => SEARCH()?.value).toBe("westside");

    const url = device.location();
    await device.screen.unmount();
    await open({ url });
    await expect.poll(() => SEARCH()?.value).toBe("westside");
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Elena Alvarez"]);
  });

  test("a type chosen right after typing keeps the search, without waiting for ?q= to reach the URL", async () => {
    const device = await open();
    await userEvent.type(await found(SEARCH), "westside");
    // The box writes ?q= a navigation behind the typing; the option's link must not depend on it.
    await chooseFilter("Clinicians");
    await expect.poll(() => params(device)).toEqual({ q: "westside", type: "clinician" });
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Elena Alvarez"]);
    await expect.poll(() => SEARCH()?.value).toBe("westside");
  });

  test("choosing a type in the filter sheet shows a chip in the URL; x on the chip turns it off", async () => {
    const device = await open();
    await expect.element(filterButton()).toHaveAccessibleName("Filter");

    await chooseFilter("Pharmacies");
    await expect.poll(() => params(device)).toEqual({ type: "pharmacy" });
    await expect.poll(filterChips).toEqual(["Pharmacies"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");

    await userEvent.click(page.getByRole("button", { name: "Pharmacies: clear this filter" }));
    await expect.poll(() => params(device)).toEqual({});
    await expect.poll(filterChips).toEqual([]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter");
    await expect.poll(() => listNames("Current providers")).toEqual(CURRENT_NAMES);
  });

  test("the sheet opens as a card with Type and Tag, each type and tag a choice, no All", async () => {
    await open({ fixtures: tagged() });
    await openFilterSheet();
    expect(document.querySelector('[data-sheet="overlay"]')?.getAttribute("data-placement")).toBe("center");
    expect(sheetSections()).toEqual([
      ["Type", ["Clinicians", "Practices", "Pharmacies", "Other"]],
      ["Tag", ["Care home move", "Heart"]],
    ]);
    expect(filterSheet().getByRole("button", { name: /^All/ }).query()).toBeNull();
  });

  test("with a type on, a tag only on another type isn't offered, and every type in use still is", async () => {
    const pharmacyOnly = tag("Pharmacy only");
    await open({
      url: `${PROVIDERS_URL}?type=clinician`,
      fixtures: [...tagged(), pharmacyOnly, recordTag(pharmacyOnly.id, CORNERSTONE.id, "providerId")],
    });
    await openFilterSheet();
    expect(sheetSections()).toEqual([
      ["Type", ["Clinicians", "Practices", "Pharmacies", "Other"]],
      ["Tag", ["Care home move", "Heart"]],
    ]);
  });

  test("a tag on no provider isn't offered; a tag only on a past provider is", async () => {
    const unused = tag("Unused");
    const retired = tag("Retired");
    await open({
      fixtures: [...tagged(), unused, retired, recordTag(retired.id, WHITFORD.id, "providerId")],
    });
    await openFilterSheet();
    expect(sheetSections()).toEqual([
      ["Type", ["Clinicians", "Practices", "Pharmacies", "Other"]],
      ["Tag", ["Care home move", "Heart", "Retired"]],
    ]);
  });

  test("a search that matches nothing, with no filter on, offers no type or tag, and the footer button closes the sheet", async () => {
    await open({ url: `${PROVIDERS_URL}?q=zzzz`, fixtures: tagged() });
    await openFilterSheet();
    expect(sheetSections()).toEqual([]);
    await userEvent.click(
      filterSheet().getByRole("button", { name: textOf(common)("kit.filterSheet.showNone.providers") }),
    );
    await expect.element(filterSheet()).not.toBeInTheDocument();
  });

  test("two types show both: the URL repeats ?type=, the chips follow the sheet's order, the badge counts one section", async () => {
    const device = await open();
    await chooseFilter("Pharmacies", "Practices");
    await expect.poll(() => all(device, "type")).toEqual(["pharmacy", "practice"]);
    await expect
      .poll(() => listNames("Current providers"))
      .toEqual(["Cornerstone Pharmacy", "Westside Family Medicine", "Mercy General Hospital"]);
    expect(listNames("Past providers")).toEqual([]);
    expect(filterChips()).toEqual(["Practices", "Pharmacies"]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 1 on");
  });

  test("a type and a tag show only the providers with both; a second tag adds its own", async () => {
    const device = await open({ fixtures: tagged() });
    await chooseFilter("Clinicians", "Care home move");
    // Care home move: Patel and Cornerstone, and Cornerstone is a pharmacy.
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Samuel Patel"]);
    expect(listNames("Past providers")).toEqual([]);
    await expect.element(filterButton()).toHaveAccessibleName("Filter, 2 on");

    await chooseFilter("Heart");
    // Heart adds past Whitford, a clinician.
    await expect.poll(() => listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    expect(listNames("Current providers")).toEqual(["Dr. Samuel Patel"]);
    expect(all(device, "tag")).toEqual([MOVE.id, HEART.id]);
    expect(filterChips()).toEqual(["Clinicians", "Care home move", "Heart"]);
  });

  test("an old one-value link lists as before; unknown values drop", async () => {
    const first = await open({ url: `${PROVIDERS_URL}?type=pharmacy&type=dentist`, fixtures: tagged() });
    await expect.poll(() => listNames("Current providers")).toEqual(["Cornerstone Pharmacy"]);
    expect(filterChips()).toEqual(["Pharmacies"]);
    await first.screen.unmount();
    await open({ url: `${PROVIDERS_URL}?tag=${HEART.id}`, fixtures: tagged() });
    await expect.poll(() => listNames("Current providers")).toEqual(["Dr. Samuel Patel"]);
    expect(listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    expect(filterChips()).toEqual(["Heart"]);
  });

  test("the result line counts the providers shown, past ones too", async () => {
    await open();
    await chooseFilter("Clinicians");
    await expect
      .poll(() => listNames("Current providers"))
      .toEqual(["Dr. Elena Alvarez", "Dr. Samuel Patel"]);
    expect(listNames("Past providers")).toEqual(["Dr. Alan Whitford"]);
    await expect
      .element(getByCss("main [data-filter-result]"))
      .toHaveTextContent(textOf(common)("kit.activeFilters.result.providers", { count: 3 }));
  });

  test("a search that matches nothing says so, naming the search", async () => {
    await open({ url: `${PROVIDERS_URL}?q=dentist` });
    await expect
      .poll(() => document.querySelector<HTMLElement>("main [data-empty]")?.textContent)
      .toContain("dentist");
  });
});

describe("Condensed and Full (B-909)", () => {
  test("choosing Full in View options switches to the fuller items and saves providersView, not the timeline's", async () => {
    const saved: unknown[] = [];
    await open({
      api: {
        "me.updatePreferences": (input) => {
          saved.push(input);
          return {};
        },
      },
    });
    await expect.poll(layout).toBe("rows");
    // View options ends the search row, right after Filter, as on the timeline (B-2431).
    const filter = await found(() => document.querySelector<HTMLElement>("main [data-filter-button]"));
    const viewOptions = await found(() =>
      document.querySelector<HTMLElement>('main button[aria-label="View options"]'),
    );
    const row = filter.parentElement!;
    expect(row.contains(viewOptions)).toBe(true);
    expect([...row.querySelectorAll('input[type="search"], button')]).toEqual([
      row.querySelector('input[type="search"]'),
      filter,
      viewOptions,
    ]);
    await userEvent.click(viewOptions);
    const radios = await waitUntil(() => {
      const items = [...document.querySelectorAll<HTMLElement>("[role=menu] [role=menuitemradio]")];
      return items.length ? items : null;
    }, "the View options menu");
    expect(radios.map((r) => r.textContent?.trim())).toEqual(["Condensed", "Full"]);
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    await userEvent.click(await found(() => radios[1]));
    await expect.poll(layout).toBe("cards");
    expect(providerRows().some((row) => row.hasAttribute("data-condensed"))).toBe(false);
    expect(rowOf(PATEL.id).querySelector("p.text-sm")?.textContent).toBe("Clinician · Cardiology");
    await expect.poll(() => saved).toEqual([{ providersView: "cards" }]);
  });
});

describe("a row is one target, with Full's contact line above it (B-422, B-940)", () => {
  const OKAFOR = fx.provider({
    name: "Dr. Nadia Okafor",
    specialty: "Endocrinology",
    phones: [
      { label: "Front desk", number: "(555) 010-9100" },
      { label: "Fax", number: "(555) 010-9101" },
    ],
    address: "77 Lakeview Blvd, Floor 4\nSpringfield, CA 90000",
    email: "front.desk@lakeviewendo.example",
  });
  const RUIZ = fx.provider({ name: "Sam Ruiz", specialty: "Driver", phones: [], email: null, address: null });
  const contactLinks = (row: HTMLElement) =>
    [...row.querySelectorAll<HTMLAnchorElement>("[data-row-contact] a")].map((a) => ({
      action: a.dataset.action,
      href: a.getAttribute("href"),
      name: a.getAttribute("aria-label") ?? a.querySelector(".sr-only")?.textContent?.trim(),
      text: a.textContent.trim(),
      height: a.getBoundingClientRect().height,
    }));

  test("in Full, a row shows its first number and the address as text links and an email button, none when it has none, muted for a past provider; the name still opens the provider", async () => {
    const device = await openFull({ fixtures: [...directory(), OKAFOR, RUIZ] });
    const rowFor = (id: string) =>
      found(() => document.querySelector<HTMLElement>(`main li[data-provider-id="${id}"]`));
    const row = await rowFor(OKAFOR.id);
    const links = contactLinks(row);
    expect(links.map(({ action, href, name }) => [action, href, name])).toEqual([
      ["call", "tel:5550109100", "Call Dr. Nadia Okafor, front desk:"],
      [
        "map",
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("77 Lakeview Blvd, Floor 4, Springfield, CA 90000")}`,
        "Open Dr. Nadia Okafor's address in maps:",
      ],
      ["email", "mailto:front.desk@lakeviewendo.example", "Email Dr. Nadia Okafor"],
    ]);
    expect(links[0]?.text).toContain("(555) 010-9100");
    expect(links[1]?.text).toContain("77 Lakeview Blvd, Floor 4, Springfield, CA 90000");
    // Only the first number shows; the rest are on the provider's page.
    expect(row.textContent).not.toContain("010-9101");
    // Each is a 44px tap target.
    for (const link of links) expect(link.height).toBeGreaterThanOrEqual(44);
    await expect
      .element(page.getByRole("link", { name: "Email Dr. Nadia Okafor" }))
      .toHaveAttribute("href", "mailto:front.desk@lakeviewendo.example");

    // No number, address or email: no contact line and no gap.
    const bare = await rowFor(RUIZ.id);
    expect(bare.querySelector("[data-row-contact]")).toBeNull();
    expect([...bare.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      `${PROVIDERS_URL}/${RUIZ.id}`,
    ]);
    // The body is just the name line and the details line: an untagged row's plain chips show nothing, even for a writer.
    const body = bare.querySelector("[data-provider-name]")?.closest("p")?.parentElement;
    expect([...(body?.children ?? [])].map((c) => c.tagName)).toEqual(["P", "P"]);

    // A past provider's contact line is muted.
    const past = await rowFor(WHITFORD.id);
    expect(past.querySelector("[data-row-contact]")?.classList.contains("text-faint")).toBe(true);
    expect(contactLinks(past).map((l) => l.href)).toEqual(["tel:5550106600"]);

    await userEvent.click(await found(() => row.querySelector<HTMLElement>("a[data-provider-name]")));
    await expect.poll(() => device.location()).toBe(`${PROVIDERS_URL}/${OKAFOR.id}`);
  });

  test("in Full, a reader's row with no tags has no tag line", async () => {
    await openFull({ fixtures: [...directory(), RUIZ], role: "viewer" });
    const row = await found(() =>
      document.querySelector<HTMLElement>(`main li[data-provider-id="${RUIZ.id}"]`),
    );
    const body = row.querySelector("[data-provider-name]")?.closest("p")?.parentElement;
    expect([...(body?.children ?? [])].map((c) => c.tagName)).toEqual(["P", "P"]);
  });

  test.each([
    ["light", "rows"],
    ["dark", "cards"],
  ] as const)("420 (%s, %s): rows truncate, with no horizontal overflow", async (theme, providersView) => {
    withView(providersView);
    await open({ theme });
    await expect.poll(layout).toBe(providersView);
    const page = document.documentElement;
    await expect.poll(() => page.scrollWidth - page.clientWidth).toBeLessThanOrEqual(0);
    await expect
      .poll(() =>
        [...document.querySelectorAll<HTMLElement>("main li[data-provider-id]")].filter(
          (li) => li.scrollWidth > li.clientWidth,
        ),
      )
      .toEqual([]);
  });

  test("a tap on a row (not only the name) opens the provider's page", async () => {
    const device = await openFull();
    const row = await found(() =>
      document.querySelector<HTMLElement>(`main li[data-provider-id="${PATEL.id}"] p.text-sm`),
    );
    await userEvent.click(row, { force: true });
    await expect.poll(() => device.location()).toBe(`${PROVIDERS_URL}/${PATEL.id}`);
    await expect.element(page.getByRole("heading", { level: 1, name: "Dr. Samuel Patel" })).toBeVisible();
  });
});

describe("who sees what", () => {
  test("a writer gets Add provider; a viewer sees the same list with no Add; the header is just “Providers” for both", async () => {
    const device = await open({ role: "caretaker" });
    await expect.poll(() => ADD_PROVIDER()?.getAttribute("aria-label")).toBe("Add provider");
    await expect
      .poll(() => pageHeader())
      .toEqual({ h1: "Providers", namesRecipient: false, viewerNote: false });
    await device.screen.unmount();

    await open({ role: "viewer" });
    await expect.poll(() => listNames("Current providers")).toEqual(CURRENT_NAMES);
    await expect
      .poll(() => pageHeader())
      .toEqual({ h1: "Providers", namesRecipient: false, viewerNote: false });
    expect(ADD_PROVIDER()).toBeNull();
  });

  test("a viewer's header Print opens the care booklet with Providers, Care team contacts and Visit notes ticked", async () => {
    const device = await open({ role: "viewer", route: [...PROVIDER_ROUTES, BOOKLET_ROUTE] });
    await expect.poll(() => listNames("Current providers")).toEqual(CURRENT_NAMES);
    await userEvent.click(page.getByRole("link", { name: "Print", exact: true }));
    const booklet = `/app/groups/${GROUP}/booklet?pages=providers,contacts,visit-notes`;
    await expect.poll(() => device.location()).toBe(booklet);
    const ticked = () =>
      [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")]
        .filter((box) => box.checked)
        .map((box) => box.dataset.bookletPick);
    await expect.poll(ticked).toEqual(["providers", "contacts", "visit-notes"]);
  });

  test("a viewer's …/providers/new and …/:id/edit are the list (search kept), with no form", async () => {
    const device = await open({ role: "viewer", url: `${PROVIDERS_URL}/new?type=pharmacy` });
    await expect.poll(() => device.location()).toBe(`${PROVIDERS_URL}?type=pharmacy`);
    expect(FORM()).toBeNull();
    await device.screen.unmount();

    const edit = await open({ role: "viewer", url: `${PROVIDERS_URL}/${PATEL.id}/edit` });
    await expect.poll(() => edit.location()).toBe(PROVIDERS_URL);
    await waitUntil(() => listNames("Current providers").length > 0);
    expect(FORM()).toBeNull();
    await expect.poll(() => listNames("Current providers")).toEqual(CURRENT_NAMES);
  });

  test("a non-member's …/providers?q=cardio is Not found, naming no one", async () => {
    await open({ role: null, url: `${PROVIDERS_URL}?q=cardio` });
    await expect.element(page.getByRole("heading", { level: 1, name: "Not found" })).toBeVisible();
    expect(
      /Moreno|Alvarez|Patel|Westside|Cornerstone|Maria/.test(
        document.querySelector<HTMLElement>("main")?.innerText ?? "",
      ),
    ).toBe(false);
  });
});

describe("importing from another group (B-48)", () => {
  // The second group's directory: its own Westside and Cornerstone (already
  // here by type and folded name), a practice that isn't here and its
  // clinician, and a clinician at its Westside (which maps to this group's).
  // A third group, where the user only views, can be a source too.
  const SECOND = SECOND_GROUP.id;
  const THEIR_WESTSIDE = fx.provider({
    groupId: SECOND,
    type: "practice",
    name: "westside  family medicine",
  });
  const THEIR_CORNERSTONE = fx.provider({ groupId: SECOND, type: "pharmacy", name: "Cornerstone Pharmacy" });
  const HARBOR = fx.provider({
    groupId: SECOND,
    type: "practice",
    name: "Harbor Clinic",
    specialty: "Geriatrics",
  });
  const OKAFOR = fx.provider({ groupId: SECOND, name: "Dr. Nia Okafor", practiceId: HARBOR.id });
  const RIVERA = fx.provider({ groupId: SECOND, name: "Dr. Ana Rivera", practiceId: THEIR_WESTSIDE.id });
  const LINDQVIST_NOTES = fx.document({
    ownerId: LINDQVIST.id,
    groupId: SECOND,
    subject: "provider",
    text: "Bring the hearing aids in their case.",
  });
  const THIRD = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b03", name: "Moreau Family" };
  const third = () => [
    fx.group({ id: THIRD.id, name: THIRD.name }),
    fx.recipient({
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c03",
      groupId: THIRD.id,
      name: "Jules Moreau",
      preferredName: null,
    }),
    fx.member({ userId: TEST_USER.id, groupId: THIRD.id, role: "viewer" }),
    fx.provider({ groupId: THIRD.id, name: "Dr. Paul Moreau", specialty: "Podiatry" }),
  ];
  const world = () => [
    ...directory(),
    ...secondGroup(),
    THEIR_WESTSIDE,
    THEIR_CORNERSTONE,
    HARBOR,
    OKAFOR,
    RIVERA,
    LINDQVIST_NOTES,
  ];

  const IMPORT = () => document.querySelector<HTMLAnchorElement>("main [data-import-providers]");
  const rows = () =>
    [...document.querySelectorAll<HTMLElement>("[role=dialog] li[data-import-row]")].map((li) => ({
      name: li.querySelector("[data-import-name]")!.textContent.trim(),
      disabled: li.querySelector("input")!.disabled,
      here: li.textContent.includes(importText.text.alreadyHere),
    }));
  const row = (name: string) =>
    [...document.querySelectorAll<HTMLLIElement>("[role=dialog] li[data-import-row]")].find(
      (li) => li.querySelector("[data-import-name]")?.textContent.trim() === name,
    )!;
  const tick = async (name: string) => userEvent.click(await found(() => row(name).querySelector("input")));
  const SUBMIT = () => document.querySelector<HTMLButtonElement>("[role=dialog] [data-import-submit]");
  const STATUS = () =>
    document.querySelector<HTMLElement>("[role=dialog] [data-import-status]")?.textContent ?? "";
  const NOTES_RULE = () =>
    document.querySelector<HTMLElement>("[role=dialog] [data-notes-rule]")?.textContent;
  const openSheet = async (options: Partial<Parameters<typeof open>[0]> = {}) => {
    const device = await open({ fixtures: world(), ...options });
    await userEvent.click(await found(IMPORT));
    await found(() => document.querySelector<HTMLElement>("[role=dialog] [data-import-sheet]"));
    return device;
  };

  test("the action is for writers who belong to another group; a viewer's or a one-group writer's URL is the list", async () => {
    let device = await open({ fixtures: world(), role: "caretaker" });
    await expect.poll(() => IMPORT()?.getAttribute("aria-label")).toBe("Import from another group");
    await device.screen.unmount();

    device = await open();
    await expect.poll(ADD_PROVIDER).not.toBeNull();
    expect(IMPORT()).toBeNull();
    await device.screen.unmount();

    device = await open({ fixtures: world(), role: "viewer" });
    expect(IMPORT()).toBeNull();
    await device.screen.unmount();

    device = await open({ fixtures: world(), role: "viewer", url: `${PROVIDERS_URL}/import?q=west` });
    await expect.poll(() => device.location()).toBe(`${PROVIDERS_URL}?q=west`);
    expect(SHEET()).toBeNull();
    await device.screen.unmount();

    device = await open({ url: `${PROVIDERS_URL}/import` });
    await expect.poll(() => device.location()).toBe(PROVIDERS_URL);
  });

  test("pick a group, then its providers list in directory order; already here is disabled; the notes rule names the group", async () => {
    await openSheet({ fixtures: [...world(), ...third()] });
    expect(rows()).toEqual([]);
    await userEvent.click(page.getByRole("radio", { name: "Lou Lindqvist" }));
    await waitUntil(() => rows().length > 0, "the second group's providers");
    expect(rows()).toEqual([
      { name: "Dr. Grace Lindqvist", disabled: false, here: false },
      { name: "Cornerstone Pharmacy", disabled: true, here: true },
      { name: "Dr. Ana Rivera", disabled: false, here: false },
      { name: "Dr. Nia Okafor", disabled: false, here: false },
      { name: "Harbor Clinic", disabled: false, here: false },
      { name: "westside  family medicine", disabled: true, here: true },
    ]);
    await expect.poll(NOTES_RULE).toBe(notesStayIn("Lou Lindqvist"));
    await expect.poll(() => SUBMIT()?.textContent).toBe(importButtonLabel(0));
    await expect.poll(() => SUBMIT()?.disabled).toBe(true);

    // The directory's search and type chips.
    const search = page.getByRole("searchbox", { name: "Search providers in Lou Lindqvist" });
    await userEvent.type(search, "harbor");
    await expect.poll(() => rows().map((r) => r.name)).toEqual(["Dr. Nia Okafor", "Harbor Clinic"]);
    await userEvent.clear(search);
    await userEvent.click(page.getByRole("button", { name: "Pharmacies" }));
    await expect.poll(() => rows().map((r) => r.name)).toEqual(["Cornerstone Pharmacy"]);

    // A group where the user only views is a source too.
    await userEvent.click(page.getByRole("radio", { name: "Jules Moreau" }));
    await expect.poll(() => rows().map((r) => r.name)).toEqual(["Dr. Paul Moreau"]);
    await expect.poll(NOTES_RULE).toBe(notesStayIn("Jules Moreau"));
  });

  test("importing adds copies to the list with the counts: a practice reused, another copied first, primary off, no notes", async () => {
    const device = await openSheet();
    // One other group: it's chosen already.
    await waitUntil(() => rows().length > 0, "the second group's providers");
    await tick("Dr. Grace Lindqvist");
    await tick("Dr. Nia Okafor");
    await tick("Dr. Ana Rivera");
    await expect.poll(() => SUBMIT()?.textContent).toBe(importButtonLabel(3));
    await userEvent.click(await found(SUBMIT));
    // Three added: one with no practice, one with its practice copied along, one reusing this group's.
    const added = (id: string, practice: "copied" | "reused" | null) =>
      ({ sourceId: id, status: "added", id, practice, practiceId: practice && `${id}-practice` }) as const;
    await expect
      .poll(STATUS)
      .toBe(importSummary([added("a", null), added("b", "copied"), added("c", "reused")]));
    await device.settle();

    await expect
      .poll(() => listNames("Current providers"))
      .toEqual(
        expect.arrayContaining(["Dr. Grace Lindqvist", "Dr. Nia Okafor", "Dr. Ana Rivera", "Harbor Clinic"]),
      );
    await expect
      .poll(() =>
        rows()
          .filter((r) => r.disabled)
          .map((r) => r.name),
      )
      .toEqual([
        "Dr. Grace Lindqvist",
        "Cornerstone Pharmacy",
        "Dr. Ana Rivera",
        "Dr. Nia Okafor",
        "Harbor Clinic",
        "westside  family medicine",
      ]);
    await expect.poll(() => SUBMIT()?.textContent).toBe(importButtonLabel(0));

    type Copy = {
      id: string;
      name: string;
      practice_id: string | null;
      is_primary: number;
      specialty: string;
    };
    const copies = await device.query<Copy>(
      `SELECT id, name, practice_id, is_primary, specialty FROM provider
       WHERE group_id = ? AND name IN ('Dr. Grace Lindqvist', 'Dr. Nia Okafor', 'Dr. Ana Rivera', 'Harbor Clinic')`,
      [GROUP],
    );
    const byName = Object.fromEntries(copies.map((c) => [c.name, c]));
    expect(copies).toHaveLength(4);
    expect(byName["Dr. Ana Rivera"]?.practice_id).toBe(WESTSIDE.id);
    expect(byName["Dr. Nia Okafor"]?.practice_id).toBe(byName["Harbor Clinic"]?.id);
    expect(byName["Harbor Clinic"]?.specialty).toBe("Geriatrics");
    expect(byName["Dr. Grace Lindqvist"]).toMatchObject({ is_primary: 0, specialty: "Audiology" });
    expect(byName["Dr. Grace Lindqvist"]?.id).not.toBe(LINDQVIST.id);
    expect(
      await device.query("SELECT id FROM note_document WHERE provider_id = ?", [
        byName["Dr. Grace Lindqvist"]?.id,
      ]),
    ).toEqual([]);

    // Ordinary provider creates, the practice before its clinician.
    const puts = (await device.queued())
      .filter((w) => w.type === "provider" && w.op === "PUT")
      .map((w) => w.id);
    expect(puts).toHaveLength(4);
    expect(puts.indexOf(byName["Harbor Clinic"]?.id ?? "")).toBeLessThan(
      puts.indexOf(byName["Dr. Nia Okafor"]?.id ?? ""),
    );
    // The source group is untouched.
    expect(await device.query("SELECT id FROM provider WHERE group_id = ?", [SECOND])).toHaveLength(6);
  });

  describe("asking before losing ticks (B-603)", () => {
    const SHEET = () => document.querySelector("[role=dialog] [data-import-sheet]");
    const asked = () => document.querySelector("dialog[open]") !== null;
    const close = () => userEvent.click(page.getByRole("button", { name: "Close" }));
    const search = async (text: string) =>
      userEvent.fill(await found(() => document.querySelector("[role=dialog] input[type=search]")), text);
    const ready = async () => {
      await openSheet();
      await waitUntil(() => rows().length > 0, "the second group's providers");
    };

    test("a tick asks (a tick a search has hidden too) and Discard closes; no ticks and a finished import close without asking", async () => {
      await ready();
      const reopen = async () => {
        await userEvent.click(await found(IMPORT));
        await found(() => document.querySelector<HTMLElement>("[role=dialog] [data-import-sheet]"));
        await waitUntil(() => rows().length > 0, "the second group's providers");
      };
      // No ticks closes without asking, even after a search.
      await search("Rivera");
      await close();
      await expect.poll(SHEET).toBeNull();
      expect(asked()).toBe(false);

      // A tick a search has hidden still asks; Discard closes.
      await reopen();
      await tick("Dr. Nia Okafor");
      await search("Rivera");
      await expect.poll(() => rows().map((r) => r.name)).toEqual(["Dr. Ana Rivera"]);
      await close();
      await expect.poll(asked).toBe(true);
      await userEvent.click(page.getByRole("button", { name: "Discard" }));
      await expect.poll(SHEET).toBeNull();

      // After a successful import, Close doesn't ask.
      await reopen();
      await tick("Dr. Ana Rivera");
      await userEvent.click(await found(SUBMIT));
      await expect.poll(STATUS).not.toBe("");
      await close();
      await expect.poll(SHEET).toBeNull();
      expect(asked()).toBe(false);
    });
  });
});
