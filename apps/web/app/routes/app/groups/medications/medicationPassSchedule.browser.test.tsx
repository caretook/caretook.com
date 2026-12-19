import type { ScheduleSlot } from "@caretook/data/schema";

import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { clockText } from "@caretook/data/domain";
import { activeWords } from "~/lib/i18n/useWords";
import { intervalPassMixIssue, passTimingText } from "@caretook/data/schema";
import { removePass } from "~/lib/medications/medicationPasses.sync";
import { renderWithDevice } from "../../../../../test/device";
import { fx, medicationPass } from "../../../../../test/fixtures";
import {
  closeSchedule,
  editSchedule,
  errorOf,
  EVENING,
  field,
  FORM,
  historyTexts,
  LIST,
  MEDS,
  MEDICATION_ROUTES,
  MEDICATION_SQL,
  medicationUrl,
  medPage,
  MORNING,
  RECIPIENT,
  SCHEDULE_OVERLAY,
  scheduleSummary,
  SHEET,
  showFormTab,
  submit,
  times,
  openAddMedication,
  pageAction,
} from "./medicationWorld";
import { pickTime } from "../../../../../test/timeSelect";

// Passes in a medication's schedule (medications.mjs's pass schedule steps):
// adding one by passes (Morning with an amount of its own, the dose as its
// placeholder, and Evening) plus a time of its own with an amount, which the
// list, the page and the printed list read by pass; then an edit that starts
// as saved, unticks Evening and changes Morning's amount, which the history
// names. The device never connects, so the edit is the offline one too. The
// slots' rules are scheduleSlots.test.ts's and medicationFormData.test.ts's;
// the timeline's row for the change is timelineDoses.browser.test.tsx's.

/** Saved by passes, as the add test saves it. */
const METOPROLOL = fx.medication({
  name: "Metoprolol",
  strength: null,
  dose: "25 mg",
  schedule: {
    type: "scheduled",
    slots: [
      { passId: MORNING.id, amount: "50 mg" },
      { passId: EVENING.id },
      { time: "14:00", amount: "12.5 mg" },
    ],
  },
});

const open = (url: string) =>
  renderWithDevice({
    route: MEDICATION_ROUTES,
    url,
    role: "caretaker",
    fixtures: [RECIPIENT, MORNING, EVENING, METOPROLOL],
  });

const passBox = (passId: string) =>
  FORM()!.querySelector<HTMLInputElement>(`[data-pass-slot="${passId}"] input[type="checkbox"]`)!;
const passAmount = (passId: string) => field(`passAmount:${passId}`);
const timeAmounts = () => [...FORM()!.querySelectorAll<HTMLInputElement>('input[name="timeAmount"]')];
/** A schedule with its slots in a fixed order, so it compares with a literal. */
const sorted = (schedule: string) => {
  const s = JSON.parse(schedule) as { type: string; slots: { passId?: string; time?: string }[] };
  return {
    ...s,
    slots: [...s.slots].sort((a, b) => (a.passId ?? `~${a.time}`).localeCompare(b.passId ?? `~${b.time}`)),
  };
};
const BY_PASS = `Morning (50 mg), Evening and ${clockText("14:00", activeWords())} (12.5 mg)`;

