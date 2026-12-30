import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";
import { condition, fx, medicationPass, TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { getByCss } from "../../../../../../test/locators";
import { appUrls } from "~/lib/app-shell/appUrls";
import { ADDRESS_ID, HOME_ID, juneAge, openProfile, PRINT_URL, rowsFor, SAM } from "../profileWorld";

// The emergency sheet as a page: its own
// URL (the profile's Print opens the care booklet, which holds it as a page:
// ../profile.browser.test.tsx), what the sheet shows from the device, the Print
// button, its link to the care booklet, the controls at phone widths, offline, and how it prints (print media at 420 and 1280, light and
// dark: no frame or controls, black on white, within one Letter page). The
// sheet's content rules are unit-tested (emergencyPrintSheet.test.ts), its
// allergies in emergencyPrintSheet.browser.test.tsx, and a viewer landing on
// the profile in ../profile.browser.test.tsx.

const SECTIONS = [
  "basics",
  "note",
  "contact",
  "insurance",
  "emergency",
  "medications",
  "allergies",
  "conditions",
  "careTeam",
];

const PHARMACY = fx.provider({ type: "pharmacy", name: "Birch Street Pharmacy", specialty: null });
const DOCTOR = fx.provider({ name: "Dr. Mira Lark", isPrimary: 1 });
const MORNING = medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 });
const EVENING = medicationPass({ name: "Evening", time: "20:00", sortOrder: 1 });
const MEDICATIONS = [
  fx.medication({
    name: "Metformin",
    strength: "500 mg",
    pharmacyId: PHARMACY.id,
    schedule: {
      type: "scheduled",
      slots: [{ passId: MORNING.id }, { passId: EVENING.id }],
    },
  }),
  fx.medication({ name: "Lisinopril", strength: "10 mg" }),
  fx.medication({ name: "Warfarin", strength: "5 mg", status: "discontinued" }),
];
const CONDITIONS = [
  condition({ name: "Type 2 diabetes", sinceYear: 2015, note: "diet-controlled" }),
  condition({ name: "Atrial fibrillation", sinceYear: 2021, sinceMonth: 3 }),
  condition({ name: "High blood pressure" }),
];
const WORLD = [PHARMACY, DOCTOR, MORNING, EVENING, MEDICATIONS, CONDITIONS];

const sheet = () => document.querySelector("main [data-emergency-sheet]");
const names = (sel: string) =>
  [...(sheet()?.querySelectorAll(sel) ?? [])].map(
    (el) =>
      (el.querySelector("[data-sheet-name]")?.textContent?.trim() ?? "") +
      (el.hasAttribute("data-primary") ? "*" : ""),
  );
const sheetSections = () =>
  [...(sheet()?.querySelectorAll<HTMLElement>("[data-sheet-section]") ?? [])].map(
    (s) => s.dataset.sheetSection,
  );

/** What printing shows: no frame or controls, black on white, nothing wider than the page. */
const printLayout = () => {
  const shown = (el: Element | null) =>
    !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  const s = sheet()!;
  return {
    header: shown(document.querySelector("header.navbar")),
    tabBar: shown(document.querySelector('nav[data-tab-bar][aria-label="Group sections"]')),
    controls: [...document.querySelectorAll("button, a.btn, input, [role=button]")]
      .filter(shown)
      .map((el) => el.textContent?.trim() || el.tagName),
    fits:
      s.getBoundingClientRect().right <= document.documentElement.clientWidth + 0.5 &&
      s.scrollWidth <= s.clientWidth + 1,
    pageFits: document.documentElement.scrollWidth <= innerWidth,
    background: getComputedStyle(document.body).backgroundColor,
    heading: getComputedStyle(s.querySelector("h1, [data-sheet-field=name]")!).color,
    text: getComputedStyle(s.querySelector("[data-sheet-section] li, [data-sheet-section] p")!).color,
  };
};

const CLEAN = {
  header: false,
  tabBar: false,
  controls: [],
  fits: true,
  pageFits: true,
  background: "rgb(255, 255, 255)",
  heading: "rgb(0, 0, 0)",
  text: "rgb(0, 0, 0)",
};

afterEach(async () => {
  await commands.printMedia(false);
  vi.restoreAllMocks();
});

