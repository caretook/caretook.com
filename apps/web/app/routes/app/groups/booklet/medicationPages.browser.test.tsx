import { fx, hoursAgo, TEST_GROUP, TEST_USER, allergy } from "../../../../../test/fixtures";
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
import { DOSE_MARKS } from "~/components/print/weekly";
import { LISINOPRIL, METFORMIN, world } from "../medications/medicationWorld";
import { MED_CHANGE_ROWS, page as changesPage } from "./pages/medicationChanges";
import { MED_CHANGE_FIELDS, MED_CHANGE_KINDS } from "./WriteIn";
import { getByCss } from "../../../../../test/locators";
import { COVER_PHOTO_STEPS, COVER_READ_ONLY, page as coverPage } from "./pages/cover";
import { page as medicationsPage } from "./pages/medications";
import { page as todosPage } from "./pages/todos";
import { NOTHING_RECORDED, page as routinePage } from "./pages/routine";

describe("as needed log page", () => {
  // The booklet's as-needed dose log: a landscape write-in page with a key of
  // the current as-needed medications (name and strength, amount, gap and
  // daily limit in words; scheduled, stopped and deleted ones left out), then
  // 12 rows of seven columns, the Helped? cell holding Yes, A little and No
  // boxes. Every role gets it, and ticked alone it prints alone.

  const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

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

  afterEach(async () => {
    await commands.media(null);
  });

  describe("the booklet's as-needed dose log", () => {
    test("its key words each current as-needed medication, leaving out scheduled, stopped and deleted ones; ticked alone it is the only page that prints, as a landscape page", async () => {
      await open();
      await expect.poll(() => keyLines().map((line) => line.dataset.asNeededMed)).toEqual([ONDANSETRON.id]);
      const line = keyLines()[0];
      const field = (name: string) =>
        line?.querySelector(`[data-as-needed-field="${name}"]`)?.textContent?.replace(/^ · /, "");
      expect(field("medication")).toBe("Ondansetron 4 mg");
      expect(field("amount")).toBe("1 tablet");
      expect(field("schedule")).toContain("at least 4 hours apart");
      expect(field("schedule")).toContain("up to 3 in 24 hours");
      expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(logPage.marks);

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

      expect(logPage.orientation).toBe("landscape");
      await commands.media("print");
      const wrapper = sheet() as HTMLElement | null;
      await expect
        .poll(() => (wrapper ? getComputedStyle(wrapper).getPropertyValue("page") : null))
        .toBe("weekly");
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
  });
});

describe("medication pages", () => {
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
    test("a member's booklet has the front page, the medication list and the weekly chart in order, all ticked; the list as on its own page; the chart from this Monday with G, S and R boxes; printed, the chart on the landscape weekly page and each on its own sheet", async () => {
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

      // Printed, the weekly chart is on the landscape weekly page and the list on the usual one, each on its own sheet.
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

    test("a viewer gets both pages", async () => {
      await open("viewer");
      await expect.poll(ourPicks).toEqual(["front+", "medications+", "weekly+"]);
      await expect.poll(() => listPage().lisinopril).toBe(true);
      await expect.poll(() => weeklyPage().firstDay).toBe(THIS_MONDAY);
    });
  });
});

describe("medication changes page", () => {
  // The booklet's medication changes sheet: under its header and marks line,
  // blank rows to write changes on, each with a New, Changed and Stopped box
  // and the date, medicine, dose, who ordered it and initials columns. Every
  // role gets it, and ticked alone it prints alone.

  const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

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

  describe("the booklet's medication changes sheet", () => {
    test("its header and marks line, then blank change rows, each with the three boxes and every column; ticked alone, it is the only page that prints", async () => {
      await open();
      await expect.element(getByCss(`main [data-booklet-page="${changesPage.id}"]`)).toBeInTheDocument();
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(
        changesPage.title,
      );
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

      // Ticked alone, it is the only page that prints.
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
});

describe("cover page", () => {
  // The booklet's cover: a line per printed page but itself, in print order,
  // each with its title, purpose and marks (or "read only"), then how to bring
  // filled sheets back by photo. It's first in the checklist and in print.

  const URL = `/app/groups/${TEST_GROUP.id}/booklet`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const open = (pages?: string) =>
    renderWithDevice({
      route: ROUTE,
      url: pages === undefined ? URL : `${URL}?pages=${pages}`,
      role: "caretaker",
      bareDevice: true,
      fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role: "caretaker" })],
    });

  const cover = () => document.querySelector("main [data-booklet-page=cover]");
  const coverLines = () =>
    [...(cover()?.querySelectorAll<HTMLElement>("[data-cover-page]") ?? [])].map((line) => ({
      id: line.dataset.coverPage,
      title: line.querySelector("[data-cover-field=title]")?.textContent?.trim(),
      purpose: line.querySelector("[data-cover-field=purpose]")?.textContent?.trim(),
      marks: line.querySelector("[data-cover-field=marks]")?.textContent?.trim(),
    }));
  const photoSteps = () =>
    [...(cover()?.querySelectorAll("[data-cover-photos] [data-cover-photo-step]") ?? [])].map((li) =>
      li.textContent?.trim(),
    );
  const picks = () =>
    [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")].map(
      (box) => box.dataset.bookletPick,
    );
  const shownPages = () =>
    [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map((p) => p.dataset.bookletPage);

  const line = (p: typeof medicationsPage | typeof todosPage) => ({
    id: p.id,
    title: p.title,
    purpose: p.purpose,
    marks: p.marks ?? COVER_READ_ONLY,
  });

  describe("the booklet's cover", () => {
    test("with the medication list and the todo sheet ticked, it lists exactly those, in print order: the todos with their marks, the medication list read only; unticking them removes their lines, and the photo section stays", async () => {
      await open("cover,todos,medications");
      await expect.element(getByCss("main [data-booklet-page=cover]")).toBeInTheDocument();
      expect(medicationsPage.marks).toBeNull();
      await expect.poll(coverLines).toEqual([line(medicationsPage), line(todosPage)]);
      expect(cover()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(coverPage.title);
      expect(photoSteps()).toEqual([...COVER_PHOTO_STEPS]);

      // Unticking the todo sheet removes its line; the cover never lists itself; the photo section stays.
      document.querySelector<HTMLInputElement>('main [data-booklet-pick="todos"]')?.click();
      await expect.poll(() => coverLines().map((l) => l.id)).toEqual(["medications"]);
      expect(photoSteps()).toEqual([...COVER_PHOTO_STEPS]);
      document.querySelector<HTMLInputElement>('main [data-booklet-pick="medications"]')?.click();
      await expect.poll(() => cover()?.querySelectorAll("[data-cover-page]").length).toBe(0);
      expect(cover()?.querySelector("[data-cover-pages]")).toBeNull();
      expect(photoSteps()).toEqual([...COVER_PHOTO_STEPS]);
    });

    test("with every page ticked it lists each but itself, and comes first in the checklist and in print", async () => {
      await open();
      await expect.element(getByCss("main [data-booklet-page=cover]")).toBeInTheDocument();
      expect(picks()[0]).toBe("cover");
      expect(shownPages()[0]).toBe("cover");
      await expect.poll(() => coverLines().map((l) => l.id)).toEqual(shownPages().slice(1));
      await commands.media("print");
      const firstPrinted = () =>
        [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].find(
          (p) => p.getClientRects().length > 0,
        )?.dataset.bookletPage;
      await expect.poll(firstPrinted).toBe("cover");
      await commands.media(null);
    });
  });
});

describe("routine page", () => {
  // The booklet's daily routine page: each filled routine field under its
  // label, in the profile's order, line breaks kept; with none filled, one
  // line saying nothing is recorded yet. Every role gets it, and ticked alone
  // it prints alone.

  const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const ROUTINE = {
    routineMeals: "Porridge at 8\nSoup at noon",
    routineSleep: "Naps after lunch, bed by 9.",
    dislikes: "Loud radios.",
  };

  const open = ({
    role = "owner",
    url = `${BASE}?pages=${routinePage.id}`,
    routine = ROUTINE,
  }: { role?: GroupRole; url?: string; routine?: Partial<typeof ROUTINE> } = {}) =>
    renderWithDevice({
      route: ROUTE,
      url,
      role,
      bareDevice: true,
      fixtures: [fx.group(), fx.recipient(routine), fx.member({ userId: TEST_USER.id, role })],
    });

  const sheet = () => document.querySelector(`main [data-booklet-page="${routinePage.id}"]`);
  const blocks = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-routine]") ?? [])];

  afterEach(async () => {
    await commands.media(null);
  });

  describe("the booklet's daily routine page", () => {
    test("shows the filled fields under their labels, in order, and leaves out the empty ones; ticked alone, it is the only page that prints", async () => {
      await open();
      await expect
        .poll(() => blocks().map((b) => b.dataset.routine))
        .toEqual(["routineMeals", "routineSleep", "dislikes"]);
      const read = (b: HTMLElement) => [
        b.querySelector("[data-routine-label]")?.textContent,
        b.querySelector("[data-routine-value]")?.textContent,
      ];
      expect(blocks().map(read)).toEqual([
        ["Meals", "Porridge at 8\nSoup at noon"],
        ["Sleep", "Naps after lunch, bed by 9."],
        ["Dislikes", "Loud radios."],
      ]);
      expect(sheet()?.querySelector("[data-booklet-field='title']")?.textContent).toBe("Daily routine");
      expect(sheet()?.querySelector("[data-routine-empty]")).toBeNull();

      // Ticked alone, it is the only page that prints.
      expect(
        [...document.querySelectorAll<HTMLElement>("main [data-booklet-page]")].map(
          (p) => p.dataset.bookletPage,
        ),
      ).toEqual([routinePage.id]);
      expect(
        [...document.querySelectorAll<HTMLInputElement>("main [data-booklet-pick]")]
          .filter((box) => box.checked)
          .map((box) => box.dataset.bookletPick),
      ).toEqual([routinePage.id]);
      expect(routinePage.orientation).toBe("portrait");
      expect(routinePage.marks).toBeNull();
    });

    test("with nothing filled, says nothing is recorded yet", async () => {
      await open({ routine: {} });
      await expect
        .poll(() => sheet()?.querySelector("[data-routine-empty]")?.textContent)
        .toBe(NOTHING_RECORDED);
      expect(NOTHING_RECORDED).toBe("Nothing recorded yet.");
      expect(blocks()).toHaveLength(0);
    });
  });
});
