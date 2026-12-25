import type { ScheduleSlot } from "@caretook/data/schema";

import { common, frame } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { clockText } from "@caretook/data/domain";
import { activeWords } from "~/lib/i18n/useWords";
import { intervalPassMixIssue, passTimingText } from "@caretook/data/schema";
import { createPass, removePass } from "~/lib/medications/medicationPasses.sync";
import { renderWithDevice } from "../../../../../test/device";
import { fx, medicationPass, TEST_GROUP } from "../../../../../test/fixtures";
import {
  dialogButton,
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
  openFormTab,
  RECIPIENT,
  SHEET,
  showFormTab,
  submit,
  times,
  openAddMedication,
  pageAction,
  plain,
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
// The set times unfold in the form, a row to a line on a phone.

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
const scheduleType = (value: "scheduled" | "asNeeded") =>
  found(() => FORM()?.querySelector<HTMLInputElement>(`input[name="scheduleType"][value="${value}"]`));
/** Whether every one of `row`'s controls shares a line with the first. */
const oneLine = (row: Element) => {
  const [first, ...rest] = [...row.querySelectorAll('input:not([type="hidden"]), select, button')].map((c) =>
    c.getBoundingClientRect(),
  );
  return rest.length > 0 && rest.every((r) => r.top < first!.bottom && r.bottom > first!.top);
};
const BY_PASS = `Morning (50 mg), Evening and ${clockText("14:00", activeWords())} (12.5 mg)`;

/** Add "Atenolol" by passes from the list (the save opens its page); returns its id. */
const addByPasses = async (device: Awaited<ReturnType<typeof open>>) => {
  await openAddMedication();
  await userEvent.fill(await found(() => field("name")), "Atenolol");
  await userEvent.fill(await found(() => field("dose")), "25 mg");
  await userEvent.click(await scheduleType("scheduled"));
  // The passes and times unfold in the form, with no dialog over it.
  await found(() => passBox(MORNING.id));
  expect(FORM()?.querySelector("dialog")).toBeNull();
  // Nothing chosen yet: no pass ticked and no time.
  expect(FORM()?.querySelectorAll('[data-pass-slot] input[type="checkbox"]:checked')).toHaveLength(0);
  expect(times()).toHaveLength(0);
  await userEvent.click(await found(() => passBox(MORNING.id)));
  await expect.poll(() => passAmount(MORNING.id)).toBeTruthy();
  const placeholder = passAmount(MORNING.id)!.placeholder;
  await userEvent.fill(await found(() => passAmount(MORNING.id)), "50 mg");
  await userEvent.click(passBox(EVENING.id));
  await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
  await expect.poll(() => times().length).toBe(1);
  await pickTime(() => times()[0], "14:00");
  await userEvent.fill(await found(() => timeAmounts()[0]), "12.5 mg");
  // On a phone a ticked pass and its amount share a line, and so do a time, its amount and its remove.
  await page.viewport(390, 844);
  await expect.poll(() => oneLine(FORM()!.querySelector(`[data-pass-slot="${MORNING.id}"]`)!)).toBe(true);
  await expect.poll(() => oneLine(FORM()!.querySelector("[data-time-line]")!)).toBe(true);
  // Another schedule and back: what was chosen is still there.
  await userEvent.click(await scheduleType("asNeeded"));
  await expect.poll(() => passBox(MORNING.id)).toBeNull();
  await userEvent.click(await scheduleType("scheduled"));
  await found(() => passBox(MORNING.id));
  expect(passAmount(MORNING.id)?.value).toBe("50 mg");
  expect(passBox(EVENING.id).checked).toBe(true);
  expect(times().map((t) => t.value)).toEqual(["14:00"]);
  expect(timeAmounts().map((t) => t.value)).toEqual(["12.5 mg"]);
  await userEvent.click(submit());
  await expect.poll(() => SHEET()).toBeNull();
  await device.settle();
  const [added] = await device.query<{ id: string }>("SELECT id FROM medication WHERE name = 'Atenolol'");
  await expect.poll(() => device.location()).toBe(medicationUrl(added!.id));
  return { id: added!.id, placeholder };
};

describe("a schedule by passes", () => {
  test("the printed list reads it by pass; adding saves pass slots (Morning's own amount, the dose as its placeholder) and a time with its amount, which the list and the page read by pass; Edit starts as saved, and unticking Evening and changing Morning's amount is named in the history", async () => {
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

    const device = await open(LIST);
    const { id: atenolol, placeholder } = await addByPasses(device);
    expect(placeholder).toBe("25 mg");
    // Its page says it by pass too; the list is a link away.
    await expect
      .poll(() => medPage().rows.schedule ?? "")
      .toMatch(new RegExp(`^${BY_PASS.replace(/[()]/g, "\\$&")}`));
    await userEvent.click(await found(() => document.querySelector<HTMLAnchorElement>("main a")));
    await expect.poll(() => device.location()).toBe(LIST);
    const [added] = await device.query<{ schedule: string }>(MEDICATION_SQL, [atenolol]);
    expect(sorted(added?.schedule ?? "null")).toEqual(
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
        plain(document.querySelector(`main li[data-medication-id="${atenolol}"] [data-medication-summary]`)),
      )
      .toBe(`25 mg · ${BY_PASS}`);

    const id = METOPROLOL.id;
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>(`main li[data-medication-id="${id}"] a`)),
    );
    await expect.poll(() => device.location()).toBe(medicationUrl(id));
    await expect
      .poll(() => medPage().rows.schedule ?? "")
      .toMatch(new RegExp(`^${BY_PASS.replace(/[()]/g, "\\$&")}`));

    await pageAction("Metoprolol", "Edit");
    await waitUntil(() => !!FORM() && !!passAmount(MORNING.id), "the edit sheet");
    expect(passBox(MORNING.id).checked).toBe(true);
    expect(passAmount(MORNING.id)?.value).toBe("50 mg");
    expect(passBox(EVENING.id).checked).toBe(true);
    expect(times().map((t) => t.value)).toEqual(["14:00"]);
    expect(timeAmounts().map((t) => t.value)).toEqual(["12.5 mg"]);

    await userEvent.click(passBox(EVENING.id));
    await userEvent.fill(await found(() => passAmount(MORNING.id)), "75 mg");
    await userEvent.click(submit());
    await expect.poll(() => !SHEET() && device.location()).toBe(medicationUrl(id));
    await expect.poll(() => historyTexts()[0]).toBe("Removed from Evening; Morning amount 50 mg → 75 mg");
    const [edited] = await device.query<{ schedule: string }>(MEDICATION_SQL, [id]);
    expect(sorted(edited?.schedule ?? "null")).toEqual(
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

describe("a refused slot (B-694)", () => {
  test("saved from another tab, it opens the first tab at what was refused: an amount past its limit, then the first hour of one time listed twice", async () => {
    const device = await open(LIST);
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), "Propranolol");
    await userEvent.click(await scheduleType("scheduled"));
    await userEvent.click(await found(() => passBox(MORNING.id)));
    // Past the field's own limit, as a script (not typing) could set it.
    const amount = await found(() => passAmount(MORNING.id));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      amount,
      "1 tablet ".repeat(20),
    );
    amount.dispatchEvent(new Event("input", { bubbles: true }));

    await showFormTab("Details");
    await userEvent.click(submit());
    await expect.poll(() => openFormTab()).toBe("Essentials");
    await expect.poll(() => document.activeElement).toBe(passAmount(MORNING.id));
    expect(errorOf(`passAmount:${MORNING.id}`)).toBeTruthy();
    expect(await device.query("SELECT id FROM medication WHERE name = 'Propranolol'")).toEqual([]);

    await userEvent.click(passBox(MORNING.id));
    for (const index of [0, 1]) {
      await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
      await expect.poll(() => times().length).toBe(index + 1);
      await pickTime(() => times()[index], "14:00");
    }

    await showFormTab("Details");
    await userEvent.click(submit());
    await expect.poll(() => openFormTab()).toBe("Essentials");
    const hour = await found(() => FORM()?.querySelector("[data-time-slot] select"));
    await expect.poll(() => document.activeElement).toBe(hour);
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
  const passesField = () => FORM()?.querySelector("[data-schedule-times]");
  const passesError = () => {
    const id = passesField()?.getAttribute("aria-describedby");
    return id ? document.getElementById(id)?.textContent : null;
  };
  /** The refusal of Comfort beside Morning, as the code words it. */
  const MIX = intervalPassMixIssue(scheduled({ passId: COMFORT.id }, { passId: MORNING.id }), [
    comfort,
  ])?.message;

  const startAdding = async (name = "Morphine") => {
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), name);
    await userEvent.click(await scheduleType("scheduled"));
    await userEvent.click(await found(() => passBox(COMFORT.id)));
  };
  const MORPHINE = "SELECT id, schedule FROM medication WHERE name = 'Morphine'";

  test("its label reads its rhythm, a clock one its time; with Morning it's refused at Med times and saves nothing; alone it saves", async () => {
    const device = await openWith(LIST);
    await startAdding();
    expect(label(COMFORT.id)).toContain(passTimingText(TIMING) ?? "no timing");
    expect(label(MORNING.id)).toContain(clockText("08:00", activeWords()));
    await userEvent.click(passBox(MORNING.id));
    await showFormTab("Details");
    await userEvent.click(submit());
    await expect.poll(() => openFormTab()).toBe("Essentials");
    expect(MIX).toBeTruthy();
    await expect.poll(passesError).toBe(MIX);
    await expect.poll(() => passesField()?.contains(document.activeElement)).toBe(true);
    expect(await device.query(MORPHINE)).toEqual([]);

    await userEvent.click(passBox(MORNING.id));
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(MORPHINE);
    expect(JSON.parse(row?.schedule ?? "null")).toEqual(scheduled({ passId: COMFORT.id }));
  });

  test("an edit that puts it beside a stored time is refused and saves nothing", async () => {
    const med = stored("Morphine", { passId: MORNING.id });
    const device = await openWith(editUrl(med.id), med);
    await found(() => FORM() && passBox(MORNING.id));
    await userEvent.click(passBox(COMFORT.id));
    await userEvent.click(submit());
    await expect.poll(passesError).toBe(MIX);
    expect(await storedSchedule(device, med.id)).toEqual(scheduled({ passId: MORNING.id }));
  });

  test("a medication already mixed, its slots stored in another order, saves a rename and a changed amount", async () => {
    const med = stored("Morphine", { time: "21:00" }, { passId: COMFORT.id }, { passId: MORNING.id });
    const device = await openWith(editUrl(med.id), med);
    await userEvent.fill(await found(() => field("name")), "Hydromorphone");
    await userEvent.fill(await found(() => passAmount(MORNING.id)), "50 mg");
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

  test("deleted while the form was open, it leaves the medication its own rule, its amount kept; or another time chosen instead is the schedule", async () => {
    const device = await openWith(LIST);
    await startAdding();
    await userEvent.fill(await found(() => passAmount(COMFORT.id)), "5 mg");
    expect((await removePass(device.db, COMFORT.id)).ok).toBe(true);
    await expect.poll(() => FORM()?.querySelector(`[data-pass-slot="${COMFORT.id}"]`)).toBeNull();
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(MORPHINE);
    expect(JSON.parse(row?.schedule ?? "null")).toEqual({ ...TIMING, amount: "5 mg" });

    // Comfort is back, and the list again, for the next one.
    await device.sync(COMFORT);
    await device.settle();
    await userEvent.click(await found(() => document.querySelector<HTMLAnchorElement>("main a")));
    await expect.poll(() => device.location()).toBe(LIST);
    await startAdding("Oxycodone");
    expect((await removePass(device.db, COMFORT.id)).ok).toBe(true);
    await device.settle();
    await userEvent.click(await found(() => passBox(MORNING.id)));
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [next] = await device.query<{ schedule: string }>(
      "SELECT schedule FROM medication WHERE name = 'Oxycodone'",
    );
    expect(JSON.parse(next?.schedule ?? "null")).toEqual(scheduled({ passId: MORNING.id }));
  });
});

describe("a clock Med time deleted while the form was open", () => {
  /** A new medication with Morning (5 mg) and Evening ticked, then Morning deleted elsewhere. */
  const startAndDeleteMorning = async (device: Awaited<ReturnType<typeof open>>, name = "Morphine") => {
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), name);
    await userEvent.click(await scheduleType("scheduled"));
    await userEvent.click(await found(() => passBox(MORNING.id)));
    await userEvent.fill(await found(() => passAmount(MORNING.id)), "5 mg");
    await userEvent.click(passBox(EVENING.id));
    expect((await removePass(device.db, MORNING.id)).ok).toBe(true);
    await device.settle();
  };
  const save = async (device: Awaited<ReturnType<typeof open>>, name: string) => {
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE name = ?", [
      name,
    ]);
    return sorted(row?.schedule ?? "null");
  };
  const slots = (...all: ScheduleSlot[]) => sorted(JSON.stringify({ type: "scheduled", slots: all }));
  test("beside another Med time it is saved as a time of its own, its amount kept; two times of one's own at the same time keep the form open as typed; one at its time saves beside it; unticked before saving, it is dropped", async () => {
    const device = await open(LIST);
    await startAndDeleteMorning(device);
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
    await userEvent.click(submit());
    await expect.poll(() => SHEET()).toBeNull();
    const [row] = await device.query<{ schedule: string }>(
      "SELECT schedule FROM medication WHERE name = 'Morphine'",
    );
    expect(sorted(row?.schedule ?? "null")).toEqual(
      slots({ passId: EVENING.id }, { time: "08:00", amount: "5 mg" }, { time: "14:00" }),
    );

    // Morning is back, and the list again, for the next one.
    await device.sync(MORNING);
    await device.settle();
    await userEvent.click(await found(() => document.querySelector<HTMLAnchorElement>("main a")));
    await expect.poll(() => device.location()).toBe(LIST);
    await startAndDeleteMorning(device, "Oxycodone");
    await userEvent.click(await found(() => passBox(MORNING.id)));
    expect(await save(device, "Oxycodone")).toEqual(slots({ passId: EVENING.id }));
  });
});

