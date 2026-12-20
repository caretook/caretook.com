import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { holdTags, storedTags } from "../../../../../test/heldTags";
import { allergy, at, fx, medicationPass, tag, TEST_GROUP } from "../../../../../test/fixtures";
import { medicationChangeId } from "@caretook/data/schema";
import { clearAddedNotice } from "~/lib/medications/addedNotice";
import { allergyWarning } from "~/lib/medications/allergies";
import { clockText } from "@caretook/data/domain";
import { common, medications, timelineForms } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";
import { clearUndo } from "~/lib/medications/passUndo";
import { updatePass } from "~/lib/medications/medicationPasses.sync";
import { updateMedication } from "~/lib/medications/medications.sync";
import {
  AMOXICILLIN,
  clockAt,
  clockMoment,
  daysAgo,
  DOSES_SQL,
  EVENING,
  CLOCK,
  LISINOPRIL,
  MEDICATION_ROUTES,
  METFORMIN,
  MORNING,
  OXYBUTYNIN,
  plain,
  RECIPIENT,
  world as medicationWorld,
} from "../medications/medicationWorld";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as newDose from "./new-dose/route";
import * as timeline from "./route";
import {
  chip,
  chips,
  closeFilters,
  openFilters,
  rowKinds,
  rows,
  rowWith,
  setView,
  tapAt,
  TIMELINE_URL,
} from "./timelineWorld";
import { fixClock, found } from "../../../../../test/found";

// Doses and medication changes on the timeline, and the Dose sheet
// (medications.mjs's timeline steps, its Dose sheet warnings and pass, and
// the change rows of its pass steps): rows and cards name the medication and
// what happened; the kind chips and icons filter them; a writer logs a dose
// (the amount follows the medication), edits it (the medication fixed) and
// deletes it; an earlier time lands on its day; a change opens nothing and
// deletes from its ⋯; a slot already given warns before a second dose; a
// due pass leads the sheet with Given all; a viewer has no Dose button and
// rows that open nothing. The device never connects, so every write is the
// offline one too (queued). Wording is medicationDisplay.test.ts's; the +
// menu's order is timelineHeader.browser.test.tsx's.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [
      { path: "/app/groups/:groupId/timeline/new/dose", module: newDose },
      { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
      { path: "/app/groups/:groupId/timeline/:entryId/edit", module: editSheet },
    ],
  },
];

/** The medications' world, plus a skipped and a refused dose and Amoxicillin's completion. */
const doseWorld = (): Fixture[] => [
  ...medicationWorld(),
  fx.dose({ medicationId: METFORMIN.id, status: "skipped", amount: null, occurredAt: at(daysAgo(1, 20, 5)) }),
  fx.dose({ medicationId: METFORMIN.id, status: "refused", amount: null, occurredAt: at(daysAgo(2, 20, 5)) }),
  fx.medicationChange({
    medicationId: AMOXICILLIN.id,
    occurredAt: at(daysAgo(14, 10)),
    details: JSON.stringify({ medicationId: AMOXICILLIN.id, change: "stopped", stopStatus: "completed" }),
  }),
];

/** The timeline (or a sheet over it), once its first rows are in. */
const open = async (
  options: Partial<Parameters<typeof renderWithDevice>[0]> & { query?: string; empty?: boolean } = {},
) => {
  const { query = "", empty = false, ...rest } = options;
  const device = await renderWithDevice({
    route: ROUTES,
    url: `${TIMELINE_URL}${query}`,
    role: "caretaker",
    fixtures: doseWorld(),
    ...rest,
  });
  if (empty) return device;
  await expect.poll(() => rows().length).toBeGreaterThan(0);
  // A row says "Medication" for a moment, until the window's medications answer.
  await expect.poll(() => texts().some((t) => t.startsWith("Medication:"))).toBe(false);
  return device;
};

const texts = () => rows().map((li) => plain(li.querySelector("[data-medication-entry]")) ?? "");
const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const radio = (name: string, label: string) =>
  SHEET()?.querySelector<HTMLInputElement>(`input[name="${name}"][aria-label="${label}"]`) ?? null;
const status = (value: string) =>
  SHEET()!.querySelector<HTMLInputElement>(`input[name="status"][value="${value}"]`)!;
