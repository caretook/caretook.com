import type { LabResult } from "@caretook/data/schema";
import type { Device } from "../../../../../test/device";

import { common, entrySections, frame } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearToasts } from "~/components/ui";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { applyLanguage } from "~/lib/i18n/language";
import { renderWithDevice } from "../../../../../test/device";
import { fx, pgJson, TEST_GROUP } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import * as entryRoute from "./route";

// A report's values corrected, added and removed by hand, on its entry's page.
// How what's typed is read is labResultsForm.test.ts's. Every value is made up.

const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };
const path = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;
const { add, addAnother, addResults, editResults } = entrySections.text.labResults;

const HEMOGLOBIN: LabResult = { name: "Hemoglobin", value: 13.1, unit: "g/dL", low: 12, high: 16 };
const GRAVITY: LabResult = { name: "Specific gravity", value: 1.025 };
const TITLE = "Blood panel";
const TEXT = "Drawn before breakfast";
/** The same report each time, so a sync of it is another member's save. */
const REPORT = fx.labResults({ title: TITLE, text: TEXT });
const report = (...results: LabResult[]) =>
  fx.labResults({
    id: REPORT.id,
    title: TITLE,
    text: TEXT,
    details: results.length ? pgJson({ results }) : null,
  });

const SECTION = () => document.querySelector<HTMLElement>('main header [data-region="lab-results"]');
const OPEN = () => SECTION()?.querySelector<HTMLElement>("[data-edit-results]");
const FORM = () => document.querySelector<HTMLFormElement>("[data-results-form]");
const blocks = () => [...(FORM()?.querySelectorAll<HTMLElement>("[data-result-block]") ?? [])];
const field = (n: number, name: string) => () =>
  blocks()[n]?.querySelector<HTMLInputElement>(`input[name$=".${name}"]`);
const shown = () => [...(SECTION()?.querySelectorAll("li") ?? [])].map((li) => li.textContent);

const stored = async (device: Device) => {
  const [row] = await device.query<{ details: string | null }>(
    "SELECT details FROM timeline_entry WHERE id = ?",
    [REPORT.id],
  );
  return row?.details ? (JSON.parse(row.details) as { results: LabResult[] }).results : null;
};

const openSheet = async (...results: LabResult[]) => {
  const device = await renderWithDevice({
    route: ROUTE,
    url: path(REPORT.id),
    fixtures: [report(...results)],
  });
  await userEvent.click(await found(OPEN));
  await found(FORM);
  return device;
};
const fill = async (n: number, name: string, value: string) =>
  userEvent.fill(await found(field(n, name)), value);
const press = async (selector: string, n = 0) =>
  userEvent.click(await found(() => FORM()?.querySelectorAll<HTMLElement>(selector)[n]));
const submit = () => press('button[type="submit"]');
const save = async () => {
  await submit();
  await waitUntil(() => !FORM(), "the sheet, closed");
};
const undo = (title: string) =>
  page
    .getByRole("alertdialog", { name: frame.text.saved.replace("{{name}}", title) })
    .getByRole("button", { name: common.text.kit.undo, exact: true });

beforeEach(() => applyLanguage("en"));
afterEach(async () => {
  clearRecentActions();
  clearToasts();
  await applyLanguage("en");
});