/** Add "Atenolol" by passes from the list (the save opens its page); returns its id. */
const addByPasses = async (device: Awaited<ReturnType<typeof open>>) => {
  await openAddMedication();
  await userEvent.fill(await found(() => field("name")), "Atenolol");
  await userEvent.fill(await found(() => field("dose")), "25 mg");
  await userEvent.click(
    await found(() => FORM()?.querySelector('input[name="scheduleType"][value="scheduled"]')),
  );
  // At set times opens its overlay; the passes and times are in it.
  await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the set times overlay");
  // Nothing chosen yet: no pass ticked, no time, and the summary says so (no pass named).
  expect(FORM()?.querySelectorAll('[data-pass-slot] input[type="checkbox"]:checked')).toHaveLength(0);
  expect(times()).toHaveLength(0);
  expect(scheduleSummary()).toBeTruthy();
  expect(scheduleSummary()).not.toContain("Morning");
  await userEvent.click(await found(() => passBox(MORNING.id)));
  await expect.poll(() => passAmount(MORNING.id)).toBeTruthy();
  const placeholder = passAmount(MORNING.id)!.placeholder;
  await userEvent.fill(await found(() => passAmount(MORNING.id)), "50 mg");
  await userEvent.click(passBox(EVENING.id));
  await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
  await expect.poll(() => times().length).toBe(1);
  await pickTime(() => times()[0], "14:00");
  await userEvent.fill(await found(() => timeAmounts()[0]), "12.5 mg");
  // Closed, the form reads the chosen times in one line; Edit times reopens them as chosen.
  await closeSchedule();
  expect(scheduleSummary()).toBe(BY_PASS);
  await expect.poll(() => passBox(MORNING.id).checkVisibility({ visibilityProperty: true })).toBe(false);
  await editSchedule();
  expect(passAmount(MORNING.id)?.value).toBe("50 mg");
  await closeSchedule();
  await userEvent.click(submit());
  await expect.poll(() => SHEET()).toBeNull();
  await device.settle();
  const [added] = await device.query<{ id: string }>("SELECT id FROM medication WHERE name = 'Atenolol'");
  await expect.poll(() => device.location()).toBe(medicationUrl(added!.id));
  return { id: added!.id, placeholder };
};

