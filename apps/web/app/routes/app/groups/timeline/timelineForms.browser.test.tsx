import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { at, fx, symptomType, tag } from "../../../../../test/fixtures";
import { holdTags, storedTags } from "../../../../../test/heldTags";
import { openTimeline, TIMELINE_URL as T, rowWith } from "./timelineWorld";
import { renderWithDevice } from "../../../../../test/device";
import { applyLanguage } from "~/lib/i18n/language";
import * as newDose from "./new-dose/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";

describe("entry form order", () => {
  // The symptom and nutrition sheets' field order, as the keyboard walks it (required fields first), and
  // the severity status in the scale's empty last cell.

  const WHEN = at(new Date(Date.UTC(2027, 5, 9, 18, 0)));
  const ACHE = fx.symptom({ name: "Fictional ache", severity: 7, occurredAt: WHEN });
  const LUNCH = fx.nutrition({ occurredAt: WHEN });
  const JUICE = fx.nutrition({ occurredAt: WHEN, food: { item: "drink", volume: 200 } });

  const open = (url: string, width?: number) =>
    openTimeline({ url: `${T}/${url}`, role: "caretaker", fixtures: [ACHE, LUNCH, JUICE], width });

  /** Which field a focused element belongs to. */
  const fieldOf = (el: Element) => {
    // The date field's segments, zone and calendar button are all one field.
    if (el.closest(".fieldset")?.querySelector("[role=spinbutton]")) return "when";
    if (el.getAttribute("aria-label") === "Clear rating") return "severity";
    return el.getAttribute("name") ?? el.outerHTML.slice(0, 80);
  };

  /** The fields from `first` to Notes, in the order Tab reaches them. */
  const tabOrder = async (first: string) => {
    const start = await found(() => document.querySelector<HTMLElement>(`[data-sheet=panel] ${first}`));
    start.focus();
    const seen = [fieldOf(start)];
    for (let i = 0; i < 30 && seen.at(-1) !== "body"; i++) {
      await userEvent.tab();
      const field = fieldOf(document.activeElement!);
      if (field !== seen.at(-1)) seen.push(field);
    }
    return seen;
  };

  const SYMPTOM = ["symptomName", "when", "severity", "body"];
  const FOOD = ["item", "portion", "when", "title", "energy", "body"];
  const DRINK = ["item", "volume", "when", "title", "body"];

  describe("tab order", () => {
    test.each([
      ["new/symptom", "[name=symptomName]", SYMPTOM],
      [`${ACHE.id}/edit`, "[name=symptomName]", SYMPTOM],
      ["new/nutrition", "[name=item]:checked", FOOD],
      [`${LUNCH.id}/edit`, "[name=item]:checked", FOOD],
      [`${JUICE.id}/edit`, "[name=item]:checked", DRINK],
    ])("%s", async (url, first, order) => {
      await open(url);
      expect(await tabOrder(first)).toEqual(order);
    });

    test("a new drink", async () => {
      await open("new/nutrition");
      await userEvent.click(page.getByRole("radio", { name: "Drink" }));
      expect(await tabOrder("[name=item]:checked")).toEqual(DRINK);
    });
  });

  const box = (el: Element) => el.getBoundingClientRect();
  const ten = () => page.getByRole("radio", { name: "10", exact: true }).element().closest("label")!;

  /** The status sits right of 10, on its row, and nothing scrolls sideways. */
  const expectInLastCell = (status: Element) => {
    const cell = box(status);
    const last = box(ten());
    expect(cell.left).toBeGreaterThanOrEqual(last.right);
    expect((cell.top + cell.bottom) / 2).toBeGreaterThan(last.top);
    expect((cell.top + cell.bottom) / 2).toBeLessThan(last.bottom);
    const panel = document.querySelector<HTMLElement>("[data-sheet=panel]")!;
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    expect(cell.right).toBeLessThanOrEqual(box(panel).right);
  };

  test.each([420, 320])("at %ipx Not rated, then Clear, share the last row with 10", async (width) => {
    await open("new/symptom", width);
    await expect.element(page.getByText("Not rated")).toBeVisible();
    expectInLastCell(page.getByText("Not rated").element());

    await userEvent.click(page.getByRole("radio", { name: "10", exact: true }));
    const clear = page.getByRole("button", { name: "Clear rating" });
    await expect.element(clear).toBeVisible();
    expectInLastCell(clear.element());
  });
});

