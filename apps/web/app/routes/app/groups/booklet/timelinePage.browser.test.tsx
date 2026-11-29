import type { GroupRole } from "../../../../../test/fixtures";

import { commands } from "vitest/browser";
import { afterEach, describe, expect, test } from "vitest";
import { cacheSettings } from "~/lib/app-shell/me";
import * as booklet from "./route";
import { HANDOFF_FIELDS, TIMELINE_COLUMNS, TIMELINE_ROWS, page as timelinePage } from "./pages/timeline";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, symptomType, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// The booklet's Timeline sheet: a landscape write-in table under its header,
// marks line and key (the group's active symptom names, the pain scale, the
// account's temperature unit), a row per time with eight columns, then the
// Shift handoff box. Every role that opens the booklet gets it.

const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
// Every role that opens the booklet (the easy roles never reach it).
const ROLES: GroupRole[] = ["owner", "admin", "caretaker", "viewer"];

const open = (role: GroupRole = "owner", url = `${BASE}?pages=${timelinePage.id}`) =>
  renderWithDevice({
    route: ROUTE,
    url,
    role,
    bareDevice: true,
    fixtures: [
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role }),
      symptomType("Nausea"),
      symptomType("dizziness"),
      symptomType("Sore knee", { archivedAt: at(new Date(Date.now() - 3_600_000)) }),
      symptomType("Head ache", { replacedById: symptomType("Headache").id }),
      symptomType("Headache"),
    ],
  });

const sheet = () => document.querySelector(`main [data-booklet-page="${timelinePage.id}"]`);
const symptoms = () =>
  [...(sheet()?.querySelectorAll("[data-timeline-symptom]") ?? [])].map((s) =>
    s.textContent?.replace(/^, /, ""),
  );
const rows = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-timeline-row]") ?? [])];
const pick = () => document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${timelinePage.id}"]`);

afterEach(async () => {
  await commands.media(null);
});

describe("the booklet's Timeline sheet", () => {
  test("its key lists the group's active symptom names A to Z, not an archived or merged one", async () => {
    await open();
    await expect.poll(symptoms).toEqual(["dizziness", "Headache", "Nausea"]);
    expect(sheet()?.querySelector("[data-timeline-scale]")?.textContent).toMatch(/0.*10/);
  });

  test("its header, marks line, rows of the eight columns and the handoff box", async () => {
    await open();
    await expect.element(getByCss(`main [data-booklet-page="${timelinePage.id}"]`)).toBeInTheDocument();
    expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(
      timelinePage.title,
    );
    expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(timelinePage.marks);
    expect(timelinePage.marks).not.toBeNull();

    expect(rows()).toHaveLength(TIMELINE_ROWS);
    const ids = TIMELINE_COLUMNS.map((c) => c.id);
    expect(ids).toHaveLength(8);
    for (const row of rows()) {
      const cells = [...row.querySelectorAll<HTMLElement>("[data-timeline-cell]")];
      expect(cells.map((c) => c.dataset.timelineCell)).toEqual(ids);
      for (const cell of cells) expect(cell.textContent).toBe("");
    }
    const heads = [...(sheet()?.querySelectorAll("[data-timeline-table] thead th") ?? [])].map((th) =>
      th.textContent?.trim(),
    );
    expect(heads).toHaveLength(8);
    expect(heads[0]).toBe("Time");
    expect(heads.at(-1)).toBe("Initials");

    const handoff = sheet()?.querySelector("[data-timeline-handoff]");
    expect(handoff).not.toBeNull();
    expect(
      [...(handoff?.querySelectorAll<HTMLElement>("[data-timeline-handoff-field]") ?? [])].map(
        (f) => f.dataset.timelineHandoffField,
      ),
    ).toEqual(HANDOFF_FIELDS.map((f) => f.id));
    expect(handoff?.querySelectorAll("[data-booklet-write-line]").length).toBeGreaterThan(0);
  });

  test("temperature reads in the account's unit", async () => {
    cacheSettings(TEST_USER.id, { units: { temperature: "c" } });
    await open();
    await expect
      .poll(() => sheet()?.querySelector("[data-timeline-unit]")?.getAttribute("data-timeline-unit"))
      .toBe("c");
    expect(sheet()?.querySelector("[data-timeline-unit]")?.textContent).toContain("°C");
    expect(sheet()?.querySelector("[data-timeline-table] thead")?.textContent).toContain("Temperature (°C)");
  });

  test("printed, it is a landscape page", async () => {
    expect(timelinePage.orientation).toBe("landscape");
    await open();
    await expect.poll(() => rows().length).toBe(TIMELINE_ROWS);
    await commands.media("print");
    const wrapper = sheet() as HTMLElement | null;
    await expect
      .poll(() => (wrapper ? getComputedStyle(wrapper).getPropertyValue("page") : null))
      .toBe("weekly");
  });

  test.each(ROLES)("a %s gets it in the checklist", async (role) => {
    await open(role, BASE);
    await expect.poll(() => pick()?.checked).toBe(true);
  });
});
