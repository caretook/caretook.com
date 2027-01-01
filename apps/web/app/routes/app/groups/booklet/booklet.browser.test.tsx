import type { DeviceOptions } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { frame, medicationPrint, medications } from "@caretook/data/i18n";
import { Link } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { LIST, MEDICATION_ROUTES } from "../medications/medicationWorld";
import * as booklet from "./route";
import { page as frontPage } from "./pages/front";
import { page as asNeededLogPage } from "./pages/asNeededLog";
import { page as routinePage } from "./pages/routine";
import { page as timelinePage } from "./pages/timeline";
import { page as visitNotesPage } from "./pages/visitNotes";
import { BookletLink } from "~/components/print/controls";
import { appUrls } from "~/lib/app-shell/appUrls";
import { bookletPageState } from "~/lib/booklet/bookletLink";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../../test/device";
import { allergy, condition, fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { PROBE } from "../../../../../test/probe";
import { onPhone, printer } from "../../../../../test/standInCapture";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => import("../../../../../test/standInCapture"));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));

// The care booklet's page: the checklist and `?pages=`, Print, the front
// page from the device's copy, and how it prints (only the ticked pages,
// each on its own sheet). The page contract and selection rules are
// unit-tested in lib/booklet/booklet.test.ts.

const URL = appUrls.booklet(TEST_GROUP.id);
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

// Grandma June lives where it's already tomorrow (UTC+14): the page's
// printed date is her day, not the test device's (Jun 9, 2027).
const RECIPIENT = {
  name: "June Moreno",
  preferredName: "Grandma June",
  dateOfBirth: "1940-06-02",
  timeZone: "Pacific/Kiritimati",
  codeStatus: "dnr",
  bloodType: "A+",
  primaryLanguage: "English",
  pronouns: "she/her",
  notes: "Hard of hearing on the right: sit on her left.",
};

const WORLD = [
  allergy({ substance: "Latex", severity: "mild" }),
  allergy({ substance: "Penicillin", reaction: "hives", severity: "severe" }),
  allergy({ substance: "Sulfa", severity: "moderate" }),
  condition({ name: "Type 2 diabetes", sinceYear: 2015 }),
  condition({ name: "Atrial fibrillation" }),
  condition({ name: "Shingles", status: "resolved" }),
];

const open = ({
  role = "owner",
  url = URL,
  ...options
}: Partial<DeviceOptions> & { role?: GroupRole } = {}) =>
  renderWithDevice({
    route: ROUTE,
    url,
    role,
    bareDevice: true,
    ...options,
    fixtures: [fx.group(), fx.recipient(RECIPIENT), fx.member({ userId: TEST_USER.id, role }), WORLD],
  });

const front = () => document.querySelector("main [data-booklet-page=front]");
const picks = () =>
  [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")].map(
    (box) => `${box.dataset.bookletPick}${box.checked ? "+" : "-"}`,
  );
/** Whether each entry is ticked, by id: the booklet's other pages come and go by role, so tests name their own. */
const ticked = () =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")].map((box) => [
      box.dataset.bookletPick ?? "",
      box.checked,
    ]),
  );
const tickedOthers = () =>
  Object.entries(ticked())
    .filter(([id, on]) => id !== "front" && on)
    .map(([id]) => id);
const lines = (): Record<string, string | undefined> =>
  Object.fromEntries(
    [...(front()?.querySelectorAll<HTMLElement>("[data-front-line]") ?? [])].map(
      (el): [string, string | undefined] => [
        el.dataset.frontLine ?? "",
        el.querySelector("dd")?.textContent?.trim(),
      ],
    ),
  );
const texts = (sel: string) =>
  [...(front()?.querySelectorAll(sel) ?? [])].map((el) => el.textContent?.trim() ?? "");
const field = (f: string) => front()?.querySelector(`[data-booklet-field="${f}"]`)?.textContent?.trim();
const unselectAll = () => page.getByRole("button", { name: "Unselect all", exact: true });
const selectAll = () => page.getByRole("button", { name: "Select all", exact: true });
const pickAll = () => document.querySelector<HTMLButtonElement>("main [data-booklet-pick-all]");
const pick = (id: string) => document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${id}"]`);
const alertText = () =>
  document.querySelector("main [data-booklet-controls] [role=alert]")?.textContent ?? "";
const printButton = () => page.getByRole("button", { name: "Print" });

afterEach(async () => {
  await commands.media(null);
  vi.restoreAllMocks();
});

