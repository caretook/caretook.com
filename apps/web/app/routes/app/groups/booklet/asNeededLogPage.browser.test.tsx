import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { commands } from "vitest/browser";
import { afterEach, describe, expect, test } from "vitest";
import * as booklet from "./route";
import {
  AS_NEEDED_LOG_COLUMNS,
  AS_NEEDED_LOG_ROWS,
  HELPED_CHOICES,
  page as logPage,
} from "./pages/asNeededLog";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";

// The booklet's as-needed dose log: a landscape write-in page with a key of
// the current as-needed medications (name and strength, amount, gap and
// daily limit in words; scheduled, stopped and deleted ones left out), then
// 12 rows of seven columns, the Helped? cell holding Yes, A little and No
// boxes. Every role gets it, and ticked alone it prints alone.

const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };
// Every role that opens the booklet (the easy roles never reach it).
const ROLES: GroupRole[] = ["owner", "admin", "caretaker", "viewer"];

const ONDANSETRON = fx.medication({
  name: "Ondansetron",
  strength: "4 mg",
  dose: "1 tablet",
  schedule: { type: "asNeeded", minMinutes: 240, maxPerDay: 3 },
});
const LISINOPRIL = fx.medication({
  name: "Lisinopril",
  schedule: { type: "scheduled", slots: [{ time: "08:00" }] },
});
const STOPPED = fx.medication({
  name: "Hydroxyzine",
  strength: "25 mg",
  status: "discontinued",
  stoppedOn: "2027-06-01",
  schedule: { type: "asNeeded", maxPerDay: 2 },
});
const DELETED = fx.medication({
  name: "Meclizine",
  strength: "12.5 mg",
  schedule: { type: "asNeeded" },
  deletedAt: hoursAgo(24),
});
const MEDICATIONS = [ONDANSETRON, LISINOPRIL, STOPPED, DELETED];

const open = ({
  role = "owner",
  url = `${BASE}?pages=${logPage.id}`,
  world = [MEDICATIONS],
}: { role?: GroupRole; url?: string; world?: Fixtures } = {}) =>
  renderWithDevice({
    route: ROUTE,
    url,
    role,
    bareDevice: true,
    fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
  });

const sheet = () => document.querySelector(`main [data-booklet-page="${logPage.id}"]`);
const keyLines = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-as-needed-med]") ?? [])];
const rows = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-as-needed-row]") ?? [])];
const pick = () => document.querySelector<HTMLInputElement>(`main [data-booklet-pick="${logPage.id}"]`);

afterEach(async () => {
  await commands.media(null);
});

describe("the booklet's as-needed dose log", () => {
  test("its key words each current as-needed medication, leaving out scheduled, stopped and deleted ones", async () => {
    await open();
    await expect.poll(() => keyLines().map((line) => line.dataset.asNeededMed)).toEqual([ONDANSETRON.id]);
    const line = keyLines()[0];
    const field = (name: string) =>
      line?.querySelector(`[data-as-needed-field="${name}"]`)?.textContent?.replace(/^ · /, "");
    expect(field("medication")).toBe("Ondansetron 4 mg");
    expect(field("amount")).toBe("1 tablet");
    expect(field("schedule")).toContain("at least 4 hours apart");
    expect(field("schedule")).toContain("up to 3 a day");
    expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(logPage.marks);
  });

  test("with none, the key says so and the 12 rows still print, seven columns and three boxes each", async () => {
    await open({ world: [LISINOPRIL] });
    await expect.poll(() => rows().length).toBe(AS_NEEDED_LOG_ROWS);
    expect(AS_NEEDED_LOG_ROWS).toBe(12);
    expect(keyLines()).toHaveLength(0);
    expect(sheet()?.querySelector("[data-as-needed-key]")?.textContent?.trim()).toBe(
      "No as-needed medications",
    );
    const ids = AS_NEEDED_LOG_COLUMNS.map((c) => c.id);
    expect(ids).toHaveLength(7);
    const heads = [...(sheet()?.querySelectorAll("[data-as-needed-table] thead th") ?? [])].map((th) =>
      th.textContent?.trim(),
    );
    expect(heads).toEqual(["Date", "Time given", "Medicine", "Dose", "Reason", "Helped?", "Initials"]);
    for (const row of rows()) {
      const cells = [...row.querySelectorAll<HTMLElement>("[data-as-needed-cell]")];
      expect(cells.map((c) => c.dataset.asNeededCell)).toEqual(ids);
      const helped = row.querySelector('[data-as-needed-cell="helped"]');
      expect(
        [...(helped?.querySelectorAll<HTMLElement>("[data-as-needed-box]") ?? [])].map(
          (box) => box.dataset.asNeededBox,
        ),
      ).toEqual(HELPED_CHOICES.map((c) => c.id));
      expect(helped?.textContent).toBe("YesA littleNo");
      for (const cell of cells.filter((c) => c.dataset.asNeededCell !== "helped"))
        expect(cell.textContent).toBe("");
    }
  });

  test("printed, it is a landscape page", async () => {
    expect(logPage.orientation).toBe("landscape");
    await open();
    await expect.poll(() => rows().length).toBe(AS_NEEDED_LOG_ROWS);
    await commands.media("print");
    const wrapper = sheet() as HTMLElement | null;
    await expect
      .poll(() => (wrapper ? getComputedStyle(wrapper).getPropertyValue("page") : null))
      .toBe("weekly");
  });

  test("ticked alone, it is the only page that prints", async () => {
    await open();
    await expect.poll(() => rows().length).toBe(AS_NEEDED_LOG_ROWS);
    expect(
      [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map(
        (p) => p.dataset.bookletPage,
      ),
    ).toEqual([logPage.id]);
    expect(
      [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")]
        .filter((box) => box.checked)
        .map((box) => box.dataset.bookletPick),
    ).toEqual([logPage.id]);
  });

  test.each(ROLES)("a %s gets it in the checklist", async (role) => {
    await open({ role, url: BASE });
    await expect.poll(() => pick()?.checked).toBe(true);
  });
});
