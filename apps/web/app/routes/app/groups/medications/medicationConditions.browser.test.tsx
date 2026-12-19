import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { at, condition, medicationCondition } from "../../../../../test/fixtures";
import { openProfile, PROFILE_URL } from "../profile/profileWorld";
import {
  AMOXICILLIN,
  ELM,
  EVENING,
  field,
  FORM,
  LARK,
  LATANOPROST,
  LISINOPRIL,
  LIST,
  MEDICATION_ROUTES,
  medicationUrl,
  medPage,
  METFORMIN,
  MORNING,
  option,
  SHEET,
  showFormTab,
  submit,
  plain,
} from "./medicationWorld";

// What a medication is for: the medication form's For
// field picks several of the recipient's conditions and keeps the free-text
// reason; the medication page says "For: …", each linking the condition's
// sheet; a condition's sheet lists its current medications; and a deleted
// condition disappears from all of them. Every write is local (the device is
// offline). What the server decides is medicationCondition.int.test.ts's and
// syncMedicationConditions.int.test.ts's; a link reaching another device is
// roundtrip's sync matrix (6b).

const HBP = condition({ name: "High blood pressure", sinceYear: 2012 });
const DIABETES = condition({ name: "Type 2 diabetes", sinceYear: 2016, sinceMonth: 3 });
const GLAUCOMA = condition({ name: "Glaucoma", sinceYear: 2019 });
const PNEUMONIA = condition({ name: "Pneumonia", status: "resolved", sinceYear: 2025 });
const GOUT = condition({ name: "Gout", deletedAt: at() });

/** Grandma June's medications (no recipient: the profile world has hers) and conditions. */
const FIXTURES = [
  MORNING,
  EVENING,
  LARK,
  ELM,
  LISINOPRIL,
  METFORMIN,
  LATANOPROST,
  AMOXICILLIN,
  HBP,
  DIABETES,
  GLAUCOMA,
  PNEUMONIA,
  GOUT,
  medicationCondition(METFORMIN.id, DIABETES.id),
  medicationCondition(METFORMIN.id, GOUT.id),
  medicationCondition(LISINOPRIL.id, HBP.id),
  // Stopped: not a current medication for it.
  medicationCondition(AMOXICILLIN.id, PNEUMONIA.id),
];

const open = (url: string, fixtures = FIXTURES) =>
  openProfile({ role: "caretaker", connected: false, url, routes: MEDICATION_ROUTES, fixtures });

const conditionUrl = (id: string) => `${PROFILE_URL}/conditions/${id}`;
const editUrl = (id: string) => `${LIST}/${id}/edit`;
const picker = () => FORM()?.querySelector<HTMLElement>("[data-conditions-picker]") ?? null;
const chips = () =>
  [...(picker()?.querySelectorAll("li[data-chip]") ?? [])].map((li) => li.textContent?.trim() ?? "");
const pickerInput = () => picker()?.querySelector<HTMLInputElement>('input[role="combobox"]') ?? null;
const options = () =>
  [...document.querySelectorAll<HTMLElement>('[role="option"]')].map(
    (o) => o.firstElementChild?.textContent ?? "",
  );
const pickCondition = async (name: string) => {
  // The list opens on focus (unless it's open already).
  if (!option(name)) await userEvent.click(await found(pickerInput));
  await waitUntil(() => !!option(name), `the option ${name}`);
  await userEvent.click(await found(() => option(name)));
};
/** The medication page's For row: each condition's name and where it links. */
const forRow = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-detail=for] a[data-medication-condition]")].map(
    (a) => [a.textContent?.trim(), a.getAttribute("href")],
  );
const linksOf = async (device: Awaited<ReturnType<typeof open>>, medicationId: string) =>
  (
    await device.query<{ name: string }>(
      "SELECT c.name FROM medication_condition mc JOIN recipient_condition c ON c.id = mc.condition_id WHERE mc.medication_id = ? ORDER BY c.name",
      [medicationId],
    )
  ).map((r) => r.name);
const sheetMedications = () =>
  [...(SHEET()?.querySelectorAll("[data-condition-medications] a[data-condition-medication]") ?? [])].map(
    (a) => [plain(a), a.getAttribute("href")],
  );

