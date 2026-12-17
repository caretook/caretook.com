import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../../test/found";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, medicationPass } from "../../../../../../test/fixtures";
import { EVENING, MEDICATION_ROUTES, menuItem, MORNING, PASSES } from "../medicationWorld";
import { frame, medicationPages } from "@caretook/data/i18n";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { textOf } from "~/lib/i18n/text";

// A Med time's edit sheet lists its medications: a writer takes one out
// (Undo puts it back) and puts another in, and the save rewrites each one's
// schedule with a change entry each; a refused one (a medication with other
// times into an as-needed Med time) says why and writes nothing. A viewer
// gets no add or remove. A save is all or nothing: a refused Med time change
// takes no medication out, and its Undo puts the Med time and every schedule
// it rewrote back. The rewrite rules are editPass's.

const t = textOf(medicationPages);
const savedAs = (name: string) => textOf(frame)("saved", { name });

afterEach(() => clearRecentActions());

const LISINOPRIL = fx.medication({
  name: "Lisinopril",
  strength: "10 mg",
  schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
});
const METFORMIN = fx.medication({
  name: "Metformin",
  strength: "500 mg",
  schedule: { type: "scheduled", slots: [{ passId: MORNING.id }, { passId: EVENING.id }] },
});
const ASPIRIN_SCHEDULE = { type: "scheduled", slots: [{ passId: EVENING.id, amount: "1 tablet" }] } as const;
const ASPIRIN = fx.medication({
  name: "Aspirin",
  strength: "81 mg",
  schedule: { type: "scheduled", slots: [...ASPIRIN_SCHEDULE.slots] },
});
const KIT = medicationPass({
  name: "Kit",
  time: "09:00",
  timing: JSON.stringify({ type: "asNeeded" }),
  sortOrder: 2,
});

const open = (role: "caretaker" | "viewer" = "caretaker") =>
  renderWithDevice({
    route: MEDICATION_ROUTES,
    url: PASSES,
    role,
    fixtures: [MORNING, EVENING, KIT, LISINOPRIL, METFORMIN, ASPIRIN],
  });
type Device = Awaited<ReturnType<typeof open>>;

const FORM = () => document.querySelector<HTMLFormElement>("[role=dialog] [data-pass-form]");
const FIELD = () => FORM()?.querySelector<HTMLElement>("[data-pass-medications-field]") ?? null;
const chips = () =>
  [...(FIELD()?.querySelectorAll("li[data-chip]") ?? [])].map((li) => li.textContent?.trim() ?? "");
const removeButton = (label: string) =>
  FIELD()?.querySelector<HTMLButtonElement>(`li[data-chip] button[aria-label="Remove ${label}"]`);
const option = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.firstElementChild?.textContent === label,
  );

const edit = async (pass: string) => {
  await userEvent.click(
    await found(() => document.querySelector(`main button[aria-label="Actions for ${pass}"]`)),
  );
  await userEvent.click(await found(() => menuItem("Edit")));
  await found(FIELD);
};
const add = async (label: string) => {
  await userEvent.click(await found(() => FIELD()?.querySelector('input[role="combobox"]')));
  await waitUntil(() => !!option(label), `the option ${label}`);
  await userEvent.click(await found(() => option(label)));
};
const rename = async (name: string) => {
  const input = await found(() => FORM()?.querySelector<HTMLInputElement>('input[name="name"]'));
  await userEvent.fill(input, name);
};
const save = async () => userEvent.click(await found(() => FORM()?.querySelector('button[type="submit"]')));

const scheduleOf = async (device: Device, id: string) =>
  JSON.parse(
    (await device.query<{ schedule: string }>("SELECT schedule FROM medication WHERE id = ?", [id]))[0]
      ?.schedule ?? "null",
  ) as unknown;
const passName = async (device: Device) =>
  (await device.query<{ name: string }>("SELECT name FROM medication_pass WHERE id = ?", [MORNING.id]))[0]
    ?.name;
const changesOf = async (device: Device, id: string) =>
  device.query<{ id: string }>(
    "SELECT id FROM timeline_entry WHERE kind = 'medicationChange' AND json_extract(details, '$.medicationId') = ?",
    [id],
  );

