import type { MedicationIngredients } from "@caretook/data/schema";

import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { fromLocalTimestamp } from "~/lib/timeline/timeline.sync";
import { renderWithDevice } from "../../../../../../test/device";
import { condition, fx, medicationCondition } from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import { pickTime } from "../../../../../../test/timeSelect";
import {
  CHANGES_SQL,
  EVENING,
  field,
  FORM,
  GROUP,
  LISINOPRIL,
  LIST,
  MEDICATION_ROUTES,
  MEDICATION_SQL,
  menuItem,
  MORNING,
  PASSES,
  SHEET,
  submit,
  world,
} from "../medicationWorld";
import {
  FORM as PERIOD_FORM,
  PERIOD_ROUTES,
  PERIODS_URL,
  REHAB,
  submit as periodSubmit,
  track,
} from "../../periods/periodWorld";

// An edit's Undo on a medication, a Med time and a care period (`recordEdit`
// after each sheet's save): "Saved: <name>" with Undo, which writes back the
// fields the save changed through the same save. A medication's Undo is an
// ordinary edit, so it writes its own change entry beside the edit's. A save
// that changes nothing records nothing (with conditions linked: the plain
// case is the same save). Every name is made up.

const UNDO = common.text.kit.undo;
const savedAs = (name: string) => frame.text.saved.replace("{{name}}", name);
const toast = (message: string) => page.getByRole("alertdialog", { name: message });
const undo = (message: string) => toast(message).getByRole("button", { name: UNDO, exact: true });
const labels = () => recentActions(GROUP).map((a) => a.label);

afterEach(() => clearRecentActions());

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

const openMedication = async () => {
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/${LISINOPRIL.id}/edit`,
    role: "caretaker",
    fixtures: world(),
  });
  await found(() => field("strength"));
  return device;
};

const medication = async (device: Device) => {
  const [row] = await device.query<{ strength: string; schedule: string }>(MEDICATION_SQL, [LISINOPRIL.id]);
  return { strength: row?.strength, schedule: JSON.parse(row?.schedule ?? "null") as unknown };
};
const changes = async (device: Device) =>
  (await device.query<{ change: string }>(CHANGES_SQL, [LISINOPRIL.id])).map((c) => c.change);

describe("a medication's edit Undo", () => {
  test("Saved: <name>; Undo puts the old strength and schedule back, with a change entry of its own", async () => {
    const device = await openMedication();
    const original = await medication(device);
    const history = await changes(device);
    await userEvent.fill(await found(() => field("strength")), "20 mg");
    await userEvent.click(
      await found(() =>
        FORM()?.querySelector<HTMLInputElement>(`[data-pass-slot="${EVENING.id}"] input[type="checkbox"]`),
      ),
    );
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();

    await expect.element(undo(savedAs("Lisinopril"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Lisinopril")]);
    const edited = await medication(device);
    expect(edited.strength).toBe("20 mg");
    // Stored pass slots are sorted by pass id (the schema's order), and fixture ids are random.
    expect(edited.schedule).toEqual({
      type: "scheduled",
      slots: expect.arrayContaining([{ passId: MORNING.id }, { passId: EVENING.id }]) as unknown,
    });
    expect((edited.schedule as { slots: unknown[] }).slots).toHaveLength(2);
    expect(await changes(device)).toEqual([...history, "changed"]);

    await userEvent.click(undo(savedAs("Lisinopril")));
    await expect.poll(() => medication(device)).toEqual(original);
    expect(await changes(device)).toEqual([...history, "changed", "changed"]);
    expect(labels()).toEqual([]);
  });
});

describe("a medication's edit Undo of its ingredients", () => {
  test("puts the earlier lines back", async () => {
    const lines = [{ name: "zinc", strength: "11 mg" }, { name: "iron" }];
    const multi = fx.medication({ name: "Daily Multi", ingredients: { per: "1 tablet", lines } });
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/${multi.id}/edit`,
      role: "caretaker",
      fixtures: [world(), multi],
    });
    const stored = async () =>
      JSON.parse(
        (
          await device.query<{ ingredients: string }>("SELECT ingredients FROM medication WHERE id = ?", [
            multi.id,
          ])
        )[0]?.ingredients ?? "null",
      ) as unknown;
    await userEvent.click(
      await found(() => FORM()?.querySelector<HTMLElement>('button[aria-label="Remove iron"]')),
    );
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await expect.poll(stored).toEqual({ per: "1 tablet", lines: [lines[0]] });
    await userEvent.click(undo(savedAs("Daily Multi")));
    await expect.poll(stored).toEqual({ per: "1 tablet", lines });
  });
});