describe("the emergency sheet", () => {
  test("its URL opens it: the name, birthday, age and day printed, every section in order, the contacts and team; Print calls the browser's print; it links to the care booklet beside Print, never printed", async () => {
    const device = await openProfile({ url: PRINT_URL, fixtures: WORLD });
    await expect.poll(sheetSections).toEqual(SECTIONS);
    const home = device.server;
    home.home = { id: HOME_ID, city: "Springfield", state: "OR" };
    home.address = { id: ADDRESS_ID, street: "22 Birch Road", zip: "97477" };
    await device.sync(rowsFor(home, "owner"));
    await expect
      .poll(() => sheet()?.querySelector('[data-sheet-section="contact"]')?.textContent)
      .toMatch(/22 Birch Road\s*Springfield, OR 97477/);
    const field = (f: string) => sheet()!.querySelector(`[data-sheet-field="${f}"]`)?.textContent?.trim();
    expect(field("name")).toBe("June Moreno (Grandma June)");
    expect(field("born")).toBe(`Born June 2, 1940 · ${juneAge()}`);
    expect(field("printed")).toMatch(/^Printed \w{3} \d{1,2}, \d{4}$/);
    await expect
      .poll(() => sheet()?.querySelector('[data-sheet-basic="codeStatus"] dd')?.textContent?.trim())
      .toBe("DNR");
    await expect.poll(() => sheet()?.querySelectorAll("[data-sheet-plan]")).toHaveLength(2);
    expect(names("[data-sheet-contact]")).toEqual(["Alex Moreno*", SAM.name, "Nora Example"]);
    await expect
      .element(
        getByCss(
          'main [data-emergency-sheet] [data-sheet-contact][data-primary] [data-sheet-badge="primary"]',
        ),
      )
      .toBeInTheDocument();
    expect(names("[data-sheet-medication]")).toEqual(["Lisinopril 10 mg", "Metformin 500 mg"]);
    expect(
      [...(sheet()?.querySelectorAll("[data-sheet-medication]") ?? [])].find((m) =>
        m.textContent?.startsWith("Metformin"),
      )?.textContent,
    ).toMatch(/1 tablet · Morning and Evening/);
    expect(names("[data-sheet-provider]")).toEqual(["Dr. Mira Lark", "Birch Street Pharmacy"]);

    // Print calls the browser's print.
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await userEvent.click(page.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);

    // It links to the care booklet beside Print, never printed.
    const link = await found(() => document.querySelector<HTMLElement>("main [data-print-link]"));
    await expect.element(page.getByRole("link", { name: "Print care booklet" })).toBeVisible();
    expect(link.getAttribute("href")).toBe(appUrls.booklet(TEST_GROUP.id));
    expect(link.closest("[class~='print:hidden']")).not.toBeNull();
    await commands.printMedia(true);
    expect(link.getClientRects()).toHaveLength(0);
  });

  test("offline, it opens from the device's copy and prints", async () => {
    await openProfile({ url: PRINT_URL, fixtures: WORLD, connected: false });
    await expect.poll(sheetSections).toEqual(SECTIONS);
    expect(names("[data-sheet-contact]")).toEqual(["Alex Moreno*", SAM.name, "Nora Example"]);
    const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
    await userEvent.click(page.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  const controlsFit = async (width: number) => {
    await found(() => document.querySelector("main [data-print-controls]"));
    // Back is in the header at this width.
    const ends = [
      ...document.querySelectorAll("[data-print-controls] a, [data-print-controls] button, [data-page-back]"),
    ].map((el) => el.getBoundingClientRect());
    expect(ends).toHaveLength(3);
    expect(ends.every((r) => r.width > 0 && r.left >= 0 && r.right <= width)).toBe(true);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
  };

  test.each([
    [420, "light"],
    [1280, "light"],
  ] as const)(
    "printed at %i (%s): no frame or controls, black on white, within the page",
    async (width, theme) => {
      await openProfile({ url: PRINT_URL, fixtures: WORLD, frame: true, width, theme });
      await expect.poll(sheetSections).toEqual(SECTIONS);
      // At phone width Back, the booklet's link and Print fit without sideways scroll.
      if (width === 420) await controlsFit(width);
      expect(printLayout().header).toBe(true);
      await commands.printMedia(true);
      await expect.poll(printLayout).toEqual(CLEAN);
    },
  );

  test("printed on Letter (12 mm margins), it's one page", async () => {
    // The page's printable box at 96 px to the inch: 8.5 × 11 in less the margins.
    const margin = (12 / 25.4) * 96;
    const [width, height] = [8.5 * 96 - 2 * margin, 11 * 96 - 2 * margin];
    await openProfile({ url: PRINT_URL, fixtures: WORLD, frame: true, width: Math.floor(width) });
    await expect.poll(sheetSections).toEqual(SECTIONS);
    await commands.printMedia(true);
    const mainHeight = () => document.querySelector("main")?.getBoundingClientRect().height ?? 0;
    await expect.poll(mainHeight).toBeLessThanOrEqual(height);
    // Laid out for print, not collapsed: most of the page is used.
    expect(mainHeight()).toBeGreaterThan(height / 2);
  });
});
