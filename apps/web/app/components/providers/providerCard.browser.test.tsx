import type { ProviderType } from "@caretook/data/schema";
import type { DeviceRoute } from "../../../test/device";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { at, fx, recordTag, tag, TEST_GROUP, TEST_USER, todo } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { getByCss } from "../../../test/locators";
import {
  MEDICATION_ROUTES,
  medicationUrl,
  RECIPIENT,
} from "../../routes/app/groups/medications/medicationWorld";
import * as todoRoute from "../../routes/app/groups/todo/route";
import { PLACES_URL, PROVIDER_ROUTES, PROVIDERS_URL } from "../../routes/app/groups/providers/providerWorld";
import * as search from "../../routes/app/groups/search/route";
import { providerTypeFill } from "./ProviderTypeIcon";

// One provider display: the same provider in the
// directory, in search and on a medication's page is one `ProviderCard`,
// with its name linking to its page, its type icon in its type's color
// (past faded, removed plain; never starred) with a Primary star on its corner (B-2510), the Past badge, its tag chips and a Call link; a deleted prescriber reads
// "Removed provider", greyed, with no link or actions (scrubbed or not); an easy role's search result opens
// its read-only sheet. Condensed rows give the name its own line. The device is offline throughout. Each screen's own
// rules stay in its own tests (providers, search, medication).

const G = TEST_GROUP.id;
const HEART = tag("Heart");
const HALVORSEN_VALUES = {
  name: "Dr. Wren Halvorsen",
  type: "clinician" as const,
  specialty: "Cardiology",
  isPrimary: 1,
  phones: [{ label: "Office", number: "(555) 010-7700" }],
};
const HALVORSEN = fx.provider(HALVORSEN_VALUES);
const PHARMACY = fx.provider({
  name: "Halvorsen Square Pharmacy",
  type: "pharmacy",
  specialty: null,
  status: "past",
  phones: [{ label: "Pharmacy", number: "(555) 010-7800" }],
});
const DROPS = fx.medication({ name: "Timolol drops", prescriberId: HALVORSEN.id, pharmacyId: PHARMACY.id });

const world = () => [
  RECIPIENT,
  HEART,
  HALVORSEN,
  PHARMACY,
  DROPS,
  recordTag(HEART.id, HALVORSEN.id, "providerId"),
];

const SEARCH_ROUTE: DeviceRoute = { path: "/app/groups/:groupId/search", module: search };
const SEARCH_URL = `/app/groups/${G}/search?q=halvorsen`;

/** Whether an icon's circle has its type's own fill, not the plain one. */
const hasTypeFill = (circle: HTMLElement | null) => {
  const fill = providerTypeFill(circle?.dataset.providerType as ProviderType);
  return !!circle && !!fill && fill.split(" ").every((name) => circle.classList.contains(name));
};

/** What a provider's row shows, wherever it is. */
const shows = (row: HTMLElement) => ({
  name: row.querySelector("[data-provider-name]")?.textContent?.trim(),
  href: row.querySelector("a[data-provider-name]")?.getAttribute("href") ?? null,
  type: row.querySelector<HTMLElement>("[data-provider-type]")?.dataset.providerType,
  colored: hasTypeFill(row.querySelector<HTMLElement>("[data-provider-type]")),
  primary: row.querySelector("[data-primary]")?.textContent?.trim() ?? null,
  badges: [...row.querySelectorAll("[data-marker]")].map((b) => b.textContent?.trim()),
  tags: [...row.querySelectorAll<HTMLElement>("[data-tag-chip]")].map((c) => c.dataset.tagChip),
  call: row.querySelector('a[data-action="call"]')?.getAttribute("href") ?? null,
});

const HALVORSEN_SHOWS = {
  name: "Dr. Wren Halvorsen",
  href: `/app/groups/${G}/providers/${HALVORSEN.id}`,
  type: "clinician",
  colored: true,
  primary: "Primary",
  badges: [],
  tags: [HEART.id],
  call: "tel:5550107700",
};
const PHARMACY_SHOWS = {
  name: "Halvorsen Square Pharmacy",
  href: `/app/groups/${G}/providers/${PHARMACY.id}`,
  type: "pharmacy",
  colored: true,
  primary: null,
  badges: ["Past"],
  tags: [],
  call: "tel:5550107800",
};

const rowIn = (selector: string) =>
  found(() => document.querySelector<HTMLElement>(`main li${selector}`), { message: selector });