describe("a Med time's edit sheet", () => {
  test("lists its medications; a remove's Undo puts it back; a remove and an add save both schedules, a change entry each", async () => {
    const device = await open();
    await edit("Morning");
    expect(chips()).toEqual(["Lisinopril 10 mg", "Metformin 500 mg"]);

    await userEvent.click(await found(() => removeButton("Lisinopril 10 mg")));
    await expect.poll(chips).toEqual(["Metformin 500 mg"]);
    await userEvent.click(
      page
        .getByRole("alertdialog", {
          name: t("passes.removed", { name: "Lisinopril 10 mg", pass: "Morning" }),
        })
        .getByRole("button", { name: "Undo" }),
    );
    await expect.poll(chips).toEqual(["Lisinopril 10 mg", "Metformin 500 mg"]);

    await userEvent.click(await found(() => removeButton("Lisinopril 10 mg")));
    await add("Aspirin 81 mg");
    await expect.poll(chips).toEqual(["Metformin 500 mg", "Aspirin 81 mg"]);
    await save();
    await waitUntil(() => !FORM(), "the sheet to close");
    await device.settle();

    // Its only time gone, Lisinopril is as needed; Aspirin keeps its Evening amount.
    expect(await scheduleOf(device, LISINOPRIL.id)).toEqual({ type: "asNeeded" });
    const aspirin = (await scheduleOf(device, ASPIRIN.id)) as { type: string; slots: unknown[] };
    expect(aspirin.type).toBe("scheduled");
    // As stored: slots in the day's order.
    expect(aspirin.slots).toHaveLength(2);
    expect(aspirin.slots).toEqual(
      expect.arrayContaining([{ passId: EVENING.id, amount: "1 tablet" }, { passId: MORNING.id }]),
    );
    expect(await changesOf(device, LISINOPRIL.id)).toHaveLength(1);
    expect(await changesOf(device, ASPIRIN.id)).toHaveLength(1);
    expect(await changesOf(device, METFORMIN.id)).toHaveLength(0);
  });

  test("a medication with other times into an as-needed Med time is refused on the form, and nothing is written", async () => {
    const device = await open();
    await edit("Kit");
    expect(chips()).toEqual([]);
    await add("Aspirin 81 mg");
    await save();
    await found(() => FORM()?.querySelector("[role=alert]"));
    expect(FORM()).not.toBeNull();
    expect(await scheduleOf(device, ASPIRIN.id)).toEqual(ASPIRIN_SCHEDULE);
    expect(await changesOf(device, ASPIRIN.id)).toHaveLength(0);
  });

  test("a remove saved with a Med time change that's refused leaves the medication in, with no change entry", async () => {
    const device = await open();
    await edit("Morning");
    await userEvent.click(await found(() => removeButton("Lisinopril 10 mg")));
    await expect.poll(chips).toEqual(["Metformin 500 mg"]);
    // Taken by the other Med time.
    await rename("Evening");
    await save();
    await found(() => FORM()?.querySelector('input[name="name"][aria-invalid="true"]'));
    await device.settle();
    expect(await scheduleOf(device, LISINOPRIL.id)).toEqual({
      type: "scheduled",
      slots: [{ passId: MORNING.id }],
    });
    expect(await changesOf(device, LISINOPRIL.id)).toHaveLength(0);
    expect(await passName(device)).toBe("Morning");
  });

  test("Undo after a save with a remove, an add and a rename puts the Med time and both schedules back", async () => {
    const device = await open();
    await edit("Morning");
    await userEvent.click(await found(() => removeButton("Lisinopril 10 mg")));
    await add("Aspirin 81 mg");
    await rename("Breakfast");
    await save();
    await waitUntil(() => !FORM(), "the sheet to close");
    await device.settle();
    expect(await scheduleOf(device, LISINOPRIL.id)).toEqual({ type: "asNeeded" });
    expect(await passName(device)).toBe("Breakfast");

    await userEvent.click(
      page.getByRole("alertdialog", { name: savedAs("Breakfast") }).getByRole("button", { name: "Undo" }),
    );
    await expect.poll(() => passName(device)).toBe("Morning");
    await device.settle();
    expect(await scheduleOf(device, LISINOPRIL.id)).toEqual({
      type: "scheduled",
      slots: [{ passId: MORNING.id }],
    });
    expect(await scheduleOf(device, ASPIRIN.id)).toEqual(ASPIRIN_SCHEDULE);
  });

  test("a viewer gets no add or remove", async () => {
    await open("viewer");
    await found(() => document.querySelector("main [data-pass-medication]"));
    expect(document.querySelector('main button[aria-label^="Actions for"]')).toBeNull();
    expect(document.querySelector('input[role="combobox"], li[data-chip] button')).toBeNull();
  });
});