describe("portion boxes", () => {
  // The nutrition sheet's portion: one row of five short boxes on a narrow phone, each named in full.

  const NAMES = ["Ate none", "Ate a quarter", "Ate half", "Ate three quarters", "Ate all"];
  const sheet = () => document.querySelector<HTMLElement>("[data-sheet=panel]");
  const radio = (name: string) => page.getByRole("radio", { name, exact: true });
  const boxOf = (name: string) => radio(name).element().closest("label")!;

  const open = () => openTimeline({ url: `${T}/new/nutrition`, role: "caretaker", fixtures: [], width: 320 });

  describe("the portion boxes", () => {
    test("at 320px five short boxes share one row, each at least 44px high and named in full", async () => {
      await open();
      await expect.element(radio("Ate half")).toBeInTheDocument();
      const boxes = NAMES.map(boxOf);
      expect(boxes.map((box) => box.textContent)).toEqual(["None", "¼", "½", "¾", "All"]);
      const rects = boxes.map((box) => box.getBoundingClientRect());
      expect(new Set(rects.map((r) => r.top)).size).toBe(1);
      expect(Math.min(...rects.map((r) => r.height))).toBeGreaterThanOrEqual(44);
      for (const box of boxes) expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
      const panel = sheet()!;
      expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    });

    test("a tapped box saves its portion, and the row says it in full", async () => {
      const device = await open();
      await userEvent.fill(
        await found(() => document.querySelector<HTMLInputElement>('input[name="title"]')),
        "Fictional soup",
      );
      await userEvent.click(radio("Ate half"));
      await userEvent.click(
        await found(() => document.querySelector<HTMLElement>('form button[type="submit"]')),
      );
      await expect.poll(sheet).toBeNull();
      await expect.poll(() => rowWith("Fictional soup")?.textContent).toContain("Ate half");
      expect(
        await device.query("SELECT json_extract(details, '$.portion') AS portion FROM timeline_entry"),
      ).toEqual([{ portion: "half" }]);
    });
  });
});

describe("Bristol boxes", () => {
  // The vitals sheet's Bristol type: seven number boxes in one row, the picked one's words under them.

  const WORDS = "4 · Smooth, soft sausage";
  const radio = (name: RegExp | string) => page.getByRole("radio", { name });
  const boxes = () =>
    [...document.querySelectorAll('[data-layout="seven"] label')].map((el) => el.getBoundingClientRect());
  const open = (width?: number) =>
    openTimeline({ url: `${T}/new/vital?type=bowelMovement`, role: "caretaker", fixtures: [], width });

  test.each([
    { clear: false, saved: 4 },
    { clear: true, saved: null },
  ])("a picked type shows its words and saves $saved (Clear: $clear)", async ({ clear, saved }) => {
    const device = await open();
    const sheet = page.getByRole("dialog", { name: "Add vitals" });
    await userEvent.click(radio("Type 4: Smooth, soft sausage"));
    await expect.element(sheet.getByText(WORDS).first()).toBeVisible();
    if (clear) {
      await userEvent.click(sheet.getByRole("button", { name: "Clear Bristol type" }));
      await expect.element(sheet.getByText("Not noted")).toBeVisible();
      await expect.element(radio(/^Type 1:/)).toHaveFocus();
    }
    await userEvent.click(sheet.getByRole("button", { name: "Add vitals" }));
    await expect.poll(() => document.querySelector("[data-sheet=panel]")).toBeNull();
    expect(
      await device.query(
        "SELECT json_extract(details, '$.readings[0].bristol') AS bristol FROM timeline_entry",
      ),
    ).toEqual([{ bristol: saved }]);
  });

  test("the ? sits beside its label, nearer it than the row's far edge", async () => {
    await open();
    const help = page.getByRole("button", { name: "About the Bristol scale" });
    await expect.element(help).toBeVisible();
    const named = document.querySelector('[data-layout="seven"]')!.getAttribute("aria-labelledby")!;
    const label = document.getElementById(named)!;
    const mark = help.element().getBoundingClientRect();
    const gap = mark.left - label.getBoundingClientRect().right;
    expect(gap).toBeGreaterThanOrEqual(0);
    expect(gap).toBeLessThan(label.parentElement!.getBoundingClientRect().right - mark.right);
  });

  test.each([420, 320])("at %ipx one row of seven, and the ? unfolds the scale in place", async (width) => {
    await open(width);
    await expect.element(radio(/^Type 7:/)).toBeInTheDocument();
    const panel = document.querySelector<HTMLElement>("[data-sheet=panel]")!;
    const rects = boxes();
    expect(rects).toHaveLength(7);
    expect(new Set(rects.map((r) => r.top)).size).toBe(1);
    expect(Math.min(...rects.map((r) => r.height))).toBeGreaterThanOrEqual(44);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);

    const help = page.getByRole("button", { name: "About the Bristol scale" });
    /** Where the boxes sit under the ?, whatever the sheet itself does. */
    const offset = () => boxes()[0]!.top - help.element().getBoundingClientRect().top;
    const before = offset();
    const dialogs = document.querySelectorAll("dialog[open]").length;
    await userEvent.click(help);
    await expect.element(help).toHaveAttribute("aria-expanded", "true");
    await expect.element(page.getByRole("group", { name: "About the Bristol scale" })).toBeVisible();
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(dialogs);
    expect(offset()).toBe(before);
  });
});