const AMOUNT = () => SHEET()!.querySelector<HTMLInputElement>('input[name="amount"]')!;
const NOTE = () => SHEET()!.querySelector<HTMLTextAreaElement>('textarea[name="note"]')!;
const SUBMIT = () => SHEET()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
const menuItem = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) => m.textContent?.trim() === text);
/** Delete acts at once: no confirm opens. */
const deletedAtOnce = () => expect(document.querySelector("dialog[open]")).toBeNull();
const dayOf = (text: string) => rowWith(text)?.closest("section")?.querySelector("h3")?.textContent?.trim();
const doses = (device: { query: <T>(sql: string) => Promise<T[]> }) =>
  device.query<{
    id: string;
    medicationId: string;
    status: string;
    amount: string | null;
    note: string | null;
  }>(DOSES_SQL);

/** Open the Dose sheet from the + menu. */
const openDoseSheet = async () => {
  await userEvent.click(page.getByRole("button", { name: "Add to Today" }));
  await userEvent.click(page.getByRole("menuitem", { name: "Dose", exact: true }));
  await expect.poll(() => SHEET()?.querySelector('input[name="medicationId"]')).toBeTruthy();
};

afterEach(() => {
  clearUndo();
  clearAddedNotice();
  vi.useRealTimers();
});