describe("values by hand", () => {
  test("a corrected number shows, its Undo puts the old one back, and the text stays", async () => {
    const device = await openSheet(HEMOGLOBIN, GRAVITY);
    await fill(0, "result", "131");
    await save();
    await expect.poll(() => shown()[0]).toContain("131 g/dL");
    expect(await stored(device)).toEqual([{ ...HEMOGLOBIN, value: 131 }, GRAVITY]);
    await userEvent.click(undo(TITLE));
    await expect.poll(() => shown()[0]).toContain("13.1 g/dL");
    expect(await stored(device)).toEqual([HEMOGLOBIN, GRAVITY]);
    // Neither write touched the document.
    expect((await device.queued()).map((op) => op.type)).toEqual(["timeline_entry", "timeline_entry"]);
  });

  test("a picked test fills its name and an empty unit, a typed unit stays, and any other name saves", async () => {
    const device = await openSheet(HEMOGLOBIN);
    const pick = async (n: number, typed: string, name: string) => {
      await fill(n, "name", typed);
      await userEvent.click(page.getByRole("option", { name, exact: false }).first());
      await expect.poll(() => field(n, "name")()?.value).toBe(name);
    };
    const another = () => userEvent.click(page.getByRole("button", { name: addAnother }));
    await another();
    await pick(1, "potasio", "Potassium");
    await fill(1, "result", "4.1");
    await another();
    await fill(2, "unit", "mEq/L");
    await pick(2, "sodi", "Sodium");
    await fill(2, "result", "131");
    await another();
    await fill(3, "name", "Zorbium level");
    await fill(3, "result", "7");
    await save();
    expect(await stored(device)).toEqual([
      HEMOGLOBIN,
      { name: "Potassium", value: 4.1, unit: "mmol/L" },
      { name: "Sodium", value: 131, unit: "mEq/L" },
      { name: "Zorbium level", value: 7 },
    ]);
  });

  test("words, a range and a flag are added, a blank block is dropped, and the last one removed leaves the text", async () => {
    const device = await openSheet();
    expect(page.getByRole("dialog", { name: addResults }).query()).not.toBeNull();
    await fill(0, "name", "Urine nitrite");
    await fill(0, "result", "negative");
    await fill(0, "rangeText", "Negative");
    await press('input[type="radio"][value="abnormal"]');
    await userEvent.click(page.getByRole("button", { name: addAnother }));
    await expect.poll(() => document.activeElement).toBe(field(1, "name")());
    await save();
    await expect.poll(() => shown().length).toBe(1);
    expect(await stored(device)).toEqual([
      { name: "Urine nitrite", text: "negative", rangeText: "Negative", flag: "abnormal" },
    ]);

    await userEvent.click(page.getByRole("button", { name: editResults }));
    await press("[data-remove-result]");
    await save();
    await expect.poll(shown).toEqual([]);
    expect(await stored(device)).toBeNull();
    await expect.element(page.getByRole("button", { name: addResults })).toHaveTextContent(add);
    expect(document.querySelector(".ProseMirror")?.textContent).toContain(TEXT);
  });

  test("a draft's first value saves the entry with it", async () => {
    const device = await renderWithDevice({ route: ROUTE, url: path("new?kind=labResults") });
    await userEvent.click(await found(OPEN));
    await fill(0, "name", "Sodium");
    await fill(0, "result", "140");
    expect(await device.queued()).toEqual([]);
    await save();
    await expect.poll(shown).toEqual(["Sodium140"]);
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    const rows = await device.query<{ kind: string; details: string }>(
      "SELECT kind, details FROM timeline_entry",
    );
    expect(rows.map(({ kind, details }) => [kind, JSON.parse(details) as unknown])).toEqual([
      ["labResults", { results: [{ name: "Sodium", value: 140 }] }],
    ]);
  });

  test("a repeated name and an unclear number are refused on their fields, with what was typed kept", async () => {
    const device = await openSheet(HEMOGLOBIN, GRAVITY);
    await fill(1, "name", " hemoglobin ");
    await submit();
    await expect.poll(() => field(1, "name")()?.getAttribute("aria-invalid")).toBe("true");
    expect(field(0, "name")()?.getAttribute("aria-invalid")).not.toBe("true");
    expect(field(1, "name")()?.value).toBe(" hemoglobin ");
    await expect.poll(() => document.activeElement).toBe(field(1, "name")());

    await fill(1, "name", "Platelets");
    await fill(1, "result", "1,200");
    await submit();
    await expect.poll(() => field(1, "result")()?.getAttribute("aria-invalid")).toBe("true");
    expect(field(1, "result")()?.value).toBe("1,200");
    expect(await device.queued()).toEqual([]);
  });

  test("saved with nothing changed, it writes nothing", async () => {
    const device = await openSheet(HEMOGLOBIN, GRAVITY);
    expect(field(1, "result")()?.value).toBe("1.025");
    await save();
    await device.settle();
    expect(await device.queued()).toEqual([]);
  });
});

test("a title's Undo leaves the values another member saved since", async () => {
  const device = await renderWithDevice({
    route: ROUTE,
    url: path(REPORT.id),
    fixtures: [report(HEMOGLOBIN)],
  });
  await userEvent.fill(
    await found(() => document.querySelector<HTMLTextAreaElement>("main header textarea")),
    "Yearly panel",
  );
  await userEvent.tab();
  await expect.element(undo("Yearly panel")).toBeVisible();
  const theirs = { ...HEMOGLOBIN, value: 12.5 };
  await device.sync([
    fx.labResults({
      id: REPORT.id,
      title: "Yearly panel",
      text: TEXT,
      details: pgJson({ results: [theirs] }),
    }),
  ]);
  await userEvent.click(undo("Yearly panel"));
  await expect
    .poll(() => device.query("SELECT title FROM timeline_entry WHERE id = ?", [REPORT.id]))
    .toEqual([{ title: TITLE }]);
  expect(await stored(device)).toEqual([theirs]);
});

test("a viewer sees the values and no edit button", async () => {
  await renderWithDevice({
    route: ROUTE,
    url: path(REPORT.id),
    role: "viewer",
    fixtures: [report(HEMOGLOBIN)],
  });
  await waitUntil(() => shown().length === 1, "the value");
  expect(OPEN()).toBeNull();
});