describe("timeline forms", () => {
  // The symptom and vitals add sheets are each their own (no kind picker), and the add
  // sheets read in Spanish: their title, fields, buttons and the plain refusals.

  const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");

  describe("the add sheets", () => {
    test("a symptom's is its own: titled and saved as a symptom, with no way to switch to vitals", async () => {
      await openTimeline({ url: `${T}/new/symptom`, role: "caretaker" });
      const sheet = page.getByRole("dialog", { name: "Add symptom" });
      await expect.element(sheet.getByRole("button", { name: "Add symptom", exact: true })).toBeVisible();
      expect(sheet.getByRole("button", { name: /Vitals/ }).elements()).toHaveLength(0);
    });

    test("vitals: adding a reading keeps the one already typed, and the menu leaves out the types present", async () => {
      await openTimeline({ url: `${T}/new/vital?type=heartRate`, role: "caretaker" });
      const sheet = page.getByRole("dialog", { name: "Add vitals" });
      const heartRate = sheet.getByRole("spinbutton", { name: /Heart rate/ });
      const another = sheet.getByRole("button", { name: "Add another reading" });
      const item = (name: string) => page.getByRole("menuitem", { name, exact: true });
      await userEvent.fill(heartRate, "72");
      await userEvent.click(another);
      await expect.element(item("Temperature")).toBeVisible();
      expect(item("Heart rate").elements()).toHaveLength(0);
      await userEvent.click(item("Blood pressure"));
      await expect.element(sheet.getByRole("spinbutton", { name: /Systolic/ })).toBeVisible();
      await expect.element(heartRate).toHaveValue(72);
      await userEvent.click(another);
      await expect.element(item("Temperature")).toBeVisible();
      expect(item("Heart rate").elements()).toHaveLength(0);
      expect(item("Blood pressure").elements()).toHaveLength(0);
    });

    test("vitals: a one-number reading says its name once, and Remove takes only its own off", async () => {
      await openTimeline({ url: `${T}/new/vital?type=heartRate`, role: "caretaker" });
      const sheet = page.getByRole("dialog", { name: "Add vitals" });
      await userEvent.click(sheet.getByRole("button", { name: "Add another reading" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Urine output", exact: true }));
      const heartRate = sheet.getByRole("spinbutton", { name: /Heart rate/ });
      const urine = sheet.getByRole("spinbutton", { name: /Urine output/ });
      await expect.element(urine).toBeVisible();

      // Times the name is on screen; a label kept for screen readers is a pixel wide.
      const shown = (name: string) =>
        [...SHEET()!.querySelectorAll<HTMLElement>("*")].filter(
          (el) =>
            el.getBoundingClientRect().width > 1 &&
            [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent === name),
        ).length;
      expect([shown("Heart rate"), shown("Urine output")]).toEqual([1, 1]);
      const words = SHEET()!.textContent;
      expect(words).not.toContain("Amount");

      const starred = (input: typeof urine) =>
        input.element().closest("fieldset")!.querySelector("legend [data-required-mark]") !== null;
      expect([starred(heartRate), starred(urine)]).toEqual([true, false]);
      await expect.element(heartRate).toHaveAttribute("aria-required", "true");
      await expect.element(urine).not.toHaveAttribute("aria-required");

      await userEvent.fill(urine, "300");
      await userEvent.click(sheet.getByRole("button", { name: "Remove heart rate" }));
      await expect.poll(() => heartRate.elements()).toHaveLength(0);
      await expect.element(urine).toHaveValue(300);
    });

    test("vitals with no type yet: the menu offers a first reading", async () => {
      await openTimeline({ url: `${T}/new/vital`, role: "caretaker" });
      const sheet = page.getByRole("dialog", { name: "Add vitals" });
      await userEvent.click(sheet.getByRole("button", { name: "Add a reading" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Heart rate", exact: true }));
      await expect.element(sheet.getByRole("button", { name: "Add another reading" })).toBeVisible();
    });
  });

  describe("the add sheets in Spanish", () => {
    test("the symptom sheet's title, fields and buttons, and its refusal for no name", async () => {
      await applyLanguage("es");
      await openTimeline({
        url: `${T}/new/symptom?kind=symptom`,
        role: "caretaker",
        fixtures: [symptomType("Nausea")],
      });
      await found(SHEET);
      await expect.element(page.getByRole("dialog", { name: "Agregar síntoma" })).toBeVisible();
      await expect.element(page.getByRole("combobox", { name: /^Síntoma/ })).toBeVisible();
      await userEvent.click(page.getByRole("button", { name: "Agregar síntoma", exact: true }));
      await expect.element(page.getByText("Ponle nombre al síntoma.")).toBeVisible();
    });

    test("the dose sheet's title, status choices and button", async () => {
      await applyLanguage("es");
      await renderWithDevice({
        route: [
          {
            path: "/app/groups/:groupId/timeline",
            module: timeline,
            children: [
              { path: "/app/groups/:groupId/timeline/new/dose", module: newDose },
              { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
            ],
          },
        ],
        url: `${T}/new/dose`,
        role: "caretaker",
        fixtures: [fx.medication({ name: "Lisinopril" })],
      });
      await expect.element(page.getByRole("dialog", { name: "Registrar una dosis" })).toBeVisible();
      await expect.element(page.getByRole("radio", { name: "Dada" })).toBeVisible();
      await expect.element(page.getByRole("button", { name: "Registrar dosis" })).toBeVisible();
    });
  });
});

describe("a new entry's tags", () => {
  const URGENT = tag("Urgent");

  test.each([
    ["new/symptom", 'input[name="symptomName"]', "Fictional ache"],
    ["new/vital?type=heartRate", '[role=dialog] input[inputmode="numeric"]', "72"],
    ["new/nutrition", 'input[name="title"]', "Fictional soup"],
  ])("%s saves with a picked and a new one", async (url, field, value) => {
    const device = await openTimeline({ url: `${T}/${url}`, role: "caretaker", fixtures: [URGENT] });
    await userEvent.fill(await found(() => document.querySelector<HTMLInputElement>(field)), value);
    if (url.endsWith("nutrition")) await userEvent.click(page.getByRole("radio", { name: "Ate half" }));
    await holdTags({ picked: ["Urgent"], added: ["Follow up"] });
    expect(await device.queued()).toEqual([]);
    await userEvent.click(
      await found(() => document.querySelector('[role=dialog] form button[type="submit"]')),
    );
    await expect.poll(() => document.querySelector("[data-sheet=panel]")).toBeNull();
    const [entry] = await device.query<{ id: string }>("SELECT id FROM timeline_entry");
    await expect
      .poll(() => storedTags(device, "entry_id"))
      .toEqual([`${entry!.id}: Follow up`, `${entry!.id}: Urgent`]);
  });
});