describe("the medication page", () => {
  test("says what it's for, each condition a link to its sheet, Done comes back; a condition deleted on another device leaves the page; a medication for nothing has no For row", async () => {
    const device = await open(medicationUrl(METFORMIN.id));
    await waitUntil(() => forRow().length > 0, "the For row");
    // The deleted condition's link isn't shown.
    expect(forRow()).toEqual([["Type 2 diabetes", conditionUrl(DIABETES.id)]]);
    expect(medPage().rows.reason).toBe("Type 2 diabetes");

    await userEvent.click(getByCss("main [data-detail=for] a"));
    await expect.poll(device.location).toBe(conditionUrl(DIABETES.id));
    await userEvent.click(await found(() => SHEET()?.querySelector("[data-condition-done]")));
    await expect.poll(device.location).toBe(medicationUrl(METFORMIN.id));
    await waitUntil(() => forRow().length > 0, "the For row");

    // A condition deleted on another device leaves the page.
    await device.sync(
      condition({ id: DIABETES.id, name: "Type 2 diabetes", sinceYear: 2016, deletedAt: at() }),
    );
    await device.settle();
    await expect.poll(() => document.querySelector<HTMLElement>("main [data-detail=for]")).toBeNull();

    // A medication for nothing has no For row.
    await device.screen.unmount();
    await open(medicationUrl(LATANOPROST.id));
    await waitUntil(
      () => !!document.querySelector<HTMLElement>("main [data-detail=schedule]"),
      "the details",
    );
    expect(document.querySelector<HTMLElement>("main [data-detail=for]")).toBeNull();
  });

  test("a wrapped condition keeps its comma on its last word's line, and the last has none (B-2879)", async () => {
    const long = condition({
      name: "Chronic obstructive pulmonary disease with frequent nighttime flare-ups",
    });
    await open(medicationUrl(METFORMIN.id), [...FIXTURES, long, medicationCondition(METFORMIN.id, long.id)]);
    await waitUntil(() => forRow().length === 2, "both conditions");
    const links = [...document.querySelectorAll<HTMLElement>("main [data-detail=for] a")];
    expect(links.map((a) => !!a.querySelector("[data-comma]"))).toEqual([true, false]);
    // Nothing between the links but a space: no comma there to wrap alone.
    expect(document.querySelector("main [data-detail=for] dd")?.textContent).not.toContain(",");
    const comma = links[0]!.querySelector<HTMLElement>("[data-comma]")!;
    const lines = [...comma.previousElementSibling!.getClientRects()];
    expect(lines.length).toBeGreaterThan(1);
    const mark = comma.getBoundingClientRect();
    expect(mark.width).toBeGreaterThan(0);
    expect(mark.top).toBeCloseTo(lines.at(-1)!.top, 0);
    expect(mark.left).toBeCloseTo(lines.at(-1)!.right, 0);
  });
});