describe("a schedule by passes", () => {
  test("saves as pass slots (Morning's own amount, the dose as its placeholder) and a time with its amount; the list reads it by pass", async () => {
    const device = await open(LIST);
    const { id, placeholder } = await addByPasses(device);
    expect(placeholder).toBe("25 mg");
    // Its page says it by pass too; the list is a link away.
    await expect
      .poll(() => medPage().rows.schedule ?? "")
      .toMatch(new RegExp(`^${BY_PASS.replace(/[()]/g, "\\$&")}`));
    await userEvent.click(await found(() => document.querySelector<HTMLAnchorElement>("main a")));
    await expect.poll(() => device.location()).toBe(LIST);
    const [row] = await device.query<{ schedule: string }>(MEDICATION_SQL, [id]);
    expect(sorted(row?.schedule ?? "null")).toEqual(
      sorted(
        JSON.stringify({
          type: "scheduled",
          slots: [
            { passId: MORNING.id, amount: "50 mg" },
            { passId: EVENING.id },
            { time: "14:00", amount: "12.5 mg" },
          ],
        }),
      ),
    );
    await expect
      .poll(() =>
        document
          .querySelector<HTMLElement>(`main li[data-medication-id="${id}"] [data-medication-summary]`)
          ?.textContent?.trim(),
      )
      .toBe(`25 mg · ${BY_PASS}`);
  });

  test("the page and the printed list read it by pass; Edit starts as saved, and unticking Evening and changing Morning's amount is named in the history", async () => {
    const print = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${MEDS}/print`,
      role: "caretaker",
      fixtures: [RECIPIENT, MORNING, EVENING, METOPROLOL],
    });
    await expect
      .poll(
        () =>
          document.querySelector<HTMLElement>(`main tr[data-print-medication="${METOPROLOL.id}"]`)
            ?.textContent ?? "",
      )
      .toContain(BY_PASS);
    await print.screen.unmount();

    const id = METOPROLOL.id;
    const page = await open(medicationUrl(id));
    await expect
      .poll(() => medPage().rows.schedule ?? "")
      .toMatch(new RegExp(`^${BY_PASS.replace(/[()]/g, "\\$&")}`));

    await pageAction("Metoprolol", "Edit");
    await waitUntil(() => !!FORM() && !!passAmount(MORNING.id), "the edit sheet");
    // Saved set times show as the summary, with the slots behind Edit times.
    expect(scheduleSummary()).toBe(BY_PASS);
    expect(SCHEDULE_OVERLAY()?.open).toBe(false);
    await expect.poll(() => passBox(MORNING.id).checkVisibility({ visibilityProperty: true })).toBe(false);
    await editSchedule();
    expect(passBox(MORNING.id).checked).toBe(true);
    expect(passAmount(MORNING.id)?.value).toBe("50 mg");
    expect(passBox(EVENING.id).checked).toBe(true);
    expect(times().map((t) => t.value)).toEqual(["14:00"]);
    expect(timeAmounts().map((t) => t.value)).toEqual(["12.5 mg"]);

    await userEvent.click(passBox(EVENING.id));
    await userEvent.fill(await found(() => passAmount(MORNING.id)), "75 mg");
    await closeSchedule();
    expect(scheduleSummary()).toBe(`Morning (75 mg) and ${clockText("14:00", activeWords())} (12.5 mg)`);
    await userEvent.click(submit());
    await expect.poll(() => !SHEET() && page.location()).toBe(medicationUrl(id));
    await expect.poll(() => historyTexts()[0]).toBe("Removed from Evening; Morning amount 50 mg → 75 mg");
    const [row] = await page.query<{ schedule: string }>(MEDICATION_SQL, [id]);
    expect(sorted(row?.schedule ?? "null")).toEqual(
      sorted(
        JSON.stringify({
          type: "scheduled",
          slots: [
            { passId: MORNING.id, amount: "75 mg" },
            { time: "14:00", amount: "12.5 mg" },
          ],
        }),
      ),
    );
  });
});

describe("the set times overlay (B-694)", () => {
  test("an amount past its limit reopens the overlay at that field, from another tab too", async () => {
    const device = await open(LIST);
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), "Propranolol");
    await userEvent.click(
      await found(() => FORM()?.querySelector('input[name="scheduleType"][value="scheduled"]')),
    );
    await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the set times overlay");
    await userEvent.click(await found(() => passBox(MORNING.id)));
    // Past the field's own limit, as a script (not typing) could set it.
    const amount = await found(() => passAmount(MORNING.id));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      amount,
      "1 tablet ".repeat(20),
    );
    amount.dispatchEvent(new Event("input", { bubbles: true }));
    await closeSchedule();
    expect(scheduleSummary()).toMatch(/^Morning \(1 tablet/);

    await showFormTab("Details");
    await userEvent.click(submit());
    await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the overlay to reopen");
    await expect.poll(() => document.activeElement).toBe(passAmount(MORNING.id));
    expect(errorOf(`passAmount:${MORNING.id}`)).toBeTruthy();
    // Closed again, the summary keeps the message; nothing was saved.
    await closeSchedule();
    expect(FORM()?.querySelector("[data-schedule-summary-error]")?.textContent).toBe(
      errorOf(`passAmount:${MORNING.id}`),
    );
    expect(await device.query("SELECT id FROM medication WHERE name = 'Propranolol'")).toEqual([]);
  });
});

describe("an interval Med time", () => {
  const TIMING = {
    type: "interval",
    everyMinutes: 240,
    from: "given",
    startsAt: "2027-06-09T15:00:00.000Z",
  } as const;
  const COMFORT = medicationPass({
    name: "Comfort",
    time: "08:00",
    timing: JSON.stringify(TIMING),
    sortOrder: 2,
  });
  const comfort = { id: COMFORT.id, name: "Comfort", timing: TIMING };
  const scheduled = (...slots: ScheduleSlot[]) => ({ type: "scheduled" as const, slots });
  const stored = (name: string, ...slots: ScheduleSlot[]) =>
    fx.medication({ name, strength: null, dose: "25 mg", schedule: scheduled(...slots) });
  const openWith = (url: string, ...more: ReturnType<typeof stored>[]) =>
    renderWithDevice({
      route: MEDICATION_ROUTES,
      url,
      role: "caretaker",
      fixtures: [RECIPIENT, MORNING, EVENING, COMFORT, ...more],
    });
  const editUrl = (id: string) => `${LIST}/${id}/edit`;
  const storedSchedule = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
    JSON.parse(
      (await device.query<{ schedule: string }>(MEDICATION_SQL, [id]))[0]?.schedule ?? "null",
    ) as unknown;
  const label = (passId: string) =>
    FORM()?.querySelector(`[data-pass-slot="${passId}"] label`)?.textContent ?? "";
  const passesField = () => FORM()?.querySelector("[data-schedule-passes]");
  const passesError = () => {
    const id = passesField()?.getAttribute("aria-describedby");
    return id ? document.getElementById(id)?.textContent : null;
  };
  /** The refusal of Comfort beside Morning, as the code words it. */
  const MIX = intervalPassMixIssue(scheduled({ passId: COMFORT.id }, { passId: MORNING.id }), [
    comfort,
  ])?.message;

  const startAdding = async () => {
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), "Morphine");
    await userEvent.click(
      await found(() => FORM()?.querySelector('input[name="scheduleType"][value="scheduled"]')),
    );
    await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the set times overlay");
    await userEvent.click(await found(() => passBox(COMFORT.id)));
  };
  const MORPHINE = "SELECT id, schedule FROM medication WHERE name = 'Morphine'";

  test("its label reads its rhythm, a clock one its time; with Morning it's refused at Med times and saves nothing; alone it saves", async () => {
    const device = await openWith(LIST);
    await startAdding();
    expect(label(COMFORT.id)).toContain(passTimingText(TIMING) ?? "no timing");
    expect(label(MORNING.id)).toContain(clockText("08:00", activeWords()));
    await userEvent.click(passBox(MORNING.id));
    await closeSchedule();
    await showFormTab("Details");
    await userEvent.click(submit());
    await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the overlay to reopen");
    expect(MIX).toBeTruthy();
    expect(passesError()).toBe(MIX);
    await expect.poll(() => passesField()?.contains(document.activeElement)).toBe(true);
    expect(await device.query(MORPHINE)).toEqual([]);

    await userEvent.click(passBox(MORNING.id));
    await closeSchedule();
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(MORPHINE);
    expect(JSON.parse(row?.schedule ?? "null")).toEqual(scheduled({ passId: COMFORT.id }));
  });

  test("an edit that puts it beside a stored time is refused and saves nothing", async () => {
    const med = stored("Morphine", { passId: MORNING.id });
    const device = await openWith(editUrl(med.id), med);
    await found(() => FORM() && passBox(MORNING.id));
    await editSchedule();
    await userEvent.click(passBox(COMFORT.id));
    await closeSchedule();
    await userEvent.click(submit());
    await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the overlay to reopen");
    expect(passesError()).toBe(MIX);
    expect(await storedSchedule(device, med.id)).toEqual(scheduled({ passId: MORNING.id }));
  });

  test("a medication already mixed, its slots stored in another order, saves a rename and a changed amount", async () => {
    const med = stored("Morphine", { time: "21:00" }, { passId: COMFORT.id }, { passId: MORNING.id });
    const device = await openWith(editUrl(med.id), med);
    await userEvent.fill(await found(() => field("name")), "Hydromorphone");
    await editSchedule();
    await userEvent.fill(await found(() => passAmount(MORNING.id)), "50 mg");
    await closeSchedule();
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ name: string; schedule: string }>(MEDICATION_SQL, [med.id]);
    expect(row?.name).toBe("Hydromorphone");
    expect(sorted(row?.schedule ?? "null")).toEqual(
      sorted(
        JSON.stringify(
          scheduled({ passId: COMFORT.id }, { passId: MORNING.id, amount: "50 mg" }, { time: "21:00" }),
        ),
      ),
    );
  });

  test("deleted while the form was open, it leaves the medication its own rule, its amount kept", async () => {
    const device = await openWith(LIST);
    await startAdding();
    await userEvent.fill(await found(() => passAmount(COMFORT.id)), "5 mg");
    expect((await removePass(device.db, COMFORT.id)).ok).toBe(true);
    await device.settle();
    await expect.poll(() => FORM()?.querySelector(`[data-pass-slot="${COMFORT.id}"]`)).toBeNull();
    await closeSchedule();
    expect(scheduleSummary()?.toLowerCase()).toContain(passTimingText(TIMING));
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(MORPHINE);
    expect(JSON.parse(row?.schedule ?? "null")).toEqual({ ...TIMING, amount: "5 mg" });
  });

  test("deleted while the form was open, another time chosen instead is the schedule", async () => {
    const device = await openWith(LIST);
    await startAdding();
    expect((await removePass(device.db, COMFORT.id)).ok).toBe(true);
    await device.settle();
    await userEvent.click(await found(() => passBox(MORNING.id)));
    await closeSchedule();
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(MORPHINE);
    expect(JSON.parse(row?.schedule ?? "null")).toEqual(scheduled({ passId: MORNING.id }));
  });
});

describe("a clock Med time deleted while the form was open", () => {
  /** A new medication with Morning (5 mg) and Evening ticked, then Morning deleted elsewhere. */
  const startAndDeleteMorning = async () => {
    const device = await open(LIST);
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), "Morphine");
    await userEvent.click(
      await found(() => FORM()?.querySelector('input[name="scheduleType"][value="scheduled"]')),
    );
    await waitUntil(() => SCHEDULE_OVERLAY()?.open === true, "the set times overlay");
    await userEvent.click(await found(() => passBox(MORNING.id)));
    await userEvent.fill(await found(() => passAmount(MORNING.id)), "5 mg");
    await userEvent.click(passBox(EVENING.id));
    expect((await removePass(device.db, MORNING.id)).ok).toBe(true);
    await device.settle();
    return device;
  };
  const save = async (device: Awaited<ReturnType<typeof open>>) => {
    await closeSchedule();
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(
      "SELECT schedule FROM medication WHERE name = 'Morphine'",
    );
    return sorted(row?.schedule ?? "null");
  };
  const slots = (...all: ScheduleSlot[]) => sorted(JSON.stringify({ type: "scheduled", slots: all }));

  test("beside another Med time it is saved as a time of its own, its amount kept; two times of one's own at the same time keep the form open as typed; one at its time reads as one with it", async () => {
    const device = await startAndDeleteMorning();
    const add = () => found(() => FORM()?.querySelector("[data-add-time]"));
    await userEvent.click(await add());
    await expect.poll(() => times().length).toBe(1);
    await pickTime(() => times()[0], "14:00");
    await userEvent.click(await add());
    await expect.poll(() => times().length).toBe(2);
    await pickTime(() => times()[1], "14:00");
    await expect.poll(() => times().map((t) => t.value)).toEqual(["14:00", "14:00"]);
    expect(field("name")?.value).toBe("Morphine");
    expect(passAmount(MORNING.id)?.value).toBe("5 mg");
    await pickTime(() => times()[0], "08:00");
    await closeSchedule();
    expect(scheduleSummary()).toBe(
      `Evening, ${clockText("08:00", activeWords())} (5 mg) and ${clockText("14:00", activeWords())}`,
    );
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(
      "SELECT schedule FROM medication WHERE name = 'Morphine'",
    );
    expect(sorted(row?.schedule ?? "null")).toEqual(
      slots({ passId: EVENING.id }, { time: "08:00", amount: "5 mg" }, { time: "14:00" }),
    );
  });

  test("unticked before saving, it is dropped", async () => {
    const device = await startAndDeleteMorning();
    await userEvent.click(await found(() => passBox(MORNING.id)));
    expect(await save(device)).toEqual(slots({ passId: EVENING.id }));
  });
});