describe("one provider display", () => {
  test("search shows the same, its name marked, and its name opens the provider's page", async () => {
    const device = await renderWithDevice({
      route: [SEARCH_ROUTE, ...PROVIDER_ROUTES],
      url: SEARCH_URL,
      fixtures: world(),
      search: true,
    });
    const row = await rowIn(`[data-result="provider"][data-result-id="${HALVORSEN.id}"]`);
    expect(shows(row)).toEqual(HALVORSEN_SHOWS);
    expect(row.querySelector("[data-provider-name] mark")?.textContent?.toLowerCase()).toBe("halvorsen");
    expect(shows(await rowIn(`[data-result="provider"][data-result-id="${PHARMACY.id}"]`))).toEqual(
      PHARMACY_SHOWS,
    );
    await userEvent.click(getByCss(`li[data-result-id="${HALVORSEN.id}"] a[data-provider-name]`));
    await expect.poll(() => device.location()).toBe(HALVORSEN_SHOWS.href);
  });

  test('a medication\'s page shows the same under Prescriber and Pharmacy, with all quick actions; a deleted prescriber then reads "Removed provider", greyed, with no link, badges, tags or actions, scrubbed or not', async () => {
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(DROPS.id),
      fixtures: world(),
    });
    expect(shows(await rowIn('[data-medication-provider="prescriber"]'))).toEqual(HALVORSEN_SHOWS);
    expect(shows(await rowIn('[data-medication-provider="pharmacy"]'))).toEqual(PHARMACY_SHOWS);
    await device.sync([fx.provider({ ...HALVORSEN_VALUES, id: HALVORSEN.id, deletedAt: at() })]);
    await device.settle();
    await expect
      .poll(async () => shows(await rowIn('[data-medication-provider="prescriber"]')))
      .toEqual({
        ...HALVORSEN_SHOWS,
        name: expect.not.stringContaining("Halvorsen") as unknown,
        href: null,
        colored: false,
        primary: null,
        badges: [],
        tags: [],
        call: null,
      });
    const row = await rowIn('[data-medication-provider="prescriber"]');
    expect(row.querySelector("a, button")).toBeNull();
    expect(row.querySelector("[data-provider-name]")?.classList.contains("text-faint")).toBe(true);
    expect(row.textContent).not.toContain("Halvorsen");
    // Scrubbed by the delete: no name, specialty or phones left.
    await device.sync([
      fx.provider({ id: HALVORSEN.id, name: "", specialty: null, phones: [], deletedAt: at() }),
    ]);
    await device.settle();
    await expect
      .poll(async () => shows(await rowIn('[data-medication-provider="prescriber"]')).name)
      .toMatch(/\S/);
  });

  test("an easy role's search result opens its read-only sheet", async () => {
    await renderWithDevice({
      route: SEARCH_ROUTE,
      url: SEARCH_URL,
      fixtures: world(),
      search: true,
      role: "easy_helper",
    });
    const row = await rowIn(`[data-result="provider"][data-result-id="${HALVORSEN.id}"]`);
    expect(row.querySelector("a[data-provider-name]")).toBeNull();
    expect(shows(row).call).toBe(HALVORSEN_SHOWS.call);
    await userEvent.click(
      getByCss(`li[data-result-id="${HALVORSEN.id}"] button[data-provider-name][data-opens-sheet]`),
    );
    await waitUntil(
      () =>
        document.querySelector<HTMLElement>("[role=dialog] [data-easy-sheet]")?.dataset.easySheet ===
        "provider",
      "the provider's sheet",
    );
  });
});