describe("the For field", () => {
  test("editing shows what it's for, offers the other active conditions, and saves several, keeping the reason", async () => {
    const device = await open(editUrl(METFORMIN.id));
    await waitUntil(() => chips().length > 0, "the For chips");
    expect(chips()).toEqual(["Type 2 diabetes"]);
    // The For field is on the Details tab.
    await showFormTab("Details");
    await userEvent.click(await found(pickerInput));
    // Active ones not chosen, most recent since first; no resolved or deleted one.
    await waitUntil(() => options().length > 0, "the options");
    expect(options()).toEqual(["Glaucoma", "High blood pressure"]);

    await pickCondition("High blood pressure");
    await pickCondition("Glaucoma");
    await expect.poll(chips).toEqual(["Type 2 diabetes", "High blood pressure", "Glaucoma"]);
    // Remove one again.
    await userEvent.click(
      await found(() => picker()?.querySelector<HTMLElement>('button[aria-label="Remove Glaucoma"]')),
    );
    await expect.poll(chips).toEqual(["Type 2 diabetes", "High blood pressure"]);
    expect(field("reason")?.value).toBe("Type 2 diabetes");

    const before = (await device.queued()).length;
    await userEvent.click(submit());
    await expect.poll(() => !SHEET()).toBe(true);
    await device.settle();
    expect(await linksOf(device, METFORMIN.id)).toEqual(["Gout", "High blood pressure", "Type 2 diabetes"]);
    const queued = (await device.queued()).slice(before).map((w) => `${w.op} ${w.type}`);
    expect(queued.filter((w) => w.endsWith("medication_condition"))).toEqual(["PUT medication_condition"]);
  });

  test("dropping every condition unlinks them, and the page's For row goes", async () => {
    const device = await open(editUrl(LISINOPRIL.id));
    await waitUntil(() => chips().length > 0, "the For chips");
    await showFormTab("Details");
    await userEvent.click(
      await found(() =>
        picker()?.querySelector<HTMLElement>('button[aria-label="Remove High blood pressure"]'),
      ),
    );
    await userEvent.click(submit());
    await expect.poll(() => !SHEET()).toBe(true);
    await device.settle();
    expect(await linksOf(device, LISINOPRIL.id)).toEqual([]);
    expect((await device.queued()).map((w) => `${w.op} ${w.type}`)).toContain("DELETE medication_condition");
  });

  test("a resolved condition stays on a medication already for it", async () => {
    await open(editUrl(AMOXICILLIN.id));
    await waitUntil(() => chips().length > 0, "the For chips");
    expect(chips()).toEqual(["Pneumonia"]);
  });

  test("adding a medication saves it with its conditions, the links queued after it; a resolved condition isn't offered to another medication", async () => {
    const device = await open(`${LIST}/new`);
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.fill(await found(() => field("name")), "Amlodipine");
    await showFormTab("Details");
    await userEvent.fill(await found(() => field("reason")), "Swelling too");
    await userEvent.click(await found(pickerInput));
    await waitUntil(() => options().length > 0, "the options");
    expect(options()).toEqual(["Glaucoma", "Type 2 diabetes", "High blood pressure"]);
    await pickCondition("High blood pressure");
    await pickCondition("Glaucoma");
    const before = (await device.queued()).length;
    await userEvent.click(submit());
    await expect
      .poll(() => device.query("SELECT id FROM medication WHERE name = 'Amlodipine'"))
      .toHaveLength(1);
    const [made] = await device.query<{ id: string; reason: string }>(
      "SELECT id, reason FROM medication WHERE name = 'Amlodipine'",
    );
    // The save opens its page in the sheet's place.
    await expect.poll(() => !SHEET() && device.location()).toBe(medicationUrl(made!.id));
    await device.settle();
    expect(made?.reason).toBe("Swelling too");
    expect(await linksOf(device, made?.id ?? "")).toEqual(["Glaucoma", "High blood pressure"]);
    const queued = (await device.queued()).slice(before).map((w) => `${w.op} ${w.type}`);
    expect(queued).toEqual([
      "PUT medication",
      "PUT timeline_entry",
      "PUT medication_condition",
      "PUT medication_condition",
    ]);
  });
});

describe("the condition's sheet", () => {
  test("lists its current medications, each a link to its page, but not a stopped one", async () => {
    const device = await open(conditionUrl(DIABETES.id));
    await waitUntil(() => sheetMedications().length > 0, "the medications");
    expect(sheetMedications()).toEqual([["Metformin 500 mg", medicationUrl(METFORMIN.id)]]);
    await userEvent.click(
      await found(() => SHEET()?.querySelector<HTMLElement>("a[data-condition-medication]")),
    );
    await expect.poll(device.location).toBe(medicationUrl(METFORMIN.id));

    // A stopped medication isn't listed, so none means no section.
    await device.screen.unmount();
    await open(conditionUrl(PNEUMONIA.id));
    await waitUntil(() => !!SHEET()?.querySelector("[data-condition-view]"), "the sheet");
    expect(SHEET()?.querySelector("[data-condition-medications]")).toBeNull();
  });
});

describe("a deleted condition or medication", () => {
  test("a medication deleted on another device leaves the condition's sheet", async () => {
    const device = await open(conditionUrl(HBP.id));
    await waitUntil(() => sheetMedications().length > 0, "the medications");
    await device.sync({ ...LISINOPRIL, row: { ...LISINOPRIL.row, deleted_at: at() } });
    await device.settle();
    await expect.poll(() => SHEET()?.querySelector("[data-condition-medications]") ?? null).toBeNull();
  });
});
