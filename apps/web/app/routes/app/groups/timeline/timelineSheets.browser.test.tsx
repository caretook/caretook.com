import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { fx, TEST_USER } from "../../../../../test/fixtures";
import { heldChips, holdTags } from "../../../../../test/heldTags";
import { requiredLabels } from "../../../../../test/required";
import { rows, rowWith, TIMELINE_URL as T, openTimeline } from "./timelineWorld";

// The add and edit sheets' own behaviour (roundtrip.mjs's validation,
// picker, edit and delete steps): a symptom needs a name and shows its error
// before anything is written; an add shows at once and is stored and queued
// as the signed-in user; an edit and a delete do the same; When's date
// picker works from the keyboard, typed segments and a tapped day, saves the
// day it shows and opens on the entry's own date when editing. The sheets'
// URLs are timelineSheetUrls.browser.test.tsx's, and an entry reaching the
// other device is roundtrip.mjs's.

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const NAME = () => document.querySelector<HTMLInputElement>('[role=dialog] input[name="symptomName"]');
const NOTES = () => document.querySelector<HTMLTextAreaElement>('[role=dialog] textarea[name="body"]');
const SUBMIT = () => SHEET()!.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const PICK = () => SHEET()?.querySelector<HTMLElement>('[aria-label="Pick a date"]') ?? null;
const GRID = () => document.querySelector("[role=grid]");
const SELECTED_DAY = () => document.querySelector("[role=grid] [data-selected]")?.textContent?.trim();
const FOCUSED_DAY = () =>
  document.activeElement?.closest("[role=grid]") ? document.activeElement.textContent?.trim() : null;
const CAL_HEADING = () => GRID()?.closest("[role=dialog]")?.querySelector("h2")?.textContent?.trim();
const segments = () => {
  const s: Record<string, string> = {};
  for (const el of document.querySelectorAll<HTMLElement>("[role=dialog] [data-type]"))
    s[el.dataset.type!] = el.textContent.trim();
  return s;
};
const heading = (s: Record<string, string>) =>
  new Date(Number(s.year), Number(s.month) - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
const dayCell = (day: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=grid] [role=gridcell] > *")].find(
    (c) => c.textContent?.trim() === day && !c.hasAttribute("data-outside-month"),
  )!;
const menuItem = (text: string) =>
  [...document.querySelectorAll<HTMLElement>("[role=menuitem]")].find((m) => m.textContent?.trim() === text);
const dayOf = (text: string) => rowWith(text)?.closest("section")?.querySelector("h3")?.textContent?.trim();
const entriesNamed = (device: Awaited<ReturnType<typeof openTimeline>>, name: string) =>
  device.query<{ id: string; created_by: string; updated_by: string; deleted_at: string | null }>(
    "SELECT id, created_by, updated_by, deleted_at FROM timeline_entry WHERE json_extract(details, '$.name') = ?",
    [name],
  );

/** The add sheet for a symptom, open over the timeline. */
const openAdd = async (fixtures: ReturnType<typeof fx.symptom>[] = []) => {
  const device = await openTimeline({
    url: `${T}/new/symptom?kind=symptom`,
    role: "caretaker",
    fixtures,
  });
  await expect.poll(NAME).not.toBeNull();
  return device;
};

