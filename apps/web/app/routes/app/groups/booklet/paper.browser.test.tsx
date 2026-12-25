import { fx, medicationPass, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { describe, expect, test } from "vitest";
import { commands } from "vitest/browser";
import * as booklet from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { page as logPage } from "./pages/asNeededLog";
import { page as timelinePage } from "./pages/timeline";
import { page as weeklyPage } from "./pages/weekly";

// The wide sheets on real paper: printed to a PDF by Chromium, then each
// table's first and last column measured against the page. A landscape page
// loses its right columns on upright paper (B-3854), so every page must come
// out upright with both columns inside the margin. Safari ignores named pages
// (`page: auto` here): the tables must fit the upright paper's width as well.

const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
const WIDE = [weeklyPage.id, timelinePage.id, logPage.id];
const MORNING = medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 });

/** Paper in points, and the half inch a printer can hold (a hair less, for rounding). */
const PAPER = { Letter: { width: 612, height: 792 }, A4: { width: 595, height: 842 } } as const;
const MARGIN = 35.5;

/** The page as HTML of its own, a link laid over each wide sheet's first and last column heads to find them in the PDF. */
const markedHtml = (extraCss: string) => {
  const main = document.querySelector("main")?.cloneNode(true) as HTMLElement;
  for (const id of WIDE) {
    const heads = [
      ...main.querySelectorAll<HTMLElement>(`[data-booklet-page="${id}"] thead tr:first-child th`),
    ];
    for (const [name, head] of [["first", heads[0]] as const, ["last", heads.at(-1)] as const]) {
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
  return `<!doctype html><html lang="en"><head><style>${css}\n${extraCss}</style></head><body>${main.outerHTML}</body></html>`;
};

describe("the wide sheets on paper", () => {
  test.each([
    ["Letter", "turned", ""],
    ["A4", "turned", ""],
    ["Letter", "as Safari prints them", "[data-booklet-page] { page: auto !important; }"],
    ["A4", "as Safari prints them", "[data-booklet-page] { page: auto !important; }"],
  ] as const)("on %s, %s: upright pages, every column inside the margin", async (format, _how, css) => {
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

    const pages = await commands.printedPages(markedHtml(css), format);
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
      new Set(WIDE.flatMap((id) => [`${id}-first`, `${id}-last`])),
    );
  });
});
