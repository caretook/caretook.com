import { fx, medicationPass, TEST_GROUP, TEST_USER, todo } from "../../../../../test/fixtures";
import { afterEach, describe, expect, test } from "vitest";
import { commands, page as screen } from "vitest/browser";
import * as booklet from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { page as logPage } from "./pages/asNeededLog";
import { page as timelinePage } from "./pages/timeline";
import { page as todosPage } from "./pages/todos";
import { page as weeklyPage } from "./pages/weekly";

// The wide sheets on real paper: printed to a PDF by Chromium, then each
// table's first and last column measured against the page. A landscape page
// loses its right columns on upright paper (B-3854), so every page must come
// out upright with both columns inside the margin. Safari's print ignores a
// named page's size (WebKit 20621, Safari 18.6, and 627, 27.2, both printed
// to a PDF): the tables must fit the upright paper's width as well.

const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
const WIDE = [weeklyPage.id, timelinePage.id, logPage.id];
const MORNING = medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 });

/** As Safari prints: the named pages like any other. */
const SAFARI = "[data-booklet-page] { page: auto !important; }";

/** Paper in points, and the half inch a printer can hold (a hair less, for rounding). */
const PAPER = { Letter: { width: 612, height: 792 }, A4: { width: 595, height: 842 } } as const;
const MARGIN = 35.5;

/** The upright paper's width inside its margins, in CSS pixels. */
const ROOM = { Letter: 720, A4: 697 } as const;