describe("a medication's edit of its dose, then of one ingredient's strength", () => {
  test("leaves every ingredient's name as it was stored, two that differ only in case too", async () => {
    const lines = [
      { name: "zinc", strength: "9 mg" },
      { name: "Zinc", strength: "2 mg" },
    ];
    const multi = fx.medication({ name: "Daily Multi", ingredients: { per: "1 tablet", lines } });
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/${multi.id}/edit`,
      role: "caretaker",
      fixtures: [world(), multi],
    });
    const stored = async () => {
      const [row] = await device.query<{ dose: string; ingredients: string }>(
        "SELECT dose, ingredients FROM medication WHERE id = ?",
        [multi.id],
      );
      return { dose: row?.dose, ingredients: JSON.parse(row?.ingredients ?? "null") as unknown };
    };
    const save = async (change: () => Promise<void>) => {
      await change();
      await userEvent.click(submit());
      await expect.poll(SHEET).toBeNull();
    };
    await save(async () => userEvent.fill(await found(() => field("dose")), "2 tablets"));
    await expect.poll(stored).toEqual({ dose: "2 tablets", ingredients: { per: "1 tablet", lines } });

    // Another device spells one another way while the form is open on its dose: that stays.
    await userEvent.click(page.getByRole("link", { name: /^Daily Multi/ }));
    const reopen = async () => {
      await userEvent.click(page.getByRole("button", { name: /^Actions/ }));
      await userEvent.click(await found(() => menuItem("Edit")));
    };
    await reopen();
    const as = (dose: string, ingredients: MedicationIngredients) =>
      fx.medication({ id: multi.id, name: "Daily Multi", dose, ingredients });
    const synced = { per: "1 tablet", lines: [{ name: "ZINC", strength: "9 mg" }, lines[1]!] };
    await save(async () => {
      await userEvent.fill(await found(() => field("dose")), "3 tablets");
      await device.sync(as("2 tablets", synced));
    });
    await expect.poll(stored).toEqual({ dose: "3 tablets", ingredients: synced });
    await device.sync(as("3 tablets", { per: "1 tablet", lines }));

    // Both now say the same but for their case: neither takes the other's.
    await reopen();
    await save(async () => userEvent.fill(await found(() => field("ingredientStrength")), "2 mg"));
    await expect.poll(stored).toEqual({
      dose: "3 tablets",
      ingredients: { per: "1 tablet", lines: [{ name: "zinc", strength: "2 mg" }, lines[1]] },
    });
  });
});

describe("a medication's edit Undo of two saves, a strength then an ingredient", () => {
  test("goes back to the strength before the first", async () => {
    const device = await openMedication();
    const original = await medication(device);
    await userEvent.fill(await found(() => field("strength")), "20 mg");
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await expect.element(undo(savedAs("Lisinopril"))).toBeVisible();

    await userEvent.click(page.getByRole("link", { name: /^Lisinopril 20 mg/ }));
    await userEvent.click(page.getByRole("button", { name: /^Actions/ }));
    await userEvent.click(await found(() => menuItem("Edit")));
    await userEvent.click(await found(() => FORM()?.querySelector<HTMLElement>("[data-add-ingredient]")));
    await userEvent.fill(await found(() => field("ingredientName")), "lisinopril");
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await userEvent.click(undo(savedAs("Lisinopril")));
    await expect.poll(() => medication(device)).toEqual(original);
  });
});

describe("a medication's edit Undo of what it's for", () => {
  const HBP = condition({ name: "High blood pressure", sinceYear: 2012 });
  const GLAUCOMA = condition({ name: "Glaucoma", sinceYear: 2019 });
  const fixtures = () => [...world(), HBP, GLAUCOMA, medicationCondition(LISINOPRIL.id, HBP.id)];
  const open = async () => {
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/${LISINOPRIL.id}/edit`,
      role: "caretaker",
      fixtures: fixtures(),
    });
    await found(() => field("strength"));
    await waitUntil(() => chips().length > 0, "the For chips");
    return device;
  };
  const picker = () => FORM()?.querySelector<HTMLElement>("[data-conditions-picker]") ?? null;
  const chips = () =>
    [...(picker()?.querySelectorAll("li[data-chip]") ?? [])].map((li) => li.textContent?.trim() ?? "");
  const remove = async (name: string) =>
    userEvent.click(
      await found(() => picker()?.querySelector<HTMLElement>(`button[aria-label="Remove ${name}"]`)),
    );
  const linked = async (device: Device) =>
    (
      await device.query<{ name: string }>(
        `SELECT c.name FROM medication_condition mc JOIN recipient_condition c ON c.id = mc.condition_id
         WHERE mc.medication_id = ? ORDER BY c.name`,
        [LISINOPRIL.id],
      )
    ).map((r) => r.name);

  test("a save that removes a condition and changes the strength is one Undo for both", async () => {
    const device = await open();
    const original = await medication(device);
    await remove("High blood pressure");
    await expect.poll(chips).toEqual([]);
    await userEvent.fill(await found(() => field("strength")), "20 mg");
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await expect.poll(() => linked(device)).toEqual([]);
    expect((await medication(device)).strength).toBe("20 mg");

    await expect.element(undo(savedAs("Lisinopril"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Lisinopril")]);
    await userEvent.click(undo(savedAs("Lisinopril")));
    await expect.poll(() => linked(device)).toEqual(["High blood pressure"]);
    await expect.poll(() => medication(device)).toEqual(original);
    expect(labels()).toEqual([]);
  });

  test("a save that changes nothing, with conditions linked, records nothing", async () => {
    const device = await open();
    const queued = (await device.queued()).length;
    await userEvent.click(submit());
    await expect.poll(SHEET).toBeNull();
    await device.settle();
    expect(labels()).toEqual([]);
    expect(document.querySelector("[role=alertdialog]")).toBeNull();
    expect((await device.queued()).length).toBe(queued);
  });
});

describe("a Med time's edit Undo", () => {
  const passRow = () =>
    [...document.querySelectorAll<HTMLElement>("main [data-passes] > li")].find(
      (li) => li.querySelector("[data-pass-name]")?.textContent === "Morning",
    );
  const shownTime = () => passRow()?.querySelector<HTMLTimeElement>("[data-pass-time]")?.dateTime;
  const passForm = () => document.querySelector<HTMLFormElement>("[role=dialog] [data-pass-form]");

  test("a retime's Undo puts the time back, and its medications with it", async () => {
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: PASSES,
      role: "caretaker",
      fixtures: world(),
    });
    await userEvent.click(
      await found(() => passRow()?.querySelector('button[aria-label="Actions for Morning"]')),
    );
    await userEvent.click(await found(() => menuItem("Edit")));
    await pickTime(() => passForm()!.querySelector<HTMLInputElement>('[name="time"]')!, "08:30");
    await userEvent.click(await found(() => passForm()?.querySelector('button[type="submit"]')));
    await expect.poll(shownTime).toBe("08:30");

    await expect.element(undo(savedAs("Morning"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Morning")]);
    await userEvent.click(undo(savedAs("Morning")));
    await expect.poll(shownTime).toBe("08:00");
    expect(
      await device.query<{ time: string }>("SELECT time FROM medication_pass WHERE id = ?", [MORNING.id]),
    ).toEqual([{ time: "08:00" }]);
    expect(labels()).toEqual([]);
  });
});

describe("a care period's edit Undo", () => {
  test("a start date's edit and Undo", async () => {
    const device = await renderWithDevice({
      route: PERIOD_ROUTES,
      url: `${PERIODS_URL}/${REHAB.id}/edit`,
      fixtures: track(),
    });
    const startedAt = async () => {
      const [row] = await device.query<{ started_at: string }>(
        "SELECT started_at FROM care_period WHERE id = ?",
        [REHAB.id],
      );
      return row ? fromLocalTimestamp(row.started_at) : null;
    };
    const original = await startedAt();
    // A day earlier: still after the period before it.
    await userEvent.click(
      await found(() => PERIOD_FORM()?.querySelector('[data-period-start] [data-type="day"]')),
    );
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.click(periodSubmit());
    await expect.poll(() => document.querySelector("[role=dialog]")).toBeNull();

    const name = savedAs("Rehab · Oak Hills Rehab");
    await expect.element(undo(name)).toBeVisible();
    await expect
      .poll(async () => Date.parse((await startedAt()) ?? ""))
      .toBeLessThan(Date.parse(original ?? ""));

    await userEvent.click(undo(name));
    await expect.poll(startedAt).toBe(original);
    expect(labels()).toEqual([]);
  });
});