describe("the add sheet", () => {
  test("marks exactly its required fields; a log's time defaults to the current minute; no name shows a field error and writes nothing; the footer is Cancel then submit, and Cancel closes without asking or saving", async () => {
    fixClock(new Date(2027, 5, 9, 12, 7));
    const device = await openAdd();
    expect(requiredLabels(SHEET())).toEqual(["Symptom", "When"]);
    expect(NAME()?.getAttribute("aria-required")).toBe("true");
    const notes = SHEET()?.querySelector("textarea[name=body]");
    expect(notes?.hasAttribute("aria-required")).toBe(false);
    expect(segments().minute).toBe("07");

    await userEvent.click(await found(SUBMIT));
    await expect.poll(() => NAME()?.getAttribute("aria-invalid")).toBe("true");
    expect(SHEET()).not.toBeNull();
    expect(await entriesNamed(device, "")).toHaveLength(0);
    expect(await device.queued()).toHaveLength(0);

    await userEvent.fill(await found(NAME), "Unsaved knee");
    const cancel = await found(() => SHEET()?.querySelector<HTMLButtonElement>("[data-form-cancel]"));
    expect(cancel.type).toBe("button");
    expect(cancel.compareDocumentPosition(SUBMIT()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(cancel);
    await expect.poll(SHEET).toBeNull();
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(await entriesNamed(device, "Unsaved knee")).toHaveLength(0);
  });

  test.each([
    ["bloodPressure", ["Systolic (top)", "Diastolic (bottom)", "When"]],
    ["urineOutput", ["When"]],
  ])("a %s reading marks %j", async (type, labels) => {
    await openTimeline({ url: `${T}/new/vital?type=${type}`, role: "caretaker" });
    await waitUntil(() => !!SHEET()?.querySelector("[data-required-mark]"), "the vital sheet");
    expect(requiredLabels(SHEET())).toEqual(labels);
  });

  test("an add, an edit and a delete each show on the device at once, stored and queued as the signed-in user (the delete soft-deletes)", async () => {
    const KNEE = fx.symptom({ name: "Sore knee", severity: 2 });
    const GONE = fx.symptom({ name: "Delete me", severity: 2 });
    const device = await openAdd([KNEE, GONE]);

    await userEvent.fill(await found(NAME), "Knee pain");
    await userEvent.click(await found(SUBMIT));
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => rowWith("Knee pain")).toBeTruthy();
    const [added] = await entriesNamed(device, "Knee pain");
    expect(added).toBeTruthy();
    expect(added?.created_by).toBe(TEST_USER.id);
    expect((await device.queued()).some((w) => w.id === added!.id)).toBe(true);

    await userEvent.click(await found(() => rowWith("Sore knee")?.querySelector('a[aria-label^="Edit "]')), {
      force: true,
    });
    await expect.poll(() => SHEET()?.textContent?.includes("Edit symptom")).toBe(true);
    await userEvent.fill(await found(NAME), "Sore knee, edited");
    await userEvent.click(await found(SUBMIT));
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => rowWith("Sore knee, edited")).toBeTruthy();
    const [edited] = await entriesNamed(device, "Sore knee, edited");
    expect(edited?.id).toBe(KNEE.id);
    expect(edited?.updated_by).toBe(TEST_USER.id);
    expect((await device.queued()).some((w) => w.id === KNEE.id)).toBe(true);

    await userEvent.click(
      await found(() => rowWith("Delete me")?.querySelector('button[aria-label^="Actions"]')),
    );
    await expect.poll(() => menuItem("Delete")).toBeTruthy();
    await userEvent.click(await found(() => menuItem("Delete")));
    await expect.poll(() => rowWith("Delete me")).toBeUndefined();
    expect(document.querySelector("dialog[open]")).toBeNull();
    const [gone] = await entriesNamed(device, "Delete me");
    expect(gone?.deleted_at).not.toBeNull();
    expect((await device.queued()).some((w) => w.id === GONE.id)).toBe(true);
    expect(rows().some((li) => li.textContent?.includes("Delete me"))).toBe(false);
  });
});

test("closing with only a new tag picked asks first; discarding leaves no tag behind", async () => {
  const device = await openAdd();
  await holdTags({ added: ["Follow up"] });
  await expect.poll(heldChips).toEqual(["Follow up"]);
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Discard" }));
  await expect.poll(SHEET).toBeNull();
  expect(await device.query("SELECT id FROM tag")).toEqual([]);
  expect(await device.queued()).toEqual([]);
});