describe("a named time", () => {
  const FIVE = ["Dawn", "Brunch", "Lunch", "Dinner", "Bedtime"].map((name, index) =>
    medicationPass({ name, time: `0${index}:30`, sortOrder: index + 2 }),
  );
  const openSeven = () =>
    renderWithDevice({
      route: MEDICATION_ROUTES,
      url: LIST,
      role: "caretaker",
      fixtures: [RECIPIENT, MORNING, EVENING, ...FIVE],
    });
  const nameBoxes = () => [
    ...FORM()!.querySelectorAll<HTMLInputElement>('input[name="timeName"]:not([type="hidden"])'),
  ];
  const nameError = () =>
    (nameBoxes()[0]?.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .filter((id) => id.endsWith("-error"))
      .map((id) => document.getElementById(id)?.textContent)[0];
  const addTime = async (time: string) => {
    const index = times().length;
    await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
    await expect.poll(() => times().length).toBe(index + 1);
    await pickTime(() => times()[index], time);
  };
  const startAdding = async () => {
    await openAddMedication();
    await userEvent.fill(await found(() => field("name")), "Baclofen");
    await userEvent.click(await scheduleType("scheduled"));
    await found(() => passBox(MORNING.id));
  };
  type Opened = Awaited<ReturnType<typeof open>>;
  const passNamed = async (device: Opened, name: string) =>
    (
      await device.query<{ id: string; time: string }>(
        "SELECT id, time FROM medication_pass WHERE name = ? AND deleted_at IS NULL",
        [name],
      )
    )[0];
  const baclofen = async (device: Opened) =>
    (await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE name = 'Baclofen'"))[0]
      ?.schedule;

  test("saved, the med time goes up before the medication that names it, and the next medication's form offers it to tick; Undo of an edit that named a time puts the schedule back and leaves the med time", async () => {
    const device = await open(LIST);
    const before = (await device.queued()).length;
    await startAdding();
    await addTime("12:00");
    await userEvent.fill(await found(() => nameBoxes()[0]), "Noon");
    await userEvent.fill(await found(() => timeAmounts()[0]), "5 mg");
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await device.settle();
    const noon = (await passNamed(device, "Noon"))!;
    expect(noon.time).toBe("12:00");
    expect(JSON.parse((await baclofen(device)) ?? "null")).toEqual({
      type: "scheduled",
      slots: [{ passId: noon.id, amount: "5 mg" }],
    });
    expect((await device.queued()).slice(before).map((w) => `${w.op} ${w.type}`)).toEqual([
      "PUT medication_pass",
      "PUT medication",
      "PUT timeline_entry",
    ]);

    await userEvent.click(await found(() => document.querySelector<HTMLAnchorElement>("main a")));
    await expect.poll(() => device.location()).toBe(LIST);
    await openAddMedication();
    await userEvent.click(await scheduleType("scheduled"));
    expect((await found(() => passBox(noon.id))).checked).toBe(false);

    await userEvent.keyboard("{Escape}");
    await userEvent.click(await found(() => dialogButton("Discard"), { message: "Discard changes?" }));
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
    await userEvent.click(
      await found(() =>
        document.querySelector<HTMLElement>(`main li[data-medication-id="${METOPROLOL.id}"] a`),
      ),
    );
    await pageAction("Metoprolol", "Edit");
    const schedule = async () =>
      (await device.query<{ schedule: string }>(MEDICATION_SQL, [METOPROLOL.id]))[0]?.schedule ?? "null";
    const original = sorted(await schedule());
    await userEvent.fill(await found(() => FORM() && nameBoxes()[0]), "Siesta");
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    const siesta = (await passNamed(device, "Siesta"))!;
    expect(sorted(await schedule()).slots).toContainEqual({ passId: siesta.id, amount: "12.5 mg" });

    await userEvent.click(
      page
        .getByRole("alertdialog", { name: frame.text.saved.replace("{{name}}", "Metoprolol") })
        .getByRole("button", { name: common.text.kit.undo, exact: true }),
    );
    await expect.poll(async () => sorted(await schedule())).toEqual(original);
    expect(await passNamed(device, "Siesta")).toEqual(siesta);
  });

  test("a name the group has, and a ninth med time, are refused on Name, which takes focus; nothing is saved, the rest stays typed, and the box stays while it's cleared but not for a row added after it", async () => {
    const device = await openSeven();
    await startAdding();
    await addTime("12:00");
    await userEvent.fill(await found(() => timeAmounts()[0]), "5 mg");
    await userEvent.fill(await found(() => nameBoxes()[0]), "morning");
    await showFormTab("Details");
    await userEvent.click(submit());
    await expect.poll(nameError).toBeTruthy();
    const taken = nameError();
    await expect.poll(() => document.activeElement).toBe(nameBoxes()[0]);
    expect(openFormTab()).toBe("Essentials");

    await userEvent.fill(await found(() => nameBoxes()[0]), "Noon");
    // Another device's med time arrives: the group is full.
    expect(await createPass(device.db, TEST_GROUP.id, { name: "Teatime", time: "16:00" })).toMatchObject({
      ok: true,
    });
    await device.settle();
    await userEvent.click(submit());
    await expect.poll(() => nameError() !== taken && !!nameError()).toBe(true);
    await expect.poll(() => document.activeElement).toBe(nameBoxes()[0]);
    expect(await passNamed(device, "Noon")).toBeUndefined();
    expect(await baclofen(device)).toBeUndefined();
    expect(field("name")?.value).toBe("Baclofen");
    expect(times()[0]?.value).toBe("12:00");
    expect(timeAmounts()[0]?.value).toBe("5 mg");

    await userEvent.fill(await found(() => nameBoxes()[0]), "");
    expect(document.activeElement).toBe(nameBoxes()[0]);
    // A row added in a removed one's place has no box in the full group.
    await userEvent.click(await found(() => FORM()?.querySelector("[data-time-line] button")));
    await expect.poll(() => times().length).toBe(0);
    await addTime("12:00");
    expect(nameBoxes()).toHaveLength(0);
  });

  test("with seven med times, naming one row takes the Name box from the other, whose own time and amount still save", async () => {
    const device = await openSeven();
    await startAdding();
    await addTime("10:00");
    await addTime("12:00");
    await userEvent.fill(await found(() => timeAmounts()[0]), "5 mg");
    expect(nameBoxes()).toHaveLength(2);
    await userEvent.fill(await found(() => nameBoxes()[1]), "Noon");
    await expect.poll(() => nameBoxes().map((box) => box.value)).toEqual(["Noon"]);
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    const noon = (await passNamed(device, "Noon"))!;
    expect(noon.time).toBe("12:00");
    expect(sorted((await baclofen(device)) ?? "null")).toEqual(
      sorted(
        JSON.stringify({
          type: "scheduled",
          slots: [{ passId: noon.id }, { time: "10:00", amount: "5 mg" }],
        }),
      ),
    );
  });
});