describe("the care booklet", () => {
  test("on a phone the page never scrolls sideways: a wide sheet's table scrolls in its own box", async () => {
    await open({ width: 375 });
    await expect.poll(() => ticked().front).toBe(true);
    await expect
      .poll(() => document.querySelector(`main [data-booklet-page="${timelinePage.id}"]`))
      .not.toBeNull();
    expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
    // Every sheet's table, the wide write-in ones included, sits in a box that scrolls sideways.
    const tables = [...document.querySelectorAll("main [data-booklet-page] table")];
    expect(tables.length).toBeGreaterThan(0);
    expect(
      tables.map((table) => table.parentElement && getComputedStyle(table.parentElement).overflowX),
    ).toEqual(tables.map(() => "auto"));
  });

  test("in the iPhone app it has the checklist and Print, which opens the phone's dialog once, with no page margin left to lose the last sheets, and says so when it can't open", async () => {
    onPhone();
    const inBrowser = vi.spyOn(window, "print").mockImplementation(() => undefined);
    let up = () => {};
    const dialog = vi
      .spyOn(printer, "print")
      .mockImplementationOnce(() => new Promise((resolve) => (up = resolve)))
      .mockImplementationOnce(() => Promise.reject(new Error("no dialog")));
    await open({ width: 375 });
    await expect.poll(() => ticked().front).toBe(true);

    await userEvent.click(printButton());
    await expect.poll(() => dialog.mock.calls.length).toBe(1);
    // The phone ignores a page's own size: the app asks for landscape paper, and nobody is told to choose it.
    expect(dialog.mock.calls[0]?.[0]).toMatchObject({ landscape: true });
    expect(document.querySelector("[data-landscape-hint]")).toBeNull();
    // Working until the dialog is up.
    await expect.element(printButton()).toBeDisabled();
    // Every kind of page the styles name (a new one too), by the margin its last rule gives it.
    const margins = new Map<string, string>();
    const read = (rules: CSSRuleList) => {
      for (const rule of rules) {
        if (rule instanceof CSSPageRule) {
          if (rule.style.marginTop) margins.set(rule.selectorText, rule.style.marginTop);
        } else if (rule instanceof CSSGroupingRule) read(rule.cssRules);
      }
    };
    for (const sheet of document.styleSheets) read(sheet.cssRules);
    expect([...margins.keys()]).toEqual(expect.arrayContaining(["weekly", "sheet"]));
    expect([...margins.values()].filter((margin) => parseFloat(margin) !== 0)).toEqual([]);

    up();
    await expect.element(printButton()).toBeEnabled();
    expect(alertText()).toBe("");
    await userEvent.click(printButton());
    await expect.poll(alertText).toContain("caretook.com");
    await expect.element(printButton()).toBeEnabled();
    expect(inBrowser).not.toHaveBeenCalled();
  });

  test.each([
    [
      "Safari on a Mac",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15",
      true,
    ],
    [
      "Chrome on a computer",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      false,
    ],
  ])("the line about choosing landscape, in %s", async (_browser, agent, shown) => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
    await open();
    await expect.poll(() => ticked().front).toBe(true);
    expect(document.querySelector("[data-landscape-hint]") !== null).toBe(shown);
  });

  test("in the Android app Print opens the phone's dialog with the page's own margins kept, and says so when it can't open", async () => {
    onPhone("android");
    const inBrowser = vi.spyOn(window, "print").mockImplementation(() => undefined);
    const dialog = vi
      .spyOn(printer, "print")
      .mockImplementationOnce(() => Promise.reject(new Error("no dialog")));
    document.getElementById("caretook-print-margins")?.remove();
    await open({ width: 375 });
    await expect.poll(() => ticked().front).toBe(true);
    await userEvent.click(printButton());
    await expect.poll(alertText).toContain("caretook.com");
    expect(dialog).toHaveBeenCalledOnce();
    expect(document.getElementById("caretook-print-margins")).toBeNull();
    expect(inBrowser).not.toHaveBeenCalled();
  });

  test("an owner sees the checklist, all ticked, under a Back link, and the front page: the profile, allergies and conditions, the header in her zone; unticking the front page empties ?pages= and disables Print; Print prints the ticked pages; opened first, Back goes to the timeline even after ticks replaced the entry", async () => {
    const device = await open({ route: [ROUTE, PROBE] });
    await expect.poll(() => ticked().front).toBe(true);
    expect(picks().every((p) => p.endsWith("+"))).toBe(true);
    // Back, the one link above the checklist (the Timeline's own, in it, is the choosing page's): opened first (no page before it), it goes to the timeline.
    // The help page's link, beside Print, is helpPageLink's.
    const links = [
      ...document.querySelectorAll<HTMLAnchorElement>(
        "main [data-booklet-controls] a:not([data-help-page], [data-booklet-choose-sheet])",
      ),
    ];
    expect(links.map((a) => [a.textContent?.trim(), a.getAttribute("href")])).toEqual([
      ["Timeline", `/app/groups/${TEST_GROUP.id}/timeline`],
    ]);
    await expect.element(page.getByRole("checkbox", { name: /Profile/ })).toBeChecked();
    await expect.poll(lines).toEqual({
      name: "June Moreno",
      preferredName: "Grandma June",
      birthday: expect.stringMatching(/^June 2, 1940 · Age 8\d$/) as string,
      codeStatus: "DNR",
      bloodType: expect.stringContaining("A+") as string,
      primaryLanguage: "English",
      pronouns: "she/her",
    });
    expect(texts("[data-print-allergy]")).toEqual([
      "Penicillin (hives, severe)",
      "Sulfa (moderate)",
      "Latex (mild)",
    ]);
    // Active conditions only: the resolved one stays off.
    expect(texts("[data-print-condition]").sort()).toEqual([
      "Atrial fibrillation",
      "Type 2 diabetes (since 2015)",
    ]);
    expect(front()?.querySelector("[data-front-note] p")?.textContent).toBe(RECIPIENT.notes);
    expect(field("title")).toBe(frontPage.title);
    expect(field("recipient")).toBe("Grandma June");
    expect(field("group")).toBe(TEST_GROUP.name);
    expect(field("printed")).toMatch(/\bJun 10, 2027$/);

    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await userEvent.click(printButton());
    // Once the sheets that carry a code have theirs.
    await expect.poll(() => print.mock.calls.length).toBe(1);

    const others = tickedOthers();
    await userEvent.click(page.getByRole("checkbox", { name: /Profile/ }));
    await expect.poll(() => ticked().front).toBe(false);
    expect(front()).toBeNull();
    // The other pages stay ticked; unticking them too empties ?pages= and disables Print.
    expect(tickedOthers()).toEqual(others);
    for (const id of others) await userEvent.click(getByCss(`main [data-booklet-pick="${id}"]`));
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, []));
    await expect.poll(() => picks().every((p) => p.endsWith("-"))).toBe(true);
    await expect.element(printButton()).toBeDisabled();

    await userEvent.click(page.getByRole("link", { name: "Timeline", exact: true }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/timeline`);
  });

  /** The opener's own history entry says so: a step back shows it, a new entry for the same page doesn't. */
  const OPENER = { opener: true };

  test("opened from the filtered medication list's Print, Back names the list, after a tick too, and is a step back to it", async () => {
    const opener = `${LIST}?status=current`;
    const device = await open({ route: [ROUTE, ...MEDICATION_ROUTES], url: opener, state: OPENER });
    await userEvent.click(getByCss("main [data-page-print]"));
    await userEvent.click(page.getByRole("menuitem", { name: medicationPrint.text.controls.pageSheets }));
    const back = page.getByRole("link", { name: medications.text.back.list, exact: true });
    await expect.element(back).toHaveAttribute("href", opener);
    await userEvent.click(page.getByRole("checkbox", { name: /Profile/ }));
    await expect.poll(() => ticked().front).toBe(true);
    // The replaced entry still carries it, for a reload.
    expect(device.locationState()).toEqual(bookletPageState(opener));
    await userEvent.click(back);
    await expect.poll(device.location).toBe(opener);
    expect(device.locationState()).toEqual(OPENER);
  });

  test("opened from a print page's booklet link, Back names that page and is a step back to it", async () => {
    const opener = `/app/groups/${TEST_GROUP.id}/medications/print`;
    const Opener = () => <BookletLink groupId={TEST_GROUP.id} />;
    const device = await open({
      route: [ROUTE, { path: "/app/groups/:groupId/medications/print", module: { default: Opener } }],
      url: opener,
      state: OPENER,
    });
    await userEvent.click(page.getByRole("link", { name: medicationPrint.text.controls.booklet }));
    await userEvent.click(page.getByRole("link", { name: medicationPrint.text.list.title, exact: true }));
    await expect.poll(device.location).toBe(opener);
    expect(device.locationState()).toEqual(OPENER);
  });

  test("opened by no link of the app's, on an entry with a key (as a page load leaves it): Back is the timeline, before a tick, after it and once reloaded", async () => {
    // Behind it, a page Back must not step to: on a real load that would be outside the app.
    const openWith = async (to = URL, state?: unknown) => {
      const Before = () => (
        <Link to={to} state={state}>
          Open
        </Link>
      );
      const device = await open({
        route: [ROUTE, PROBE, { path: "/app/before", module: { default: Before } }],
        url: "/app/before",
      });
      await userEvent.click(page.getByRole("link", { name: "Open", exact: true }));
      return device;
    };
    const timeline = page.getByRole("link", { name: frame.text.sections.timeline, exact: true });
    const device = await openWith();
    await expect.element(timeline).toBeVisible();
    await userEvent.click(await found(() => pick("front")));
    await expect.poll(() => ticked().front).toBe(false);
    const others = tickedOthers();
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, others));
    const url = device.location();
    const state = device.locationState();
    await userEvent.click(timeline);
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/timeline`);
    // A reload's entry carries the URL and the state the tick left.
    await device.screen.unmount();
    const reloaded = await openWith(url, state);
    await expect.poll(tickedOthers).toEqual(others);
    expect(ticked().front).toBe(false);
    await userEvent.click(timeline);
    await expect.poll(reloaded.location).toBe(`/app/groups/${TEST_GROUP.id}/timeline`);
  });

  test("two unticks before the URL catches up both count; Unselect all unticks every page, then reads Select all and ticks them all, and one tick turns it back", async () => {
    const device = await open();
    await expect.poll(() => ticked().front).toBe(true);
    const others = tickedOthers();
    // Both clicks land in one task, before the first untick's navigation commits.
    document.querySelector<HTMLInputElement>('main [data-booklet-pick="front"]')?.click();
    document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${others[0]}"]`)?.click();
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, others.slice(1)));
    await expect.poll(() => ticked().front).toBe(false);
    expect(tickedOthers()).toEqual(others.slice(1));

    // Unselect all unticks every page, then reads Select all.
    await expect.element(unselectAll()).toBeVisible();
    const ids = Object.keys(ticked());
    await userEvent.click(unselectAll());
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, []));
    await expect.poll(() => picks().every((p) => p.endsWith("-"))).toBe(true);
    await expect.element(printButton()).toBeDisabled();

    await userEvent.click(selectAll());
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, ids));
    await expect.poll(() => picks().every((p) => p.endsWith("+"))).toBe(true);

    await userEvent.click(unselectAll());
    await expect.element(selectAll()).toBeVisible();
    await userEvent.click(page.getByRole("checkbox", { name: /Profile/ }));
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, ["front"]));
    // Some ticked, not all: it would untick them (the press: the test after next).
    await expect.element(unselectAll()).toBeVisible();
    await expect.element(selectAll()).not.toBeInTheDocument();
  });

  test("a tick before the button's navigation commits builds on it; a press right after a tick, before its navigation commits, unticks that page too", async () => {
    const device = await open({ url: appUrls.booklet(TEST_GROUP.id, ["todos"]) });
    await expect.poll(() => ticked().todos).toBe(true);
    const ids = Object.keys(ticked());
    // Both clicks land in one task: none, then the front page, so todos stays unticked.
    pickAll()?.click();
    pick("front")?.click();
    await expect.poll(ticked).toEqual(Object.fromEntries(ids.map((id) => [id, id === "front"])));
    expect(device.location()).toBe(appUrls.booklet(TEST_GROUP.id, ["front"]));

    // A press right after a tick, before its navigation commits, unticks that page too.
    await expect.element(unselectAll()).toBeVisible();
    pick("todos")?.click();
    pickAll()?.click();
    await expect.poll(device.location).toBe(appUrls.booklet(TEST_GROUP.id, []));
    await expect.poll(() => picks().every((p) => p.endsWith("-"))).toBe(true);
  });

  test("?pages=front opened directly ticks only it", async () => {
    await open({ url: appUrls.booklet(TEST_GROUP.id, ["front"]) });
    await expect.poll(() => ticked().front).toBe(true);
    expect(tickedOthers()).toEqual([]);
    await expect.element(getByCss("main [data-booklet-page=front]")).toBeInTheDocument();
  });

  test("a kept link that names a page the booklet no longer has opens with its other pages ticked", async () => {
    await open({ url: `${URL}?pages=front,medication-changes` });
    await expect.poll(() => ticked().front).toBe(true);
    expect(tickedOthers()).toEqual([]);
    await expect.element(printButton()).toBeEnabled();
  });

  test("an empty ?pages= opens with nothing ticked", async () => {
    await open({ url: appUrls.booklet(TEST_GROUP.id, []) });
    await expect.poll(() => ticked().front).toBe(false);
    expect(picks().every((p) => p.endsWith("-"))).toBe(true);
    await expect.element(printButton()).toBeDisabled();
  });

  test("printed: no frame, checklist or controls, and every page but the first starts a new sheet", async () => {
    await open({ frame: true });
    await expect.poll(() => lines().name).toBe("June Moreno");
    const shown = (el: Element | null) => !!el && el.getClientRects().length > 0;
    expect(shown(document.querySelector("[data-booklet-checklist]"))).toBe(true);
    await commands.media("print");
    const layout = () => {
      const pages = [...document.querySelectorAll("main [data-booklet-page]")];
      return {
        header: shown(document.querySelector("header.navbar")),
        tabBar: shown(document.querySelector('nav[data-tab-bar][aria-label="Group sections"]')),
        checklist: shown(document.querySelector("[data-booklet-checklist]")),
        pickAll: shown(pickAll()),
        controls: [...document.querySelectorAll("button, a, input")].filter(shown).length,
        pages: pages.filter(shown).length,
        papers: [...new Set(pages.map((p) => getComputedStyle(p).getPropertyValue("page")))],
        breaks: pages.map((p, i) => (getComputedStyle(p).breakBefore === "page") === i > 0),
        background: getComputedStyle(document.body).backgroundColor,
      };
    };
    const count = picks().length;
    await expect.poll(layout).toEqual({
      header: false,
      tabBar: false,
      checklist: false,
      pickAll: false,
      controls: 0,
      // Every ticked page prints; the first starts the paper, each later one a new sheet.
      pages: count,
      // All on the one landscape paper.
      papers: ["weekly"],
      breaks: Array.from({ length: count }, () => true),
      background: "rgb(255, 255, 255)",
    });
  });

  // Every role that opens the booklet (the easy roles never reach it) gets these pages, ticked.
  // The owner's is the first test's (every page ticked); the pages ask nothing of the role, so a viewer stands for the rest.
  const sharedPages = () =>
    [asNeededLogPage, routinePage, timelinePage, visitNotesPage].every((p) => ticked()[p.id] === true);
  // Print opens the dialog at once, so a page's size is settled before the button is pressed, and follows its list.
  test("a page's type size is set while it is on the screen and grows smaller as its list grows", async () => {
    const device = await open({ url: `${URL}?pages=front` });
    await expect.poll(front).not.toBeNull();
    const step = () => Number(front()?.querySelector<HTMLElement>("[data-type-step]")?.dataset.typeStep);
    const before = step();
    expect(before).toBeGreaterThan(1);
    await device.sync(Array.from({ length: 40 }, (_, n) => allergy({ substance: `Example ${n}` })));
    await device.settle();
    await expect.poll(step).toBeLessThan(before);
  });

  test("a viewer gets the front page, the log pages, the daily routine and the visit notes in the checklist", async () => {
    await open({ role: "viewer" });
    await expect.poll(sharedPages).toBe(true);
    await expect.poll(() => ticked().front).toBe(true);
    await expect.poll(() => lines().codeStatus).toBe("DNR");
    expect(texts("[data-print-allergy]")).toHaveLength(3);
  });

  test("offline, it opens from the device's copy alone, with no call to the server", async () => {
    const asked: string[] = [];
    // Every request the device makes is looked up here; none is answered, as offline.
    const api = new Proxy(
      {},
      {
        get: (_target, path) => {
          if (typeof path === "string") asked.push(path);
          return undefined;
        },
      },
    );
    await open({ api, noSetupRecord: true });
    await expect.poll(() => lines().name).toBe("June Moreno");
    expect(texts("[data-print-allergy]")).toHaveLength(3);
    await expect.element(printButton()).toBeEnabled();
    // The /app frame's own account refresh (`me.get`) is the only request; the booklet makes none.
    expect(asked.filter((path) => path !== "me.get")).toEqual([]);
  });

  test("in Spanish the setup screen, a checklist entry and the cover (its printed date too) read in Spanish", async () => {
    await applyLanguage("es");
    await open();
    await expect.element(page.getByRole("heading", { level: 1, name: "Libreta de cuidado" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Quitar la selección" })).toBeVisible();
    await expect.element(page.getByRole("checkbox", { name: /Portada/ })).toBeChecked();
    const cover = () => document.querySelector("main [data-booklet-page=cover]");
    await expect
      .poll(() => cover()?.querySelector("[data-booklet-field=title]")?.textContent)
      .toBe("Portada");
    expect(cover()?.querySelector("[data-booklet-field=printed]")?.textContent).toMatch(/^Impreso el /);
    expect(cover()?.querySelector("[data-cover-page=front] [data-cover-field=marks]")?.textContent).toBe(
      "Solo lectura",
    );
    expect(cover()?.querySelector("[data-cover-photos] h3")?.textContent).toBe("Cómo devolver las hojas");
  });
});