describe("When's date picker", () => {
  const sameTime = (a: Record<string, string>, b: Record<string, string>) =>
    a.hour === b.hour && a.minute === b.minute && a.dayPeriod === b.dayPeriod;
  /** The day before the one the segments show, as the calendar numbers it. */
  const before = (s: Record<string, string>) => {
    const d = new Date(Number(s.year), Number(s.month) - 1, Number(s.day) - 1);
    return { day: String(d.getDate()), month: String(d.getMonth() + 1), year: String(d.getFullYear()) };
  };

  test("Tab reaches Pick a date; Enter opens the calendar on the shown day; arrows move; Escape closes it with focus back and the date unchanged; Enter on a day keeps the time", async () => {
    await openAdd();
    const s0 = segments();
    const yesterday = before(s0);
    [...document.querySelectorAll<HTMLElement>("[role=dialog] [data-type]")].at(-1)!.focus();
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.activeElement === PICK()).toBe(true);

    await userEvent.keyboard("{Enter}");
    await expect.poll(FOCUSED_DAY).toBe(s0.day);
    expect(SELECTED_DAY()).toBe(s0.day);
    expect(CAL_HEADING()).toBe(heading(s0));

    await userEvent.keyboard("{ArrowLeft}");
    await expect.poll(FOCUSED_DAY).toBe(yesterday.day);

    await userEvent.keyboard("{Escape}");
    await expect.poll(GRID).toBeNull();
    await expect.poll(() => document.activeElement === PICK()).toBe(true);
    expect(segments().day).toBe(s0.day);
    expect(SHEET()).not.toBeNull();

    await userEvent.keyboard("{Enter}");
    await expect.poll(FOCUSED_DAY).toBe(s0.day);
    await userEvent.keyboard("{ArrowLeft}");
    await expect.poll(FOCUSED_DAY).toBe(yesterday.day);
    await userEvent.keyboard("{Enter}");
    await expect.poll(GRID).toBeNull();
    const s1 = segments();
    expect([s1.day, s1.month]).toEqual([yesterday.day, yesterday.month]);
    expect(sameTime(s1, s0)).toBe(true);
  });

  test("typing a segment still works and the calendar shows the typed date; tapping a day sets it; the save is under Yesterday, and editing opens the calendar on its date", async () => {
    await openAdd();
    await userEvent.fill(await found(NAME), "Picked date");
    const s0 = segments();
    const yesterday = before(s0);

    // A typed day (the segment steps with ArrowDown, twice: not past now), then the calendar shows it.
    SHEET()!.querySelector<HTMLElement>('[data-type="day"]')!.focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    const typed = segments();
    expect(typed.day).not.toBe(s0.day);
    await userEvent.click(await found(PICK), { force: true });
    await expect.poll(SELECTED_DAY).toBe(typed.day);
    expect(CAL_HEADING()).toBe(heading(typed));

    await userEvent.click(dayCell(yesterday.day));
    await expect.poll(GRID).toBeNull();
    const s2 = segments();
    expect([s2.day, s2.month]).toEqual([yesterday.day, yesterday.month]);
    expect(sameTime(s2, s0)).toBe(true);

    await userEvent.click(await found(SUBMIT));
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => rowWith("Picked date")).toBeTruthy();
    expect(dayOf("Picked date")).toBe("Yesterday");

    await userEvent.click(
      await found(() => rowWith("Picked date")?.querySelector('a[aria-label^="Edit "]')),
      { force: true },
    );
    await expect.poll(() => SHEET()?.textContent?.includes("Edit symptom") && PICK()).toBeTruthy();
    await userEvent.click(await found(PICK), { force: true });
    await expect.poll(SELECTED_DAY).toBe(yesterday.day);
    expect(CAL_HEADING()).toBe(heading({ year: yesterday.year, month: yesterday.month }));
    await userEvent.keyboard("{Escape}");
    await expect.poll(GRID).toBeNull();
  });
});

describe("a refused save", () => {
  const focused = (el: Element) => document.activeElement === el;
  const inView = (el: Element) => {
    const { top, bottom } = el.getBoundingClientRect();
    return top >= 0 && bottom <= window.innerHeight;
  };

  test("a symptom with no name puts focus on the name, in view, every time", async () => {
    // Short, as with a phone's keyboard up: the form is taller than the screen.
    await openTimeline({ url: `${T}/new/symptom?kind=symptom`, role: "caretaker", height: 360 });
    const name = await found(NAME);
    const notes = await found(NOTES);
    await userEvent.click(await found(SUBMIT));
    await expect.poll(() => focused(name) && inView(name)).toBe(true);

    await userEvent.click(notes);
    expect(focused(notes)).toBe(true);
    await userEvent.click(await found(SUBMIT));
    await expect.poll(() => focused(name) && inView(name)).toBe(true);
  });

  test("vitals with the second reading empty put focus on it", async () => {
    await openTimeline({ url: `${T}/new/vital?type=heartRate`, role: "caretaker" });
    const sheet = page.getByRole("dialog", { name: "Add vitals" });
    await userEvent.fill(sheet.getByRole("spinbutton", { name: /Heart rate/ }), "72");
    await userEvent.click(sheet.getByRole("button", { name: "Add another reading" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Temperature", exact: true }));
    const temperature = sheet.getByRole("spinbutton", { name: /Temperature/ });
    await expect.element(temperature).toBeVisible();
    await userEvent.click(await found(SUBMIT));
    await expect.element(temperature).toHaveFocus();
  });
});

test("When comes before Notes in the form", async () => {
  await openAdd();
  const notes = await found(NOTES);
  const when = await found(() => SHEET()?.querySelector("[data-type]"));
  expect(when.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
