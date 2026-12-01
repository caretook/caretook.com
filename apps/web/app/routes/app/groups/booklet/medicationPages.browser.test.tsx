import type { GroupRole } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { commands } from "vitest/browser";
import { DOSE_MARKS } from "~/components/print/weekly";
import * as booklet from "./route";
import { renderWithDevice } from "../../../../../test/device";
import { allergy, TEST_GROUP } from "../../../../../test/fixtures";
import { LISINOPRIL, METFORMIN, world } from "../medications/medicationWorld";

// The medication list and the weekly chart as booklet pages: after the front
// page in the booklet's order, for every role, each the same sheet as on its
// own route (that sheet's rules are print.browser.test.tsx's), the chart on
// a landscape page.

const URL = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

// The test clock's day is Wednesday, Jun 9, 2027, in the recipient's zone too.
const THIS_MONDAY = "2027-06-07";

const PENICILLIN = allergy({ substance: "Penicillin", reaction: "hives", severity: "severe" });

const open = (role: GroupRole = "caretaker") =>
  renderWithDevice({ route: ROUTE, url: URL, role, fixtures: [world(), PENICILLIN] });

const pageOf = (id: string) => document.querySelector<HTMLElement>(`main [data-booklet-page="${id}"]`);
const picks = () =>
  [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")].map(
    (box) => `${box.dataset.bookletPick}${box.checked ? "+" : "-"}`,
  );
/** These pages' entries, in the checklist's order: the booklet's other pages come and go by role. */
const OURS = ["front", "medications", "weekly"];
const ourPicks = () => picks().filter((p) => OURS.includes(p.slice(0, -1)));
const shownPages = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map((p) => p.dataset.bookletPage);
const within = (id: string, sel: string) =>
  [...(pageOf(id)?.querySelectorAll<HTMLElement>(sel) ?? [])].map((el) => el.textContent?.trim() ?? "");

/** The medication list page: a current medication's row and the allergies at the top. */
const listPage = () => ({
  lisinopril: !!pageOf("medications")?.querySelector(`tr[data-print-medication="${LISINOPRIL.id}"]`),
  allergies: within("medications", "[data-print-allergy]"),
  allergiesFirst: (() => {
    const list = pageOf("medications");
    const allergies = list?.querySelector("[data-print-allergies]");
    const table = list?.querySelector("table");
    return (
      !!allergies &&
      !!table &&
      !!(allergies.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING)
    );
  })(),
});

/** The weekly page: its first day, and the marks in Metformin's morning boxes. */
const weeklyPage = () => {
  const weekly = pageOf("weekly");
  const row = weekly?.querySelector(`tr[data-week-row="${METFORMIN.id}"]`);
  return {
    firstDay: weekly?.querySelector<HTMLElement>("th[data-week-day]")?.dataset.weekDay,
    marks: [...(row?.querySelectorAll<HTMLElement>("td[data-week-cell]") ?? [])].map((cell) =>
      [...cell.querySelectorAll("[data-week-mark]")].map((m) => m.textContent?.trim()).join(""),
    ),
  };
};

afterEach(async () => {
  await commands.media(null);
});

describe("the medication pages in the booklet", () => {
  test("a member's booklet has the front page, the medication list and the weekly chart in order, all ticked; the list as on its own page; the chart from this Monday with G, S and R boxes", async () => {
    await open();
    await expect.poll(ourPicks).toEqual(["front+", "medications+", "weekly+"]);
    expect(shownPages().filter((id) => id && OURS.includes(id))).toEqual(OURS);
    await expect.poll(listPage).toEqual({
      lisinopril: true,
      allergies: ["Penicillin (hives, severe)"],
      allergiesFirst: true,
    });
    await expect.poll(weeklyPage).toEqual({
      firstDay: THIS_MONDAY,
      marks: Array.from({ length: 7 }, () => DOSE_MARKS.map((m) => m.mark).join("")),
    });
    // The chart is printed alone: the week picker stays on its own page.
    expect(pageOf("weekly")?.querySelector("[data-week-next], input[data-week-start]")).toBeNull();
    // Allergies stay the list's alone.
    expect(pageOf("weekly")?.querySelector("[data-print-allergies]")).toBeNull();
  });

  test("a viewer gets both pages", async () => {
    await open("viewer");
    await expect.poll(ourPicks).toEqual(["front+", "medications+", "weekly+"]);
    await expect.poll(() => listPage().lisinopril).toBe(true);
    await expect.poll(() => weeklyPage().firstDay).toBe(THIS_MONDAY);
  });

  test("printed, the weekly chart is on the landscape weekly page and the list on the usual one, each on its own sheet", async () => {
    await open();
    await expect.poll(() => weeklyPage().firstDay).toBe(THIS_MONDAY);
    await commands.media("print");
    const printed = () =>
      Object.fromEntries(
        ["front", "medications", "weekly"].map((id) => {
          const el = pageOf(id);
          const style = el ? getComputedStyle(el) : null;
          return [id, { page: style?.getPropertyValue("page"), breaks: style?.breakBefore === "page" }];
        }),
      );
    // The cover prints first, so each of these starts a new sheet.
    await expect.poll(printed).toEqual({
      front: { page: "auto", breaks: true },
      medications: { page: "auto", breaks: true },
      weekly: { page: "weekly", breaks: true },
    });
  });
});