const openWide = async () => {
  await renderWithDevice({
    route: ROUTE,
    url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${WIDE.join(",")}`,
    role: "owner",
    bareDevice: true,
    fixtures: [
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role: "owner" }),
      MORNING,
      fx.medication({
        name: "Lisinopril",
        schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
      }),
    ],
  });
  await expect.poll(() => document.querySelectorAll("main [data-booklet-page] table").length).toBe(3);
};

afterEach(() => commands.media(null));

/** The page as HTML of its own, a link laid over each wide sheet's first and last column heads and its last cell to find them in the PDF. */
const markedHtml = (extraCss: string, ids: readonly string[] = WIDE) => {
  const main = document.querySelector("main")?.cloneNode(true) as HTMLElement;
  for (const id of ids) {
    const heads = [
      ...main.querySelectorAll<HTMLElement>(`[data-booklet-page="${id}"] thead tr:first-child th`),
    ];
    const blank = main.querySelector<HTMLElement>(
      `[data-booklet-page="${id}"] [data-booklet-write-in] td:last-child`,
    );
    const end = [...main.querySelectorAll<HTMLElement>(`[data-booklet-page="${id}"] table tbody td`)].at(-1);
    for (const [name, head] of [
      ["first", heads[0]] as const,
      ["last", heads.at(-1)] as const,
      ["end", end] as const,
      ...(id === todosPage.id ? [["blank", blank] as const] : []),
    ]) {
      if (!head) throw new Error(`${id} has no table`);
      const link = document.createElement("a");
      link.href = `https://print.test/${id}-${name}`;
      link.textContent = "x";
      link.style.cssText = "position:absolute;inset:0";
      head.style.position = "relative";
      head.append(link);
    }
  }
  const css = [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n");
  const root = document.documentElement.style.cssText.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return `<!doctype html><html lang="en" style="${root}"><head><style>${css}\n${extraCss}</style></head><body>${main.outerHTML}</body></html>`;
};

describe("the wide sheets on paper", () => {
  test.each(["Letter", "A4"] as const)(
    "on %s: upright pages, every column inside the margin",
    async (format) => {
      await openWide();
      const pages = await commands.printedPages(markedHtml(""), format);
      const paper = PAPER[format];
      for (const page of pages) {
        expect(Math.abs(page.width - paper.width)).toBeLessThan(1.5);
        expect(Math.abs(page.height - paper.height)).toBeLessThan(1.5);
        for (const [name, mark] of Object.entries(page.marks)) {
          expect(mark.left, `${name}: left`).toBeGreaterThan(MARGIN);
          expect(mark.bottom, `${name}: bottom`).toBeGreaterThan(MARGIN);
          expect(page.width - mark.right, `${name}: right`).toBeGreaterThan(MARGIN);
          expect(page.height - mark.top, `${name}: top`).toBeGreaterThan(MARGIN);
        }
      }
      expect(new Set(pages.flatMap((page) => Object.keys(page.marks)))).toEqual(
        new Set(WIDE.flatMap((id) => [`${id}-first`, `${id}-last`, `${id}-end`])),
      );
    },
  );

  // Measured on the page, not in a PDF: Chromium shrinks what overflows the paper, so a PDF never shows it cut.
  test.each(["Letter", "A4"] as const)(
    "each table fits upright %s unshrunk, as Safari prints it",
    async (format) => {
      await openWide();
      await commands.media("print");
      await screen.viewport(ROOM[format], 900);
      const right = document.querySelector("main")!.getBoundingClientRect().left + ROOM[format];
      for (const id of WIDE) {
        const table = document.querySelector(`[data-booklet-page="${id}"] table`)!;
        expect(table.getBoundingClientRect().right, id).toBeLessThanOrEqual(right + 0.5);
        // Nor does a cell's own content run past it.
        for (const cell of table.querySelectorAll("th, td"))
          expect(cell.scrollWidth, `${id}: ${cell.textContent}`).toBeLessThanOrEqual(cell.clientWidth + 1);
      }
    },
  );

  // Safari repeats no column heads on a second page and cuts a row in two there (B-3855), so the log's heads and
  // its last row must share a page: the key's when it leaves room, else the next.
  test.each([
    ["turned", 3, "", "1 tablet", 1],
    ["turned", 9, "", "1 tablet", 2],
    ["as Safari prints it", 9, SAFARI, "1 tablet", 1],
    // Each key line wraps to two.
    ["as Safari prints it", 13, SAFARI, "1 to 2 tablets by mouth with a full glass of water and food", 2],
  ] as const)(
    "the as-needed log, %s with %i medications, keeps its rows under their heads",
    async (_how, count, css, dose, sheets) => {
      await renderWithDevice({
        route: ROUTE,
        url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${logPage.id}`,
        role: "owner",
        bareDevice: true,
        fixtures: [
          fx.group(),
          fx.recipient(),
          fx.member({ userId: TEST_USER.id, role: "owner" }),
          ...Array.from({ length: count }, (_, n) =>
            fx.medication({
              name: `Examplol ${n}`,
              dose,
              schedule: { type: "asNeeded", maxPerDay: 4, minMinutes: 360 },
            }),
          ),
        ],
      });
      await expect.poll(() => document.querySelectorAll("[data-as-needed-med]").length).toBe(count);

      for (const format of ["Letter", "A4"] as const) {
        const pages = await commands.printedPages(markedHtml(css, [logPage.id]), format);
        const pageOf = (name: string) => pages.findIndex((page) => `${logPage.id}-${name}` in page.marks);
        expect(pageOf("first"), format).toBeGreaterThanOrEqual(0);
        expect(pageOf("end"), format).toBe(pageOf("first"));
        expect(pages, format).toHaveLength(sheets);
      }
    },
  );
});

// Blank rows going over one by one spent a sheet on a single empty row (B-5156).
test("the to-do sheet's blank rows stay together, whichever row the paper ends at", async () => {
  await renderWithDevice({
    route: ROUTE,
    url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${todosPage.id}`,
    role: "owner",
    bareDevice: true,
    fixtures: [
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role: "owner" }),
      ...Array.from({ length: 20 }, (_, n) => todo({ title: `Example task ${n}` })),
    ],
  });
  await expect.poll(() => document.querySelectorAll("[data-booklet-todo]").length).toBe(20);
  const sheets = new Set<number>();
  for (const count of [6, 9, 10, 11, 12, 13, 14, 15, 16, 20]) {
    // The rows past the count, left out on paper alone.
    const fewer = `[data-booklet-todo]:nth-child(n + ${count + 1}) { display: none; }`;
    const pages = await commands.printedPages(markedHtml(fewer, [todosPage.id]), "Letter");
    const pageOf = (name: string) => pages.findIndex((page) => `${todosPage.id}-${name}` in page.marks);
    expect(pageOf("end"), `${count} todos`).toBeGreaterThanOrEqual(0);
    expect(pageOf("blank"), `${count} todos`).toBe(pageOf("end"));
    sheets.add(pages.length);
  }
  // It met the paper's end on the way.
  expect(sheets).toEqual(new Set([1, 2]));
});

describe("the foot", () => {
  test.each([
    ["a short name", "Pat Example", "Pat Example"],
    [
      "a name too long for the line, cut",
      `Pat "Q" ${"Longname-Example ".repeat(12)}`,
      /Pat "Q" Longname-Example .*…/,
    ],
  ])("on every sheet, one that runs over and a turned one too: %s", async (_what, displayName, start) => {
    await renderWithDevice({
      route: ROUTE,
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${weeklyPage.id},${todosPage.id}`,
      role: "owner",
      bareDevice: true,
      fixtures: [
        fx.group(),
        fx.recipient({ preferredName: displayName }),
        fx.member({ userId: TEST_USER.id, role: "owner" }),
        ...Array.from({ length: 40 }, (_, n) => todo({ title: `Example task ${n}` })),
      ],
    });
    await expect.poll(() => document.querySelectorAll("[data-booklet-todo]").length).toBe(40);
    for (const format of ["Letter", "A4"] as const) {
      const pages = await commands.printedPages(markedHtml("", []), format);
      expect(pages.length).toBeGreaterThan(2);
      for (const [i, { text }] of pages.entries()) {
        expect(text).toMatch(start);
        expect(text).toContain(`Printed Jun 9, 2027 · ${i + 1} / ${pages.length}`);
      }
    }
  });
});
