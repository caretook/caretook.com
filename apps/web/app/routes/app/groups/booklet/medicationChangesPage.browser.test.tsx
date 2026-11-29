import type { GroupRole } from "../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import * as booklet from "./route";
import { MED_CHANGE_ROWS, page as changesPage } from "./pages/medicationChanges";
import { MED_CHANGE_FIELDS, MED_CHANGE_KINDS } from "./WriteIn";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// The booklet's medication changes sheet: under its header and marks line,
// blank rows to write changes on, each with a New, Changed and Stopped box
// and the date, medicine, dose, who ordered it and initials columns. Every
// role gets it, and ticked alone it prints alone.

const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
// Every role that opens the booklet (the easy roles never reach it).
const ROLES: GroupRole[] = ["owner", "admin", "caretaker", "viewer"];

const open = (role: GroupRole = "owner", url = `${BASE}?pages=${changesPage.id}`) =>
  renderWithDevice({
    route: ROUTE,
    url,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role })],
  });

const sheet = () => document.querySelector(`main [data-booklet-page="${changesPage.id}"]`);
const changeRows = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-med-change-row]") ?? [])];
const pick = () => document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${changesPage.id}"]`);

describe("the booklet's medication changes sheet", () => {
  test("its header and marks line, then blank change rows, each with the three boxes and every column", async () => {
    await open();
    await expect.element(getByCss(`main [data-booklet-page="${changesPage.id}"]`)).toBeInTheDocument();
    expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(changesPage.title);
    expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(changesPage.marks);
    expect(changesPage.marks).not.toBeNull();

    expect(changeRows()).toHaveLength(MED_CHANGE_ROWS);
    const kinds = MED_CHANGE_KINDS.map((k) => k.id);
    const fields = MED_CHANGE_FIELDS.map((f) => f.id);
    for (const row of changeRows()) {
      const boxes = [...row.querySelectorAll<HTMLElement>("[data-med-change-box]")];
      expect(boxes.map((b) => b.dataset.medChangeBox)).toEqual(kinds);
      for (const box of boxes) expect(box.textContent).toBe("");
      expect(
        [...row.querySelectorAll<HTMLElement>("[data-med-change-field]")].map(
          (c) => c.dataset.medChangeField,
        ),
      ).toEqual(fields);
      for (const id of fields)
        expect(row.querySelector(`[data-med-change-field="${id}"]`)?.textContent).toBe("");
      // Each box is labelled on paper by its kind.
      expect(
        MED_CHANGE_KINDS.map((k) => row.querySelector(`[data-med-change-label="${k.id}"]`)?.textContent),
      ).toEqual(MED_CHANGE_KINDS.map((k) => k.label));
    }
    // The column heads name every column; the boxes' column (the second) is named on each row.
    const heads = [...(sheet()?.querySelectorAll("[data-med-changes] thead th") ?? [])].map((th) =>
      th.textContent?.trim(),
    );
    expect(heads.filter((_, i) => i !== 1)).toEqual(MED_CHANGE_FIELDS.map((f) => f.label));
  });

  test.each(ROLES)("a %s gets it in the checklist", async (role) => {
    await open(role, BASE);
    await expect.poll(() => pick()?.checked).toBe(true);
  });

  test("ticked alone, it is the only page that prints", async () => {
    await open();
    await expect.poll(changeRows).toHaveLength(MED_CHANGE_ROWS);
    expect(
      [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map(
        (p) => p.dataset.bookletPage,
      ),
    ).toEqual([changesPage.id]);
    expect(
      [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")]
        .filter((box) => box.checked)
        .map((box) => box.dataset.bookletPick),
    ).toEqual([changesPage.id]);
  });
});