describe("a condensed row's two lines (B-1179)", () => {
  const LONG = fx.provider({
    name: "Dr. Persephone Vandermeer-Castellanos of Westside Family Practice",
    specialty: "Geriatric medicine",
    isPrimary: 1,
    phones: [{ label: "Office", number: "(555) 010-7900" }],
    email: "castellanos@westside.example",
    address: "12 Juniper Way, Springfield, CA 90000",
  });
  const BARE = fx.provider({ name: "Sam Ruiz", specialty: "Driver", phones: [], email: null, address: null });
  const TODO = todo({ title: "Call about the referral", providerId: LONG.id });
  const MOVE = tag("Care home move planning");
  const fixtures = () => [
    ...world(),
    LONG,
    BARE,
    MOVE,
    TODO,
    recordTag(HEART.id, LONG.id, "providerId"),
    recordTag(MOVE.id, LONG.id, "providerId"),
  ];
  const TODO_ROUTES = [
    { path: "/app/groups/:groupId/todos/:todoId", module: todoRoute },
    ...PROVIDER_ROUTES,
  ] as DeviceRoute[];
  const box = (el: Element | null) => {
    if (!el) throw new Error("no such element");
    return el.getBoundingClientRect();
  };
  const extras = (row: HTMLElement) => row.querySelector<HTMLElement>("[data-provider-extras]");
  const OWN_TARGETS = "[data-quick-tag-add], [data-contact-actions] a, [data-todo-link-remove]";

  const expectTwoLines = (row: HTMLElement) => {
    const line = row.querySelector("[data-provider-name]")?.closest("p") ?? null;
    const second = box(extras(row));
    expect(second.left).toBe(box(line).left);
    for (const part of row.querySelectorAll("[data-marker], [data-quick-tags]"))
      expect(box(part).top).toBeGreaterThanOrEqual(box(line).bottom);
    expect(box(row.querySelector("[data-marker], [data-quick-tags], [data-tag-chips]")).left).toBe(
      second.left,
    );
    // The contact actions: a column on the right, centred on the row (B-2510).
    const actions = box(row.querySelector("[data-contact-actions]"));
    expect(actions.left).toBeGreaterThanOrEqual(box(line).right);
    const middle = (b: DOMRect) => b.top + b.height / 2;
    expect(Math.abs(middle(actions) - middle(box(row)))).toBeLessThanOrEqual(2);
  };
  /** Each own target takes every tap within 22px of its centre (so no other target, nor the row's open target, reaches in). */
  const expectFullTargets = (row: HTMLElement) => {
    const targets = [...row.querySelectorAll<HTMLElement>(OWN_TARGETS)];
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      target.scrollIntoView({ block: "center" });
      const t = box(target);
      const [x, y] = [t.left + t.width / 2, t.top + t.height / 2];
      for (const [dx, dy] of [
        [-21, 0],
        [21, 0],
        [0, -21],
        [0, 21],
      ] as const) {
        const hit = document.elementFromPoint(x + dx, y + dy);
        expect(target.contains(hit), `${target.getAttribute("aria-label")} at ${dx},${dy}`).toBe(true);
      }
    }
    return targets.length;
  };

  test.each([320, 900])(
    "at %ipx a long name has its line; the badge and tags are under it, the actions in a right column",
    async (width) => {
      await renderWithDevice({ route: PROVIDER_ROUTES, url: PROVIDERS_URL, fixtures: fixtures(), width });
      const row = await rowIn(`[data-provider-id="${LONG.id}"][data-condensed]`);
      expectTwoLines(row);
      const line = box(row.querySelector("[data-provider-name]")?.closest("p") ?? null);
      // Only the type icon, the actions' column and the row's padding beside it.
      expect(box(row).width - line.width).toBeLessThanOrEqual(68 + 44);
      // The tags are plain now: just the contact action is a target.
      expect(expectFullTargets(row)).toBe(1);
      for (const el of [row, document.documentElement])
        expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
    },
  );

  test("the directory shows each provider's name linking to the page, type icon, badges, plain tags and Call; the contact action acts without opening the provider; a tap between them opens it", async () => {
    const device = await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: PROVIDERS_URL,
      fixtures: fixtures(),
    });
    expect(shows(await rowIn(`[data-provider-id="${HALVORSEN.id}"]`))).toEqual(HALVORSEN_SHOWS);
    const row = await rowIn(`[data-provider-id="${LONG.id}"]`);
    let called = "";
    const onClick = (e: MouseEvent) => {
      called = (e.target as Element).closest("a")?.getAttribute("href") ?? "";
      e.preventDefault();
    };
    row.addEventListener("click", onClick);
    await userEvent.click(page.getByCss(`li[data-provider-id="${LONG.id}"] a[data-action="call"]`));
    row.removeEventListener("click", onClick);
    expect(called).toBe("tel:5550107900");
    expect(device.location()).toBe(PROVIDERS_URL);
    // The row's chips are plain: no Add tag, no ×, no ⋯.
    expect(row.querySelector("[data-quick-tag-add], [data-tag-remove], [data-menu-trigger]")).toBeNull();
    const name = row.querySelector("[data-provider-name]");
    const second = box(extras(row));
    expect(document.elementFromPoint(second.left - 4, second.top + 1)).toBe(name);
    await device.screen.unmount();
    await renderWithDevice({ route: PROVIDER_ROUTES, url: PLACES_URL, fixtures: fixtures() });
    expect(shows(await rowIn(`[data-provider-id="${PHARMACY.id}"]`))).toEqual(PHARMACY_SHOWS);
  });

  test("with nothing for the second line, a viewer's row is one line with no gap; a tag or a badge brings it back", async () => {
    await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: PROVIDERS_URL,
      fixtures: fixtures(),
      role: "viewer",
    });
    const row = await rowIn(`[data-provider-id="${BARE.id}"]`);
    expect(box(extras(row)).height).toBe(0);
    // The icon's height and the row's padding, nothing else.
    expect(box(row).height).toBeLessThanOrEqual(box(row.querySelector("[data-provider-type]")).height + 25);
    const tagged = await rowIn(`[data-provider-id="${LONG.id}"]`);
    expect(box(extras(tagged)).height).toBeGreaterThan(0);
    expect(tagged.querySelector("[data-quick-tag-add], [data-tag-remove]")).toBeNull();
  });

  test("a full row's mail icon is drawn as its phone icon is, in a 44px link", async () => {
    localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ providersView: "cards" }));
    await renderWithDevice({ route: PROVIDER_ROUTES, url: PROVIDERS_URL, fixtures: fixtures() });
    const mail = await found(() =>
      document.querySelector<HTMLElement>(`li[data-provider-id="${LONG.id}"] a[data-action="email"]`),
    );
    const drawn = (action: string) => {
      const icon = mail.closest("[data-row-contact]")?.querySelector(`a[data-action="${action}"] svg`);
      if (!icon) throw new Error(`no ${action} icon`);
      const { width, height } = box(icon);
      const { color, opacity } = getComputedStyle(icon);
      return { width, height, color, opacity };
    };
    expect(drawn("email")).toEqual(drawn("call"));
    expect(box(mail).width).toBeGreaterThanOrEqual(44);
    expect(box(mail).height).toBeGreaterThanOrEqual(44);
  });

  test("on a phone a medication's prescriber shows their whole name", async () => {
    const med = fx.medication({ name: "Latanoprost drops", prescriberId: LONG.id });
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(med.id),
      fixtures: [RECIPIENT, LONG, med],
      width: 320,
    });
    const row = await rowIn('[data-medication-provider="prescriber"]');
    const name = await found(() => row.querySelector<HTMLElement>("[data-provider-name]"));
    // Cut short, the text is wider than its box.
    const text = document.createRange();
    text.selectNodeContents(name);
    expect(text.getBoundingClientRect().width).toBeLessThanOrEqual(box(name).width + 1);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  });

  test("a removed prescriber keeps its label and one line", async () => {
    const gone = fx.provider({ ...HALVORSEN_VALUES, deletedAt: at() });
    const med = fx.medication({ name: "Latanoprost drops", prescriberId: gone.id });
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: medicationUrl(med.id),
      fixtures: [RECIPIENT, gone, med],
    });
    const row = await rowIn('[data-medication-provider="prescriber"]');
    expect(extras(row)).toBeNull();
    const line = row.querySelector("[data-provider-name]")?.closest("p") ?? null;
    expect(box(line?.previousElementSibling ?? null).bottom).toBeLessThanOrEqual(box(line).top);
    expect(box(row).bottom - box(line).bottom).toBeLessThanOrEqual(14);
  });

  test.each([320])(
    "at %ipx a todo's link keeps its label above the name and Remove at the end, plain chips, every target 44px",
    async (width) => {
      const device = await renderWithDevice({
        route: TODO_ROUTES,
        url: `/app/groups/${G}/todos/${TODO.id}`,
        fixtures: fixtures(),
        width,
      });
      const row = await rowIn('[data-todo-link="provider"]');
      expectTwoLines(row);
      const line = row.querySelector("[data-provider-name]")?.closest("p") ?? null;
      expect(line?.previousElementSibling?.textContent).toBe("Provider");
      expect(box(row.querySelector("[data-todo-link-remove]")).left).toBeGreaterThanOrEqual(
        box(extras(row)).right,
      );
      expect(expectFullTargets(row)).toBe(row.querySelectorAll("[data-contact-actions] a").length + 1);
      for (const el of [row, document.documentElement])
        expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth);
      const here = device.location();
      await userEvent.click(page.getByCss("[data-todo-link-remove]"));
      await expect.poll(() => document.querySelector('[data-todo-link="provider"]')).toBeNull();
      expect(device.location()).toBe(here);
    },
  );
});