describe("on the timeline", () => {
  test("?kind=dose lists only doses, each named by its medication and strength (text: the row's tap opens its sheet): Given, Skipped, Refused", async () => {
    await open({ query: "?kind=dose" });
    expect(rowKinds()).toBe("Dose: ");
    // A row can say "Medication" for a moment, until the window's medications answer.
    await expect
      .poll(texts)
      .toEqual([
        "Metformin 500 mg: Skipped",
        "Lisinopril 10 mg: Given 1 tablet",
        "Metformin 500 mg: Refused",
        "Lisinopril 10 mg: Given 1 tablet",
      ]);
    expect(rows()[1]?.querySelector("[data-medication-entry] a")).toBeNull();
    await openFilters();
    expect(chips().map((a) => a.textContent?.trim())).toEqual(
      expect.arrayContaining(["Doses", "Medication changes"]),
    );
    expect(chip("Doses").getAttribute("aria-pressed")).toBe("true");
  });

  test("Medication changes lists only changes (Started, a strength change, stops with their reason); cards say the same", async () => {
    const device = await open({ query: "?kind=dose" });
    await openFilters();
    await userEvent.click(chip("Doses"));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await userEvent.click(chip("Medication changes"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=medicationChange`);
    await closeFilters();
    await device.settle();
    expect(rowKinds()).toBe("Medication change: ");
    await expect
      .poll(texts)
      .toEqual(
        expect.arrayContaining([
          "Lisinopril 10 mg: Changed strength 5 mg → 10 mg",
          "Lisinopril 10 mg: Started",
          "Oxybutynin 5 mg: Discontinued: side effects",
          "Amoxicillin 500 mg: Completed",
        ]),
      );
    await setView("Full");
    const heading = () =>
      rowWith("Changed strength 5 mg → 10 mg")!.querySelector<HTMLElement>("[data-medication-entry]")!;
    expect(plain(heading())).toBe("Lisinopril 10 mg: Changed strength 5 mg → 10 mg");
  });

  test("a narrow row never parts a number from its unit", async () => {
    await open({ query: "?kind=medicationChange" });
    const heading = () =>
      rowWith("Changed strength 5 mg → 10 mg")?.querySelector<HTMLElement>("[data-medication-entry]");
    await expect.poll(heading).toBeTruthy();
    /** The top of the line each of `chars` sits on. */
    const lineOf = (el: HTMLElement, index: number) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let left = index;
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = node.textContent!.length;
        if (left < length) {
          const range = document.createRange();
          range.setStart(node, left);
          range.setEnd(node, left + 1);
          return Math.round(range.getBoundingClientRect().top);
        }
        left -= length;
      }
      throw new Error("past the text");
    };
    const el = heading()!;
    const text = plain(el)!;
    const number = text.indexOf("→ 10 mg") + 2;
    // Every width, so some wrap falls between the number and its unit.
    for (let width = 320; width >= 80; width -= 2) {
      el.style.width = `${width}px`;
      expect(lineOf(el, number + 3), `at ${width}px`).toBe(lineOf(el, number));
    }
  });

  test("a dose's kind icon is Show only doses, and filters", async () => {
    const device = await open();
    const dose = rows().find((li) => li.querySelector(".sr-only")?.textContent === "Dose: ")!;
    const icon = dose.querySelector<HTMLAnchorElement>('a[aria-label="Show only doses"]')!;
    await userEvent.click(icon);
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=dose`);
  });

  test("a change opens nothing and its ⋯ is Manage tags, Copy link and Delete; Delete removes it and the medication stays; its edit URL is the timeline, filters kept", async () => {
    const device = await open({ query: "?kind=medicationChange" });
    const row = () => rowWith("Changed strength 5 mg → 10 mg");
    await expect
      .poll(() => row()?.querySelector('a[aria-label^="Edit "], a[aria-label^="Open "]'))
      .toBeNull();
    expect(row()?.querySelector("[data-medication]")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/medications/${LISINOPRIL.id}`,
    );
    await userEvent.click(await found(() => row()?.querySelector('button[aria-label^="Actions for"]')));
    await expect.poll(menuItems).toEqual(["Manage tags", "Copy link", "Delete"]);
    await userEvent.click(await found(() => menuItem("Delete")));
    await expect.poll(row).toBeUndefined();
    deletedAtOnce();
    const [med] = await device.query<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM medication WHERE id = ?",
      [LISINOPRIL.id],
    );
    expect(med?.deleted_at).toBeNull();
    await device.screen.unmount();

    const [started] = await device.query<{ id: string }>(
      "SELECT id FROM timeline_entry WHERE kind = 'medicationChange' AND deleted_at IS NULL AND json_extract(details, '$.medicationId') = ?",
      [OXYBUTYNIN.id],
    );
    const again = await open({ url: `${TIMELINE_URL}/${started!.id}/edit?kind=medicationChange` });
    await expect.poll(() => again.location()).toBe(`${TIMELINE_URL}?kind=medicationChange`);
    expect(SHEET()).toBeNull();
  });

  test("a pass's retime is one line naming no medication; a schedule edit's row names the pass and the amount", async () => {
    const device = await open({
      query: "?kind=medicationChange",
      fixtures: [doseWorld(), MORNING, EVENING],
    });
    expect((await updatePass(device.db, MORNING.id, { time: "08:30" })).ok).toBe(true);
    const metoprolol = fx.medication({
      name: "Metoprolol",
      strength: null,
      dose: "25 mg",
      schedule: {
        type: "scheduled",
        slots: [{ passId: MORNING.id, amount: "50 mg" }, { passId: EVENING.id }],
      },
    });
    await device.sync(metoprolol);
    const edited = await updateMedication(device.db, metoprolol.id, {
      schedule: { type: "scheduled", slots: [{ passId: MORNING.id, amount: "75 mg" }] },
    });
    expect(edited.ok).toBe(true);
    // The change's row and its medication's name come from two live queries: wait for both.
    await expect.poll(texts).toContain("Metoprolol: Removed from Evening; Morning amount 50 mg → 75 mg");
    await device.settle();
    expect([...document.querySelectorAll("main [data-pass-moved]")].map((el) => el.textContent)).toEqual([
      `Morning moved ${clockText("08:00", activeWords())} → ${clockText("08:30", activeWords())}`,
    ]);
  });

  test("a viewer sees doses with no + button, no row that opens a sheet and a ⋯ of Copy link alone; /new/dose is the timeline, filters kept", async () => {
    const device = await open({ role: "viewer", query: "?kind=dose" });
    expect(rows().length).toBeGreaterThan(0);
    expect(document.querySelector('main header button[aria-label="Add to timeline"]')).toBeNull();
    await expect.poll(() => document.querySelector("main ol a[data-medication]")).toBeTruthy();
    expect(
      document.querySelector('main ol a[aria-label^="Edit "], main ol a[aria-label^="Open "]'),
    ).toBeNull();
    await userEvent.click(await found(() => document.querySelector('main ol button[aria-label^="Actions"]')));
    await expect.poll(menuItems).toEqual(["Copy link"]);
    await userEvent.keyboard("{Escape}");
    await device.screen.unmount();
    const sheet = await open({ role: "viewer", url: `${TIMELINE_URL}/new/dose?kind=dose` });
    await expect.poll(() => sheet.location()).toBe(`${TIMELINE_URL}?kind=dose`);
    expect(SHEET()).toBeNull();
  });
});

test("a dose shows its medication's own icon, type and all; a removed medication's dose the kind's (B-2510)", async () => {
  const typed = fx.medication({ name: "Melatonin", strength: "3 mg", type: "supplement" });
  const gone = fx.medication({ name: "", strength: null, dose: null, deletedAt: at(daysAgo(0, 7)) });
  const dose = (medicationId: string, amount: string) =>
    fx.dose({ medicationId, amount, occurredAt: at(daysAgo(1, 9)) });
  await open({
    query: "?kind=dose",
    fixtures: [doseWorld(), typed, gone, dose(typed.id, "1 gummy"), dose(gone.id, "1 capsule")],
  });
  await expect
    .poll(() =>
      rowWith("Given 1 gummy")
        ?.querySelector("[data-dose-icon] [data-medication-type]")
        ?.getAttribute("data-medication-type"),
    )
    .toBe("supplement");
  expect(rowWith("Given 1 capsule")).toBeTruthy();
  expect(rowWith("Given 1 capsule")?.querySelector("[data-dose-icon]")).toBeNull();
});

describe("a deleted medication", () => {
  // Scrubbed as a delete leaves it: no name or strength, its change's summary gone.
  const GONE = fx.medication({ name: "", strength: null, dose: null, deletedAt: at(daysAgo(0, 7)) });
  const GONE_DOSE = fx.dose({
    medicationId: GONE.id,
    amount: "1 tablet",
    occurredAt: at(new Date(Date.now() - 600_000)),
  });
  const GONE_CHANGE = fx.medicationChange({
    medicationId: GONE.id,
    occurredAt: at(new Date(Date.now() - 1_200_000)),
    details: JSON.stringify({ medicationId: GONE.id, change: "changed" }),
  });
  const withGone = () => [doseWorld(), GONE, GONE_DOSE, GONE_CHANGE];
  const heading = (text: string) => rowWith(text)?.querySelector<HTMLElement>("[data-medication-entry]");

  test("its dose reads Removed medication, greyed and not a link, on the timeline and on the dose's sheet", async () => {
    await open({ query: "?kind=dose", fixtures: withGone() });
    await expect.poll(texts).toContain(`${medications.text.card.removed}: Given 1 tablet`);
    const named = heading(`${medications.text.card.removed}: Given 1 tablet`)!;
    expect(named.querySelector("[data-medication], a")).toBeNull();
    expect(named.querySelector(".text-faint")?.textContent).toBe(medications.text.card.removed);

    await tapAt(() =>
      rowWith(`${medications.text.card.removed}: Given 1 tablet`)?.querySelector('a[aria-label^="Edit "]'),
    );
    await expect
      .poll(() => plain(SHEET()?.querySelector("[data-dose-medication]")))
      .toBe(medications.text.card.removed);
  });

  test("its change reads Removed medication changed, one greyed line", async () => {
    await open({ query: "?kind=medicationChange", fixtures: withGone() });
    await expect.poll(texts).toContain(`${medications.text.card.removed} changed`);
    const line = heading(`${medications.text.card.removed} changed`)!;
    expect(line.hasAttribute("data-removed")).toBe(true);
    expect(line.classList.contains("text-faint")).toBe(true);
    expect(line.querySelector("a")).toBeNull();
  });
});

describe("the Dose sheet", () => {
  // Never given; as needed, so it has no due slot.
  const IBUPROFEN = fx.medication({
    name: "Ibuprofen",
    strength: "200 mg",
    dose: "2 tablets",
    schedule: { type: "asNeeded", maxPerDay: 3 },
  });
  const LABEL = "Ibuprofen 200 mg";
  const withIbuprofen = () => [doseWorld(), IBUPROFEN];

  test("offers current medications only, the most recently given first; the amount follows the choice; a dose with a note shows at once, queued", async () => {
    const device = await open({ query: "?kind=dose", fixtures: withIbuprofen() });
    await openDoseSheet();
    // Due slots come first ("… · 20:00 dose"); the medications follow.
    const options = [...SHEET()!.querySelectorAll('input[name="medicationId"]')]
      .map((r) => r.getAttribute("aria-label")!)
      .filter((l) => !l.includes(" · "));
    expect(options[0]).toBe("Lisinopril 10 mg");
    expect(options).toContain(LABEL);
    expect(options.some((o) => /Oxybutynin|Amoxicillin/.test(o))).toBe(false);
    const first = AMOUNT().value;
    expect(first).not.toBe("");
    await userEvent.click(await found(() => radio("medicationId", LABEL)));
    await expect.poll(() => AMOUNT().value).toBe("2 tablets");
    const noteName = textOf(timelineForms)("fields.notes");
    await userEvent.fill(page.getByRole("textbox", { name: noteName, exact: true }), "With lunch");
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => rowWith(`${LABEL}: Given 2 tablets`)).toBeTruthy();
    expect(rowWith(LABEL)?.querySelector("[data-medication-note]")?.textContent).toBe("With lunch");
    const logged = (await doses(device)).filter((d) => d.medicationId === IBUPROFEN.id);
    expect(logged).toMatchObject([{ status: "given", amount: "2 tablets", note: "With lunch" }]);
    expect((await device.queued()).some((w) => w.type === "timeline_entry" && w.id === logged[0]!.id)).toBe(
      true,
    );
  });

  test("a tap on a dose's name, marked by a search, opens its edit sheet with the medication fixed; Skipped saves; its ⋯ has Edit, Copy link and Delete, and Delete removes it", async () => {
    const dose = fx.dose({
      medicationId: IBUPROFEN.id,
      amount: "2 tablets",
      occurredAt: at(new Date(Date.now() - 600_000)),
    });
    const device = await open({
      query: "?kind=dose&q=ibuprofen",
      fixtures: [withIbuprofen(), dose],
      search: true,
    });
    await tapAt(() => rowWith(LABEL)?.querySelector("[data-medication-entry] mark"));
    await expect.poll(() => plain(SHEET()?.querySelector("[data-dose-medication]"))).toBe(LABEL);
    await expect.poll(() => SHEET()?.querySelector('input[name="medicationId"]')).toBeNull();
    await userEvent.click(status("skipped"));
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => rowWith(`${LABEL}: Skipped`)).toBeTruthy();

    await userEvent.click(
      await found(() => rowWith(LABEL)?.querySelector('button[aria-label^="Actions for"]')),
    );
    await expect.poll(menuItems).toEqual(["Edit", "Manage tags", "Copy link", "Delete"]);
    await userEvent.click(await found(() => menuItem("Delete")));
    await expect.poll(() => rowWith(LABEL)).toBeUndefined();
    deletedAtOnce();
    expect((await doses(device)).some((d) => d.id === dose.id)).toBe(false);
  });

  test("a search for a strength with its unit marks it in a dose's name", async () => {
    const dose = fx.dose({
      medicationId: IBUPROFEN.id,
      amount: "2 tablets",
      occurredAt: at(daysAgo(1, 9)),
    });
    await open({
      query: `?kind=dose&q=${encodeURIComponent('"200 mg"')}`,
      fixtures: [withIbuprofen(), dose],
      search: true,
    });
    await expect
      .poll(() => plain(rowWith(LABEL)?.querySelector("[data-medication-entry] mark")))
      .toBe("200 mg");
  });

  test("a dose logged for yesterday (the calendar, one day back) is under Yesterday", async () => {
    await open({ query: "?kind=dose", fixtures: withIbuprofen() });
    await openDoseSheet();
    await userEvent.click(await found(() => radio("medicationId", LABEL)));
    SHEET()!.querySelector<HTMLElement>('[aria-label="Pick a date"]')!.focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => document.activeElement?.closest("[role=grid]")).toBeTruthy();
    await userEvent.keyboard("{ArrowLeft}{Enter}");
    await expect.poll(() => document.querySelector("[role=grid]")).toBeNull();
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => dayOf(LABEL)).toBe("Yesterday");
  });

  test("a dose whose hour was cleared isn't saved", async () => {
    const device = await open({ query: "?kind=dose", fixtures: withIbuprofen() });
    const before = (await doses(device)).length;
    await openDoseSheet();
    const hour = () => SHEET()!.querySelector<HTMLElement>('[data-type="hour"]')!;
    hour().focus();
    await userEvent.keyboard("{Backspace}{Backspace}");
    await expect.poll(() => hour().dataset.placeholder).toBeTruthy();
    await userEvent.click(SUBMIT());
    await expect.element(page.getByText(textOf(common)("kit.dateTimeUnfinished"))).toBeVisible();
    await expect.poll(() => document.activeElement).toBe(hour());
    expect(await doses(device)).toHaveLength(before);
  });
});

describe("the Dose sheet on a fixed clock", () => {
  // 10:00 in Los Angeles: Donepezil's 9:54 slot given 5 minutes ago; a pass at 9:56 with Wd open.
  const T1 = clockAt(-6);
  const R2 = clockAt(-4);
  const DONEPEZIL = fx.medication({
    name: "Donepezil",
    strength: "5 mg",
    schedule: { type: "scheduled", slots: [{ time: T1 }] },
  });
  const ROUND_2 = medicationPass({ name: "Round 2", time: R2, sortOrder: 1 });
  const WD = fx.medication({
    name: "Wd",
    strength: "5 mg",
    schedule: { type: "scheduled", slots: [{ passId: ROUND_2.id }] },
  });

  test("a second dose for a slot already given warns before saving, even on a double click or a held Enter, and saves on Log anyway", async () => {
    fixClock(CLOCK);
    const given = fx.dose({ medicationId: DONEPEZIL.id, scheduledFor: T1, occurredAt: clockMoment(-5) });
    const device = await open({
      url: `${TIMELINE_URL}/new/dose?medication=${DONEPEZIL.id}&slot=${T1}`,
      fixtures: [DONEPEZIL, given],
    });
    const warning = () => SHEET()?.querySelector("[data-dose-warning]");
    await expect.poll(() => SHEET()?.querySelector('button[type="submit"]')).toBeTruthy();
    // A held Enter's repeats aren't Log anyway.
    SUBMIT().focus();
    await userEvent.keyboard("{Enter>5/}");
    await expect.poll(warning).toBeTruthy();
    await device.settle();
    expect(await doses(device)).toHaveLength(1);
    // Another choice starts the warning over. A double click's second press isn't Log anyway either:
    // sent to the button itself, as at some widths the warning moves it from under the pointer.
    await userEvent.click(status("skipped"));
    await userEvent.click(status("given"));
    await expect.poll(warning).toBeNull();
    await userEvent.click(SUBMIT());
    await expect.poll(warning).toBeTruthy();
    SUBMIT().dispatchEvent(new MouseEvent("click", { detail: 2, bubbles: true, cancelable: true }));
    await device.settle();
    expect(warning()?.getAttribute("role")).toBe("alert");
    expect(await doses(device)).toHaveLength(1);
    expect(SUBMIT().textContent?.trim()).toBe("Log anyway");
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    expect((await doses(device)).filter((d) => d.medicationId === DONEPEZIL.id)).toHaveLength(2);
  });

  test("?pass= puts that pass first with Given all, its slots not repeated below; Given all logs it", async () => {
    fixClock(CLOCK);
    const device = await open({
      url: `${TIMELINE_URL}/new/dose?pass=${ROUND_2.id}`,
      empty: true,
      fixtures: [ROUND_2, WD],
    });
    const card = () => SHEET()?.querySelector<HTMLElement>(`[data-pass="pass:${ROUND_2.id}"]`) ?? null;
    await expect.poll(card).toBeTruthy();
    await expect.poll(() => card()?.querySelector("[data-given-all]")).toBeTruthy();
    await expect
      .poll(() => SHEET()?.querySelector(`input[name="medicationId"][value="${WD.id}@${R2}"]`))
      .toBeNull();
    // Through the sheet: Today's card behind it has a Given all with the same name.
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: /^Given all/ }));
    await expect.poll(() => card()?.dataset.passState).toBe("done");
    expect(await doses(device)).toMatchObject([{ medicationId: WD.id, status: "given" }]);
  });
});

describe("a new dose's tags", () => {
  const URGENT = tag("Urgent");
  const BEDTIME = medicationPass({
    name: "Bedtime aids",
    time: "09:00",
    timing: JSON.stringify({ type: "asNeeded" }),
    sortOrder: 2,
  });
  const aid = (name: string) =>
    fx.medication({
      name,
      dose: "1 tablet",
      schedule: { type: "scheduled", slots: [{ passId: BEDTIME.id }] },
    });

  test("go on the dose", async () => {
    const device = await open({
      url: `${TIMELINE_URL}/new/dose`,
      empty: true,
      fixtures: [URGENT, fx.medication({ name: "Melatonin", schedule: { type: "asNeeded" } })],
    });
    await expect.poll(() => SHEET()?.querySelector('button[type="submit"]')).toBeTruthy();
    await holdTags({ picked: ["Urgent"] });
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    const [dose] = await doses(device);
    await expect.poll(() => storedTags(device, "entry_id")).toEqual([`${dose!.id}: Urgent`]);
  });

  test("go on every dose of an as-needed Med time", async () => {
    const device = await open({
      url: `${TIMELINE_URL}/new/dose?pass=${BEDTIME.id}`,
      empty: true,
      fixtures: [URGENT, BEDTIME, aid("Melatonin"), aid("Fictional balm")],
    });
    await expect.poll(() => SHEET()?.querySelector('button[type="submit"]')).toBeTruthy();
    await holdTags({ picked: ["Urgent"] });
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    const ids = (await doses(device)).map((d) => d.id);
    expect(ids).toHaveLength(2);
    await expect
      .poll(async () => (await storedTags(device, "entry_id")).sort())
      .toEqual(ids.map((id) => `${id}: Urgent`).sort());
  });

  test("go on a new medication's dose, not on the medication", async () => {
    const device = await open({
      url: `${TIMELINE_URL}/new/dose`,
      empty: true,
      fixtures: [RECIPIENT, URGENT],
    });
    await userEvent.fill(
      await found(() => SHEET()?.querySelector<HTMLInputElement>('input[name="name"]')),
      "Ibuprofen",
    );
    await holdTags({ picked: ["Urgent"] });
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    const [dose] = await doses(device);
    await expect.poll(() => storedTags(device, "entry_id")).toEqual([`${dose!.id}: Urgent`]);
    expect(await device.query("SELECT id FROM record_tag WHERE medication_id IS NOT NULL")).toEqual([]);
  });
});

describe("the Dose sheet's + New medication", () => {
  const NEW = "new";
  const NAME = () => SHEET()!.querySelector<HTMLInputElement>('input[name="name"]');
  const NEW_DOSE = () => SHEET()!.querySelector<HTMLInputElement>('input[name="dose"]');
  const typeChecked = () =>
    SHEET()!.querySelector<HTMLInputElement>('input[name="type"]:checked')?.getAttribute("aria-label") ??
    null;
  const TOAST = () => document.querySelector<HTMLElement>("[data-added-medication]");
  const added = (device: { query: <T>(sql: string) => Promise<T[]> }) =>
    device.query<{
      id: string;
      name: string;
      dose: string | null;
      type: string | null;
      status: string;
      schedule: string;
      createdAt: string;
    }>(
      "SELECT id, name, dose, type, status, schedule, created_at AS createdAt FROM medication WHERE name = 'Ibuprofen'",
    );
  const pickNew = async () => {
    await openDoseSheet();
    await userEvent.click(await found(() => radio("medicationId", "+ New medication")));
    await expect.poll(NAME).toBeTruthy();
  };

  test("is the last choice; it shows the name, the dose and the type (Prescription); the amount follows the dose until typed", async () => {
    await open({ query: "?kind=dose" });
    await openDoseSheet();
    const choices = [...SHEET()!.querySelectorAll('input[name="medicationId"]')];
    expect(choices.at(-1)?.getAttribute("aria-label")).toBe("+ New medication");
    // One option a row, however short its name.
    const tops = choices.map((c) => c.closest("label")!.getBoundingClientRect().top);
    expect(tops).toEqual([...new Set(tops)].sort((a, b) => a - b));
    expect(NAME()).toBeNull();
    await userEvent.click(await found(() => radio("medicationId", "+ New medication")));
    await expect.poll(NAME).toBeTruthy();
    await expect.poll(() => NAME()?.value).toBe("");
    expect(typeChecked()).toBe("Prescription");
    // The amount starts empty (nothing typed for the new one), then follows its dose.
    await expect.poll(() => AMOUNT().value).toBe("");
    await userEvent.fill(await found(NEW_DOSE), "2 tablets");
    await expect.poll(() => AMOUNT().value).toBe("2 tablets");
    await userEvent.fill(AMOUNT(), "1 tablet");
    await userEvent.fill(await found(NEW_DOSE), "3 tablets");
    expect(AMOUNT().value).toBe("1 tablet");
    // Back to a medication on the list: its fields go.
    await userEvent.click(await found(() => radio("medicationId", "Lisinopril 10 mg")));
    await expect.poll(NAME).toBeNull();
  });

  test("switching to a medication and back leaves the amount empty, with the dose field, not the discarded dose", async () => {
    await open({ query: "?kind=dose" });
    await pickNew();
    await userEvent.fill(await found(NEW_DOSE), "2 tablets");
    await expect.poll(() => AMOUNT().value).toBe("2 tablets");
    await userEvent.click(await found(() => radio("medicationId", "Lisinopril 10 mg")));
    await expect.poll(NAME).toBeNull();
    await userEvent.click(await found(() => radio("medicationId", "+ New medication")));
    await expect.poll(NAME).toBeTruthy();
    await expect.poll(() => NEW_DOSE()!.value).toBe("");
    await expect.poll(() => AMOUNT().value).toBe("");
  });

  const IBUPROFEN_WARNING = allergyWarning([
    { id: "ibuprofen", substance: "Ibuprofen", reaction: null, severity: "severe" },
  ])!;

  test("a name matching an allergy warns, without blocking", async () => {
    await open({
      query: "?kind=dose",
      fixtures: [doseWorld(), allergy({ substance: "Ibuprofen", severity: "severe" })],
    });
    await pickNew();
    await userEvent.fill(await found(NAME), "Ibuprofen");
    await expect.poll(() => SHEET()!.textContent).toContain(IBUPROFEN_WARNING);
    await expect.poll(() => NAME()?.getAttribute("aria-invalid")).not.toBe("true");
  });

  test("a picked name matching an allergy warns too, and the pick fills the name only", async () => {
    await open({
      query: "?kind=dose",
      fixtures: [doseWorld(), allergy({ substance: "Ibuprofen", severity: "severe" })],
    });
    await pickNew();
    await userEvent.click(await found(NAME));
    expect(document.querySelector('[role="listbox"]')).toBeNull();
    await userEvent.keyboard("ibu");
    const option = page.getByRole("option", { name: "Ibuprofen (Advil, Motrin)", exact: true });
    await expect.element(option).toBeVisible();
    expect(SHEET()?.textContent).not.toContain(IBUPROFEN_WARNING);
    await userEvent.click(option);
    await expect.poll(() => NAME()?.value).toBe("Ibuprofen (Advil, Motrin)");
    await expect.poll(() => SHEET()!.textContent).toContain(IBUPROFEN_WARNING);
    expect(NEW_DOSE()?.value).toBe("");
    expect(AMOUNT().value).toBe("");
  });

  test("an empty name is refused on its field, and nothing is written", async () => {
    const device = await open({ query: "?kind=dose" });
    await pickNew();
    const before = (await device.queued()).length;
    await userEvent.click(SUBMIT());
    await expect.poll(() => NAME()!.getAttribute("aria-invalid")).toBe("true");
    const describedBy = NAME()!.getAttribute("aria-describedby")!.split(" ");
    expect(describedBy.some((id) => id.endsWith("-error") && !!document.getElementById(id))).toBe(true);
    expect(SHEET()).not.toBeNull();
    expect((await device.queued()).length).toBe(before);
  });

  test("Log dose adds the medication (as needed, current) with its Started entry and the dose, in that order, queued; no dose warning asks first", async () => {
    const device = await open({ query: "?kind=dose" });
    await pickNew();
    await userEvent.fill(await found(NAME), "Ibuprofen");
    await userEvent.fill(await found(NEW_DOSE), "2 tablets");
    await userEvent.click(await found(() => radio("type", "Over the counter")));
    await userEvent.fill(NOTE(), "For a headache");
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();

    const [medication] = await added(device);
    expect(medication).toMatchObject({
      name: "Ibuprofen",
      dose: "2 tablets",
      type: "otc",
      status: "current",
    });
    expect(JSON.parse(medication?.schedule ?? "null")).toEqual({ type: "asNeeded" });
    const logged = (await doses(device)).filter((d) => d.medicationId === medication!.id);
    expect(logged).toMatchObject([{ status: "given", amount: "2 tablets", note: "For a headache" }]);
    const changeId = medicationChangeId(medication!.id, medication!.createdAt);
    const queued = (await device.queued()).map((w) => w.id);
    expect(queued.slice(-3)).toEqual([medication!.id, changeId, logged[0]!.id]);

    await expect.poll(() => rowWith("Ibuprofen: Given 2 tablets")).toBeTruthy();
  });

  test("the notice reads Added <name> once the sheet closes; Add details opens its edit sheet, over the list it's now on", async () => {
    const device = await open({ query: "?kind=medicationChange", route: [...ROUTES, ...MEDICATION_ROUTES] });
    await pickNew();
    await userEvent.fill(await found(NAME), " Ibuprofen ");
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => TOAST()?.textContent).toContain("Added Ibuprofen");
    await expect.poll(() => rowWith("Ibuprofen: Started")).toBeTruthy();
    const [medication] = await added(device);
    expect(medication?.type).toBe("prescription");

    await userEvent.click(page.getByRole("button", { name: "Add details" }));
    await expect
      .poll(() => device.location())
      .toBe(`/app/groups/${TEST_GROUP.id}/medications/list/${medication!.id}/edit`);
    await expect
      .poll(
        () => document.querySelector<HTMLInputElement>('[data-medication-form] input[name="name"]')?.value,
      )
      .toBe("Ibuprofen");
    await expect.poll(TOAST).toBeNull();
    expect([...document.querySelectorAll("main [data-medication-name]")].map(plain)).toContain("Ibuprofen");
  });

  test("with no medications, the sheet opens on the new medication's fields and logs the first dose", async () => {
    const device = await open({
      url: `${TIMELINE_URL}/new/dose`,
      fixtures: [RECIPIENT, MORNING, EVENING],
      empty: true,
    });
    await expect.poll(() => SHEET()?.querySelector<HTMLInputElement>('input[name="name"]')).toBeTruthy();
    await expect
      .poll(() => SHEET()?.querySelectorAll('input[name="medicationId"][type="radio"]').length)
      .toBe(0);
    await expect
      .poll(() => SHEET()?.querySelector<HTMLInputElement>('input[name="medicationId"]')?.value)
      .toBe(NEW);
    await expect.poll(() => SHEET()?.querySelector("[data-no-medications]")).toBeTruthy();
    await userEvent.fill(await found(NAME), "Ibuprofen");
    await userEvent.click(SUBMIT());
    await expect.poll(SHEET).toBeNull();
    const [medication] = await added(device);
    expect((await doses(device)).map((d) => d.medicationId)).toEqual([medication!.id]);
    await expect.poll(() => TOAST()?.textContent).toContain("Added Ibuprofen");
  });
});
