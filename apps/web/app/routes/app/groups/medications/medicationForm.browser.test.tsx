import type { DeviceRoute, RouteModule } from "../../../../../test/device";
import type { ActionResult } from "~/lib/core/api";

import { useLayoutEffect } from "react";
import { PowerSyncDatabase } from "@powersync/web";
import { useLocation, useNavigate } from "react-router";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { blankPart, clearDay, dayError, dayPart, postedDay, typeDay } from "../../../../../test/dayField";
import { getByCss } from "../../../../../test/locators";
import { renderWithDevice } from "../../../../../test/device";
import {
  allergy,
  at,
  condition,
  fx,
  recipientHome,
  TEST_GROUP,
  TEST_TIME_ZONE,
} from "../../../../../test/fixtures";
import {
  ACETAMINOPHEN,
  CHANGES_SQL,
  CLOCK,
  daysAgo,
  dialogButton,
  DOSES_SQL,
  type DoseRow,
  errorOf,
  field,
  FORM,
  formTab,
  formTabMarker,
  openFormTab,
  historyTexts,
  LARK,
  LISINOPRIL,
  LIST,
  listNames,
  MEDICATION_ROUTES,
  MEDICATION_SQL,
  medicationUrl,
  OPEN_DIALOG,
  pageAction,
  pickerChip,
  pickProvider,
  plain,
  SEEDED_CURRENT,
  SHEET,
  showFormTab,
  submit,
  times,
  world,
  openAddMedication,
  nextDose,
} from "./medicationWorld";
import { pickTime } from "../../../../../test/timeSelect";
import { requiredLabels, saysOptional } from "../../../../../test/required";
import { clearRecentActions, recentActions, recordAction } from "~/lib/app-shell/recentActions";
import { currentHourTime } from "~/lib/core/timeOfDay";
import { medicationSheetStateAt } from "~/lib/medications/medicationSheets";
import { medicationNameSuggestions } from "~/lib/medications/medicationNames";
import { medicationNamesQuery, medicationQuery } from "~/lib/medications/medications.sync";
import * as medicationPage from "../medication/route";
import * as editSheet from "./edit/route";
import * as medicationsLayout from "./route";
import { chosenLabel } from "~/lib/providers/providerPicker";
import { addDays, clockText, dayInZone, zonedInstant } from "@caretook/data/domain";
import { textOf } from "~/lib/i18n/text";
import { activeWords } from "~/lib/i18n/useWords";
import { medicationStatus as STATUS_LABELS } from "@caretook/data/labels/medications";
import { common, medications } from "@caretook/data/i18n";
import { changeText, STARTED_MOVE_METADATA, stoppedText } from "@caretook/data/schema";

// Adding, editing, stopping, restarting and deleting a medication
// (medications.mjs's add, edit, status, offline form and viewer form steps):
// the add sheet over the list with name suggestions, the passes and
// validation on the fields, a new prescriber added inline and written with
// the medication in one transaction, a save opening the new medication's
// page with Back to the tab it opened over, Cancel and Escape closing onto
// that tab, the edit sheet from the page and back,
// a refill edit writing no change entry and a dose change writing one, the
// status actions on the page and in the edit sheet with their entries, Delete
// behind its confirm, and a viewer with no controls whose sheet URLs show the
// list. The device is offline throughout: every save here is an offline save
// queued for upload. The server writing the same change entry on upload is
// syncMedications.int.test.ts's and medication.int.test.ts's; a medication
// reaching another device is roundtrip.mjs's sync matrix (6b).

/** A medication with times of its own and a prescriber, as one added from the form would be. */
const LOSARTAN = fx.medication({
  name: "Losartan",
  strength: "25 mg",
  dose: "1 tablet",
  reason: "Blood pressure",
  schedule: { type: "scheduled", slots: [{ time: "08:00" }, { time: "20:00" }] },
  prescriberId: LARK.id,
  createdAt: at(daysAgo(3, 9)),
  updatedAt: at(daysAgo(3, 9)),
});
const LOSARTAN_STARTED = fx.medicationChange({
  medicationId: LOSARTAN.id,
  occurredAt: at(daysAgo(3, 9)),
  details: JSON.stringify({ medicationId: LOSARTAN.id, change: "started", after: { name: "Losartan" } }),
});
const TITLE = "Losartan 25 mg";
/** What the history says for a change of `medicationId`'s (`changeText`). */
const said = (medicationId: string, details: Omit<Parameters<typeof changeText>[0], "medicationId">) =>
  changeText({ medicationId, ...details });

/** The form's fields marked refused, by name: said to be invalid, and drawn with the red border. */
const refused = () =>
  [...(FORM()?.querySelectorAll<HTMLInputElement>("input") ?? [])]
    .filter((x) => x.getAttribute("aria-invalid") === "true" || x.classList.contains("input-error"))
    .map((x) => ({
      name: x.name,
      invalid: x.getAttribute("aria-invalid") === "true",
      red: x.classList.contains("input-error"),
    }));
/** One field refused, both ways, and no other. */
const only = (name: string) => [{ name, invalid: true, red: true }];

/** Back (history −1), as the browser's button does, from a medication's page. */
let back = () => {};
function BackProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    back = () => void navigate(-1);
  }, [navigate]);
  return null;
}
type PageProps = Parameters<typeof medicationPage.default>[0];
function PageWithBack(props: PageProps) {
  const Page = medicationPage.default;
  return (
    <>
      <BackProbe />
      <Page {...props} />
    </>
  );
}
const ROUTES: DeviceRoute[] = MEDICATION_ROUTES.map((r) =>
  r.module === medicationPage ? { ...r, module: { ...medicationPage, default: PageWithBack } } : r,
);

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: ROUTES,
    url,
    fixtures: [world(), LOSARTAN, LOSARTAN_STARTED],
    role: "caretaker",
    ...options,
  });

/** The name's suggestions, as listed under it (a popover, outside the form). */
const suggestions = () =>
  [...document.querySelectorAll('[role="listbox"] [role="option"]')].map((o) => o.textContent?.trim());
const suggestion = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]')].find(
    (o) => o.textContent?.trim() === text,
  );
const scheduleType = (value: "scheduled" | "interval" | "asNeeded" | "unknown") =>
  FORM()!.querySelector<HTMLInputElement>(`input[name="scheduleType"][value="${value}"]`)!;
const TIMES_ERROR = () => {
  const id = FORM()?.querySelector("[data-schedule-times]")?.getAttribute("aria-describedby");
  return id ? (document.getElementById(id)?.textContent?.trim() ?? null) : null;
};
const medication = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (await device.query<Record<string, unknown>>(MEDICATION_SQL, [id]))[0]!;
const changes = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (await device.query<{ change: string; details: string }>(CHANGES_SQL, [id])).map((r) => ({
    change: r.change,
    ...(JSON.parse(r.details) as { before?: object; after?: object }),
  }));
/** The header's `+`, Medication, once the list is up (the first render can come before the loader's data). */
const openAddSheet = openAddMedication;
/** A save from the add sheet: the row is local at once, and its page opens in the sheet's place. Its id. */
const savedOpens = async (device: Awaited<ReturnType<typeof open>>, name: string) => {
  const made = () =>
    device.query<{ id: string }>("SELECT id FROM medication WHERE name = ?", [name]).then((r) => r[0]?.id);
  await expect.poll(made).toBeDefined();
  const id = (await made())!;
  await expect.poll(() => !SHEET() && device.location()).toBe(medicationUrl(id));
  return id;
};
/** The page's Back link (the first link on it): its label and where it goes. */
const pageBack = () => {
  const link = document.querySelector<HTMLAnchorElement>("main a");
  return link ? { label: link.textContent?.trim(), href: link.getAttribute("href") } : null;
};
/** When a medication's "started" entry is dated on the device (PowerSync's timestamp text). */
const startedAt = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (
    await device.query<{ occurred_at: string }>(
      "SELECT occurred_at FROM timeline_entry WHERE kind = 'medicationChange' AND json_extract(details, '$.medicationId') = ? AND json_extract(details, '$.change') = 'started'",
      [id],
    )
  )[0]?.occurred_at;
const startedOn = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (
    await device.query<{ started_on: string | null }>("SELECT started_on FROM medication WHERE id = ?", [id])
  )[0]?.started_on;
/** The test clock's day (it starts at 12:00 on it), in the recipient's zone and the device's. */
const TODAY = dayInZone(CLOCK, TEST_TIME_ZONE);
/** The start of `day` in the recipient's zone, as the device stores a time. */
const dayStart = (day: string) => at(zonedInstant(day, "00:00", TEST_TIME_ZONE));
const badge = () =>
  document.querySelector<HTMLElement>('main header [data-region="title"] .badge')?.textContent ?? null;

describe("adding", () => {
  test("Add medication opens the sheet over the list; Escape closes onto it, adding nothing; Started on today; the discard prompt counts a change on another tab; the passes are offered, none ticked, with no time yet; then saving with a new prescriber opens the new medication's page, the prescriber, the medication and its Started entry one local write, queued in that order, and Back goes to the list, where it is, not the form", async () => {
    const device = await open(LIST);
    await openAddSheet();
    expect(device.location()).toBe(`${LIST}/new`);
    expect(listNames("Current medications")).toContain("Lisinopril 10 mg");
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);

    await openAddSheet();
    await expect.poll(() => field("startedOn")?.value).toBe(TODAY);

    await showFormTab("Refills");
    await userEvent.fill(await found(() => field("quantity")), "30 tablets");
    await showFormTab("Essentials");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await found(() => dialogButton("Discard"), { message: "Discard changes?" }));
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
    expect(await device.query("SELECT id FROM medication WHERE name = 'Sertraline'")).toEqual([]);
    expect(await device.queued()).toEqual([]);

    await openAddSheet();
    await userEvent.fill(await found(() => field("name")), "Sertraline");
    await userEvent.click(await found(() => scheduleType("scheduled")));
    const passes = [...FORM()!.querySelectorAll("[data-pass-slot]")].map((li) =>
      li.querySelector("label")?.textContent?.trim(),
    );
    expect(passes).toEqual([
      `Morning ${clockText("08:00", activeWords())}`,
      `Evening ${clockText("20:00", activeWords())}`,
    ]);
    await expect
      .poll(() => FORM()?.querySelectorAll('[data-pass-slot] input[type="checkbox"]:checked'))
      .toHaveLength(0);
    expect(times()).toHaveLength(0);
    await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
    await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
    await waitUntil(() => times().length === 2, "two times");
    await pickTime(() => times()[0], "20:00");
    await pickTime(() => times()[1], "08:00");
    await userEvent.fill(await found(() => field("strength")), "25 mg");
    await userEvent.fill(await found(() => field("dose")), "1 tablet");
    await showFormTab("Details");
    await userEvent.selectOptions(await found(() => field<HTMLSelectElement>("form")), "tablet");
    await userEvent.fill(await found(() => field("reason")), "Mood");
    await showFormTab("Essentials");
    await pickProvider("prescriber", "Dr. Ada Moss", 'Add "Dr. Ada Moss" as a new prescriber');
    await expect.poll(() => pickerChip("prescriber")).toBe(chosenLabel("Dr. Ada Moss", { isNew: true }));
    const before = (await device.queued()).length;
    // A double click still writes one: the queue below holds one of each.
    await userEvent.dblClick(submit());

    const id = await savedOpens(device, "Sertraline");
    await expect.poll(() => plain(document.querySelector("main h1"))).toBe("Sertraline 25 mg");
    expect(pageBack()).toEqual({ label: "Medications", href: LIST });
    const [made] = await device.query<{ id: string; schedule: string; prescriber: string; type: string }>(
      "SELECT m.id, m.schedule, p.name AS prescriber, p.type FROM medication m JOIN provider p ON p.id = m.prescriber_id WHERE m.name = 'Sertraline'",
    );
    expect(made).toMatchObject({ prescriber: "Dr. Ada Moss", type: "clinician" });
    expect(JSON.parse(made?.schedule ?? "null")).toEqual({
      type: "scheduled",
      slots: [{ time: "08:00" }, { time: "20:00" }],
    });
    expect((await changes(device, made?.id ?? "")).map((c) => c.change)).toEqual(["started"]);
    const queued = (await device.queued()).slice(before).map((w) => `${w.op} ${w.type}`);
    expect(queued).toEqual(["PUT provider", "PUT medication", "PUT timeline_entry"]);
    expect(made?.id).toBe(id);

    // The page replaced the sheet's entry: Back is the list, with no form.
    back();
    await expect.poll(() => device.location()).toBe(LIST);
    await expect.poll(() => listNames("Current medications")).toContain("Sertraline 25 mg");
    expect(FORM()).toBeNull();
  });
  test("the name suggests only once typed: nothing on focus; one letter lists the group's names, then common ones; a partial name never fills; a pick fills the full name only; what's typed on Details and Refills survives switching tabs and is saved; a refused field on Refills switches there, marks the tab and takes focus", async () => {
    const device = await open(`${LIST}/new`);
    await waitUntil(() => !!FORM(), "the add sheet");
    const name = () => field("name");
    await userEvent.click(await found(name));
    await expect.poll(() => name()?.getAttribute("aria-expanded")).toBe("false");
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    await userEvent.keyboard("l");
    const { sql, params } = medicationNamesQuery(TEST_GROUP.id);
    const used = await device.query<{ name: string }>(sql, params);
    const expected = medicationNameSuggestions("l", used);
    // The group's own (in the order they were last saved), then the curated list.
    expect(new Set(expected.slice(0, 3))).toEqual(new Set(["Latanoprost", "Lisinopril", "Losartan"]));
    expect(expected.indexOf("Labetalol")).toBeGreaterThan(2);
    await expect.poll(suggestions).toEqual(expected);

    // Look-alikes are listed in full; leaving a partial name keeps it as typed.
    await userEvent.fill(await found(name), "hydr");
    await expect
      .poll(suggestions)
      .toEqual(expect.arrayContaining(["Hydralazine", "Hydroxyzine (Vistaril, Atarax)"]));
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => document.querySelector('[role="listbox"]')).toBeNull();
    expect(name()?.value).toBe("hydr");

    await userEvent.click(await found(name));
    await userEvent.keyboard("ox");
    await userEvent.click(await found(() => suggestion("Hydroxyzine (Vistaril, Atarax)")));
    await expect.poll(() => name()?.value).toBe("Hydroxyzine (Vistaril, Atarax)");
    expect(["strength", "dose", "directions"].map((n) => field<HTMLInputElement>(n)?.value ?? "")).toEqual([
      "",
      "",
      "",
    ]);

    await userEvent.fill(await found(name), "");
    await expect.poll(() => document.querySelector('[role="listbox"]')).toBeNull();

    await userEvent.fill(await found(name), "Famotidine");
    await showFormTab("Details");
    await userEvent.fill(await found(() => field("directions")), "Before bed");
    await userEvent.fill(await found(() => field("reason")), "Heartburn");
    await showFormTab("Refills");
    await userEvent.fill(await found(() => field("rxNumber")), "RX 3301");
    await userEvent.fill(await found(() => field("quantity")), "60 tablets");
    await showFormTab("Essentials");
    expect(shown("rxNumber")).toBe(false);
    await showFormTab("Details");
    expect(field<HTMLTextAreaElement>("directions")?.value).toBe("Before bed");
    await showFormTab("Refills");
    expect(field("rxNumber")?.value).toBe("RX 3301");
    // No up and down arrows.
    const refillsLeft = await found(() => field("refillsLeft"));
    expect(getComputedStyle(refillsLeft).appearance).toBe("textfield");
    await userEvent.fill(await found(() => field("refillsLeft")), "-1");
    await showFormTab("Essentials");
    await userEvent.click(submit());
    await expect.poll(openFormTab).toBe("Refills");
    await expect.poll(() => document.activeElement).toBe(field("refillsLeft"));
    expect(formTabMarker("Refills")).toBe("error");
    expect(SHEET()).not.toBeNull();
    await userEvent.clear(await found(() => field("refillsLeft")));
    await userEvent.click(submit());

    await savedOpens(device, "Famotidine");
    const [made] = await device.query<Record<string, string>>(
      "SELECT directions, reason, rx_number, quantity FROM medication WHERE name = 'Famotidine'",
    );
    expect(made).toEqual({
      directions: "Before bed",
      reason: "Heartburn",
      rx_number: "RX 3301",
      quantity: "60 tablets",
    });
  });

  test("validation shows on the fields: a name, each time once (focus on the name), an as-needed maximum in range and the least hours between doses (30 or 0 save nothing; 4 hours and a maximum store both, the gap as 240 minutes); a new time row starts at the current hour in the recipient's zone, not the device's; the zone note names the recipient's City, State", async () => {
    const device = await open(`${LIST}/new`, {
      fixtures: [
        world(),
        LOSARTAN,
        LOSARTAN_STARTED,
        fx.recipient({ timeZone: "Asia/Tokyo" }),
        recipientHome({ city: "Springfield", state: "IL" }),
      ],
    });
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.click(await found(() => scheduleType("scheduled")));
    await waitUntil(
      () => FORM()?.textContent?.includes("Times are in Springfield, IL time") ?? false,
      "the zone note",
    );
    // The add button is bordered with a +, and gets a rule above it once there is a row to divide from.
    const add = await found(() => FORM()?.querySelector<HTMLElement>("[data-add-time]"));
    const ruleAbove = () => getComputedStyle(add.parentElement as HTMLElement).borderTopWidth;
    expect(add.querySelector("svg")).not.toBeNull();
    expect(getComputedStyle(add).borderTopColor).not.toBe("rgba(0, 0, 0, 0)");
    expect(ruleAbove()).toBe("0px");
    await userEvent.click(add);
    await waitUntil(() => times().length === 1, "the new row");
    expect(ruleAbove()).not.toBe("0px");
    expect(times()[0]?.value).toBe(currentHourTime("Asia/Tokyo"));
    await userEvent.click(await found(() => FORM()?.querySelector("[data-add-time]")));
    await waitUntil(() => times().length === 2, "two times");
    await pickTime(() => times()[0], "08:00");
    await pickTime(() => times()[1], "08:00");
    await userEvent.click(submit());
    await expect.poll(() => errorOf("name")).toBeTruthy();
    expect(TIMES_ERROR()).toBeTruthy();
    await expect.poll(() => document.activeElement).toBe(field("name"));

    await userEvent.fill(await found(() => field("name")), "Albuterol");
    await userEvent.click(scheduleType("asNeeded"));
    await waitUntil(() => !!field("maxPerDay"), "the maximum");
    await userEvent.fill(await found(() => field("maxPerDay")), "30");
    await userEvent.click(submit());
    await expect.poll(() => errorOf("maxPerDay")).toBeTruthy();
    expect(refused()).toEqual(only("maxPerDay"));

    await userEvent.fill(await found(() => field("maxPerDay")), "4");
    for (const [hours, message] of [
      ["30", "At most 24 hours"],
      ["0", "At least 1 hour"],
    ] as const) {
      await userEvent.fill(await found(() => field("minHours")), hours);
      await userEvent.click(submit());
      await expect.poll(() => errorOf("minHours")).toBe(message);
      expect(refused()).toEqual(only("minHours"));
      expect(SHEET()).not.toBeNull();
      expect(await device.query("SELECT id FROM medication WHERE name = ?", ["Albuterol"])).toEqual([]);
    }
    await userEvent.fill(await found(() => field("minHours")), "4");
    await userEvent.click(submit());
    const made = await savedOpens(device, "Albuterol");
    expect(JSON.parse(String((await medication(device, made)).schedule))).toEqual({
      type: "asNeeded",
      maxPerDay: 4,
      minMinutes: 240,
    });
  });
});

describe("editing", () => {
  const openEdit = async (device: Awaited<ReturnType<typeof open>>) => {
    await pageAction(TITLE, "Edit");
    await waitUntil(() => !!FORM(), "the edit sheet");
    expect(device.location()).toBe(`${LIST}/${LOSARTAN.id}/edit`);
  };

  test("Edit on the page opens the sheet filled in, with the status; a save of a refill, a dose and an earlier Started on goes back to the page and writes one Changed entry, the dose's alone, newest first; the Started entry moves to the earlier day's start, flagged so the server's own move stands (B-2503); then Discontinue marks only the reason required (B-801), with today filled in, and needs a reason; with one and a note the page says so, its entry tops the history, and the list moves it down", async () => {
    const device = await open(medicationUrl(LOSARTAN.id));
    await openEdit(device);
    // The title keeps the number with its unit (B-2928); the field has what's stored.
    expect(SHEET()?.querySelector("h2")?.textContent).toBe("Edit Losartan 25\u00a0mg");
    expect(field("strength")?.value).toBe("25 mg");
    expect(field("name")?.value).toBe("Losartan");
    expect(field("dose")?.value).toBe("1 tablet");
    expect(scheduleType("scheduled").checked).toBe(true);
    expect(times().map((t) => t.value)).toEqual(["08:00", "20:00"]);
    expect(pickerChip("prescriber")).toBe("Dr. Mira Lark");
    expect(SHEET()?.querySelector("[data-status-now]")?.textContent?.trim()).toBeTruthy();
    // A reason and nothing on Refills: only Details is marked.
    expect(formTabMarker("Details")).toBe("content");
    expect(formTabMarker("Refills")).toBeNull();
    await showFormTab("Refills");
    await userEvent.fill(await found(() => field("refillsLeft")), "3");
    await userEvent.fill(await found(() => field("quantity")), "30 tablets");
    await showFormTab("Essentials");
    await userEvent.fill(await found(() => field("dose")), "2 tablets");
    await showFormTab("Details");
    const had = await startedOn(device, LOSARTAN.id);
    expect(had).toBeTruthy();
    expect(field("startedOn")?.value).toBe(had);
    const earlier = addDays(TODAY, -10);
    await typeDay("startedOn", earlier);
    await userEvent.click(submit());
    await expect.poll(() => !SHEET() && device.location()).toBe(medicationUrl(LOSARTAN.id));
    await device.settle();

    expect(await medication(device, LOSARTAN.id)).toMatchObject({ refills_left: 3, quantity: "30 tablets" });
    // Refills and the start day are no tracked change: the entry says the dose alone.
    const entries = await changes(device, LOSARTAN.id);
    expect(entries.map((c) => c.change)).toEqual(["started", "changed"]);
    expect(entries[1]?.before).toEqual({ dose: "1 tablet" });
    expect(entries[1]?.after).toEqual({ dose: "2 tablets" });
    await expect.poll(() => historyTexts()[0]).toBe("Changed dose 1 tablet → 2 tablets");

    expect(await startedOn(device, LOSARTAN.id)).toBe(earlier);
    expect(await startedAt(device, LOSARTAN.id)).toBe(dayStart(earlier));
    const moved = (await device.queued()).find((w) => w.id === LOSARTAN_STARTED.id);
    expect(moved).toMatchObject({ op: "PATCH", type: "timeline_entry", metadata: STARTED_MOVE_METADATA });

    await pageAction(TITLE, "Discontinue…");
    await waitUntil(() => !!OPEN_DIALOG()?.querySelector("[data-discontinue-form]"), "the dialog");
    expect(requiredLabels(OPEN_DIALOG())).toEqual(["Why was it stopped?"]);
    expect(stopDay()).toEqual({ value: TODAY, help: true });
    expect(saysOptional(OPEN_DIALOG())).toBe(false);
    await userEvent.click(await found(() => dialogButton("Discontinue")));
    // The reason's choice says what's wrong.
    await expect
      .poll(() =>
        OPEN_DIALOG()
          ?.querySelector('[data-discontinue-form] [role="radiogroup"]:has(input[name="stopReason"])')
          ?.getAttribute("aria-invalid"),
      )
      .toBe("true");
    expect(await medication(device, LOSARTAN.id)).toMatchObject({ status: "current" });

    await userEvent.click(
      await found(() =>
        OPEN_DIALOG()?.querySelector<HTMLInputElement>('input[name="stopReason"][value="sideEffects"]'),
      ),
    );
    await userEvent.fill(await found(() => OPEN_DIALOG()?.querySelector("textarea[name=stopNote]")), "Dizzy");
    await userEvent.click(await found(() => dialogButton("Discontinue")));
    await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");
    await device.settle();
    expect(await medication(device, LOSARTAN.id)).toMatchObject({
      status: "discontinued",
      stop_reason: "sideEffects",
      stop_note: "Dizzy",
      stopped_on: TODAY,
    });
    await expect.poll(badge).toBe(STATUS_LABELS.discontinued);
    expect(historyTexts()[0]).toBe(
      said(LOSARTAN.id, { change: "stopped", stopStatus: "discontinued", stopReason: "sideEffects" }),
    );

    await userEvent.click(getByCss("main a[href$='/medications/list']"));
    await expect.poll(device.location).toBe(LIST);
    await device.settle();
    expect(listNames("Current medications")).toEqual(SEEDED_CURRENT);
    expect(listNames("Completed and discontinued medications")).toContain(TITLE);
  });

  test("a half-typed Last filled (on a hidden tab, which opens) saves nothing: the date says so, takes focus and keeps the typed part; clearing the rest saves it as none; Started on cleared too saves none, and the Started entry goes back to the add", async () => {
    const dates = async () =>
      (
        await device.query<{ started_on: string | null; last_filled_on: string | null }>(
          "SELECT started_on, last_filled_on FROM medication WHERE id = ?",
          [LOSARTAN.id],
        )
      )[0];
    const stored = { started_on: "2027-05-20", last_filled_on: "2027-06-01" };
    const device = await open(medicationUrl(LOSARTAN.id), {
      fixtures: [
        world(),
        { ...LOSARTAN, row: { ...LOSARTAN.row, ...stored } },
        { ...LOSARTAN_STARTED, row: { ...LOSARTAN_STARTED.row, occurred_at: dayStart(stored.started_on) } },
      ],
    });
    expect(await dates()).toEqual(stored);
    await openEdit(device);

    // Last filled's month deleted, then saved from another tab.
    await showFormTab("Refills");
    await blankPart("lastFilledOn", "month");
    await showFormTab("Essentials");
    await userEvent.click(submit());
    await expect.poll(() => dayError("lastFilledOn")).toBe(textOf(common)("kit.dayUnfinished"));
    await expect.poll(() => document.activeElement).toBe(dayPart("lastFilledOn", "month"));
    expect(dayPart("lastFilledOn", "year")?.dataset.placeholder).toBeUndefined();
    await device.settle();
    expect(SHEET()).not.toBeNull();
    expect(await dates()).toEqual(stored);
    expect(await device.queued()).toEqual([]);
    expect(openFormTab()).toBe("Refills");
    expect(formTabMarker("Refills")).toBe("error");
    // The rest deleted too.
    await blankPart("lastFilledOn", "day");
    await blankPart("lastFilledOn", "year");
    await expect.poll(() => dayError("lastFilledOn")).toBeNull();
    await expect.poll(() => formTabMarker("Refills")).not.toBe("error");
    await showFormTab("Details");
    await clearDay("startedOn");
    await expect.poll(() => postedDay("startedOn")).toBe("");

    await userEvent.click(submit());
    await expect.poll(() => !SHEET() && device.location()).toBe(medicationUrl(LOSARTAN.id));
    await device.settle();
    expect(await dates()).toEqual({ started_on: null, last_filled_on: null });
    expect(await startedAt(device, LOSARTAN.id)).toBe(LOSARTAN.row.created_at);
  });
});

/** The form's chosen type, null with none. */
const checkedType = () =>
  FORM()?.querySelector<HTMLInputElement>('input[name="type"]:checked')?.value ?? null;
const typeOf = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
  (await device.query<{ type: string | null }>("SELECT type FROM medication WHERE id = ?", [id]))[0]?.type;

describe("ingredients", () => {
  const all = (name: string) =>
    [...(FORM()?.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`) ?? [])].map((x) => x.value);
  const lines = () => all("ingredientName").map((name, i) => [name, all("ingredientStrength")[i]]);
  const rows = () => [...(FORM()?.querySelectorAll<HTMLElement>("[data-ingredient]") ?? [])];
  const card = (i: number) => rows()[i]?.querySelector<HTMLElement>("[data-ingredient-card]");
  /** The box of one line: its card opened first where it is at rest, and what to change picked there. */
  const line = async (name: string, i: number) => {
    const box = () =>
      rows()[i]?.querySelector<HTMLInputElement>(`input[name="${name}"]:not([type="hidden"])`);
    if (box()) return found(box);
    if (!card(i)) await userEvent.click(await found(() => rows()[i]?.querySelector("button")));
    const field = name === "ingredientName" ? "name" : "strength";
    await userEvent.click(await found(() => card(i)?.querySelector(`[data-ingredient-change="${field}"]`)));
    return found(box);
  };
  const addButton = () => found(() => FORM()?.querySelector("[data-add-ingredient]"));
  const removeButton = async (name: string) => {
    const remove = () => FORM()?.querySelector(`button[aria-label="Remove ${name}"]`);
    if (!remove())
      await userEvent.click(
        await found(() =>
          rows()
            .find((row) => row.textContent?.startsWith(name))
            ?.querySelector("button"),
        ),
      );
    return found(remove);
  };
  const undo = () =>
    found(() =>
      [...document.querySelectorAll<HTMLElement>("[data-ingredient-removed] button")].find(
        (b) => b.textContent?.trim() === "Undo",
      ),
    );
  /** The other medicines its "Also in" lines name. */
  const alsoIn = () =>
    [...(FORM()?.querySelectorAll<HTMLElement>("[data-also-in-medication]") ?? [])].map(
      (li) => li.dataset.alsoInMedication,
    );
  const stored = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
    JSON.parse(
      (
        await device.query<{ ingredients: string }>("SELECT ingredients FROM medication WHERE id = ?", [id])
      )[0]?.ingredients ?? "null",
    ) as unknown;

  test("what another current medicine shares with it stands as text under the strength, then under the lines; the typed strength becomes the first line; a removed one comes back by Undo; an allergy to one warns under the name; the lines are what is saved", async () => {
    const device = await open(LIST, {
      fixtures: [world(), allergy({ substance: "Codeine", severity: "severe" })],
    });
    await openAddSheet();
    await userEvent.fill(await found(() => field("name")), "Tylenol");
    await expect.poll(alsoIn).toEqual([ACETAMINOPHEN.id]);
    expect(FORM()?.querySelector("[data-also-in] a")).toBeNull();
    expect(FORM()?.querySelector("[data-also-in]")?.textContent).toMatch(/: Acetaminophen$/);
    await userEvent.fill(await found(() => field("name")), "Nighttime Cold");
    await expect.poll(alsoIn).toEqual([]);
    await userEvent.fill(await found(() => field("strength")), "325 mg");
    await userEvent.click(await addButton());
    await expect.poll(lines).toEqual([["", "325 mg"]]);
    expect(field("strength")).toBeNull();
    await expect.poll(() => document.activeElement).toBe(await line("ingredientName", 0));
    await userEvent.keyboard("acetaminophen");
    await expect.poll(alsoIn).toEqual([ACETAMINOPHEN.id]);
    await userEvent.click(await addButton());
    await expect.poll(() => document.activeElement).toBe(await line("ingredientName", 1));
    await userEvent.keyboard("codeine");
    await expect.poll(() => FORM()?.textContent).toContain("Matches an allergy on file: Codeine (severe)");

    await userEvent.click(await removeButton("Acetaminophen"));
    await expect.poll(lines).toEqual([["codeine", ""]]);
    await userEvent.click(await undo());
    await expect.poll(lines).toEqual([
      ["acetaminophen", "325 mg"],
      ["codeine", ""],
    ]);
    await userEvent.click(await removeButton("Codeine"));
    await expect.poll(() => FORM()?.textContent).not.toContain("Matches an allergy");
    await userEvent.fill(await found(() => field("ingredientsPer")), "15 mL");
    await userEvent.click(submit());
    const id = await savedOpens(device, "Nighttime Cold");
    expect(await stored(device, id)).toEqual({
      per: "15 mL",
      lines: [{ name: "acetaminophen", strength: "325 mg" }],
    });
  });

  test("a picked combination fills its lines, with the strength typed before it or into the first line after; a name with a hyphen the lists don't have yet fills none; an ingredient's name suggests single substances as you type, a pick fills that line alone, and any name may be typed", async () => {
    await open(LIST, {
      fixtures: [world(), fx.medication({ name: "Povidone-iodine", status: "completed" })],
    });
    await openAddSheet();
    await userEvent.fill(await found(() => field("name")), "povid");
    await userEvent.click(await found(() => suggestion("Povidone-iodine")));
    await expect.poll(() => field("name")?.value).toBe("Povidone-iodine");
    expect(lines()).toEqual([]);

    const each = [
      ["Hydrocodone", "5 mg"],
      ["Acetaminophen", "325 mg"],
    ];
    const NORCO = "Hydrocodone-acetaminophen (Norco, Vicodin)";
    const pick = async (typed: string) => {
      await userEvent.fill(await found(() => field("name")), typed);
      await userEvent.click(await found(() => suggestion(NORCO)));
    };
    await userEvent.fill(await found(() => field("strength")), "5-325 mg");
    await pick("vicodin");
    await expect.poll(lines).toEqual(each);

    await userEvent.click(await removeButton("Hydrocodone"));
    await userEvent.click(await removeButton("Acetaminophen"));
    await expect.poll(() => field("strength")?.value).toBe("");
    await pick("hydrocodone");
    await expect.poll(lines).toEqual(each.map(([name]) => [name, ""]));
    await userEvent.fill(await line("ingredientStrength", 0), "5-325 mg");
    await userEvent.click(await found(() => field("dose")));
    await expect.poll(lines).toEqual(each);

    await userEvent.click(await addButton());
    await userEvent.fill(await line("ingredientName", 2), "ibuprof");
    await found(() => suggestion("Ibuprofen"));
    expect(suggestion("Ibuprofen (Advil, Motrin)")).toBeFalsy();
    await userEvent.click(await found(() => suggestion("Ibuprofen")));
    await userEvent.click(await addButton());
    await userEvent.fill(await line("ingredientName", 3), "Madeupine");
    await expect.poll(lines).toEqual([...each, ["Ibuprofen", ""], ["Madeupine", ""]]);
    expect(field("name")?.value).toBe(NORCO);
  });

  test("a tap on a line far down a long list opens that line's card and no other, with nothing to type in till it is asked for, and every line is saved", async () => {
    const names = Array.from({ length: 19 }, (_, i) => `Examplin ${String.fromCharCode(65 + i)}`);
    const DAILY = fx.medication({
      name: "Example Daily",
      ingredients: { lines: names.map((name) => ({ name, strength: "2 mg" })) },
    });
    const device = await open(`${LIST}/${DAILY.id}/edit`, { fixtures: [world(), DAILY] });
    await expect.poll(() => lines().length).toBe(19);
    const cards = () => rows().flatMap((_, i) => (card(i) ? [i] : []));
    const boxes = () => FORM()?.querySelectorAll('[data-ingredient] input:not([type="hidden"])').length;
    expect(cards()).toEqual([]);
    await userEvent.click(await found(() => rows()[4]?.querySelector("button")));
    await expect.poll(cards).toEqual([4]);
    // With one open over it, the line tapped is still the one that opens.
    await userEvent.click(await found(() => rows()[12]?.querySelector("[data-ingredient-amount]")));
    await expect.poll(cards).toEqual([12]);
    expect(boxes()).toBe(0);
    const box = await line("ingredientStrength", 12);
    await expect.poll(() => document.activeElement).toBe(box);
    expect(boxes()).toBe(1);
    await userEvent.fill(box, "3 mg");
    await userEvent.click(await found(() => card(12)?.querySelector("[data-ingredient-done]")));
    await expect.poll(() => rows()[12]?.textContent).toContain("3");
    await userEvent.click(submit());
    await expect.poll(() => !SHEET()).toBe(true);
    await device.settle();
    expect(await stored(device, DAILY.id)).toEqual({
      lines: names.map((name, i) => ({ name, strength: i === 12 ? "3 mg" : "2 mg" })),
    });
  });

  test("editing, a medicine is no match for itself; every saved line removed leaves a plain medication with the strength typed, and one with no type keeps none", async () => {
    const COLD = fx.medication({
      name: "Daytime Cold",
      type: null,
      ingredients: { per: "15 mL", lines: [{ name: "zinc", strength: "11 mg" }] },
    });
    const device = await open(`${LIST}/${COLD.id}/edit`, { fixtures: [world(), COLD] });
    await expect.poll(lines).toEqual([["zinc", "11 mg"]]);
    await device.settle();
    expect(alsoIn()).toEqual([]);
    expect(checkedType()).toBeNull();
    await userEvent.click(await removeButton("Zinc"));
    // Shown as everywhere, though the box had it as stored.
    await expect
      .poll(() => document.querySelector("[data-ingredient-removed]")?.textContent)
      .toContain("Zinc");
    await userEvent.fill(await found(() => field("strength")), "20 mg");
    await userEvent.click(submit());
    await expect.poll(() => !SHEET()).toBe(true);
    await device.settle();
    expect(await stored(device, COLD.id)).toEqual({ lines: [{ strength: "20 mg" }] });
    expect(await typeOf(device, COLD.id)).toBeNull();
  });
});

describe("the type", () => {
  /** Added before types: its type isn't set. */
  const FOLIC = fx.medication({
    name: "Folic acid",
    strength: "1 mg",
    type: null,
    rxNumber: "RX 5521",
    schedule: { type: "asNeeded", maxPerDay: 4, minMinutes: 240 },
  });

  const ZINC = fx.medication({ name: "Zinc", type: "supplement", schedule: { type: "unknown" } });

  const openWith = (url: string) => open(url, { fixtures: [world(), FOLIC, ZINC] });
  const typeRadio = (value: string) =>
    FORM()!.querySelector<HTMLInputElement>(`input[name="type"][value="${value}"]`)!;

  test("opened at its schedule, the form has that in view with the focus on what is chosen", async () => {
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/${LISINOPRIL.id}/edit`,
      state: medicationSheetStateAt("schedule"),
      fixtures: world(),
    });
    await expect
      .poll(() => document.activeElement)
      .toBe(await found(() => FORM()?.querySelector('[name="scheduleType"]:checked')));
  });

  test("a type cleared in an edit is stored as none; an unknown schedule opens on Unknown, and the save keeps it", async () => {
    const device = await openWith(`${LIST}/${ZINC.id}/edit`);
    await expect.poll(checkedType).toBe("supplement");
    expect(scheduleType("unknown").checked).toBe(true);
    await userEvent.click(await found(() => FORM()?.querySelector<HTMLElement>("[data-clear-type]") ?? null));
    await expect.poll(checkedType).toBeNull();
    await userEvent.click(submit());
    await expect.poll(() => !SHEET()).toBe(true);
    await device.settle();
    expect(await typeOf(device, ZINC.id)).toBeNull();
    expect(JSON.parse(String((await medication(device, ZINC.id)).schedule))).toEqual({ type: "unknown" });
  });

  test("a chosen type limits what the name and ingredient boxes suggest, and never what is typed; cleared, all are back", async () => {
    await openWith(LIST);
    await openAddSheet();
    const suggests = async (name: string, typed: string, offered: string, left: string) => {
      const box = await found(() => field(name));
      await userEvent.fill(box, "");
      await userEvent.fill(box, typed);
      await expect.poll(suggestions).toContain(offered);
      expect(suggestions()).not.toContain(left);
    };
    await userEvent.click(typeRadio("supplement"));
    await expect.poll(checkedType).toBe("supplement");
    await suggests("name", "l", "Lutein", "Lisinopril (Zestril, Prinivil)");
    await userEvent.fill(await found(() => field("name")), "Lisinopril");
    await userEvent.click(
      await found(() => FORM()?.querySelector<HTMLElement>("[data-add-ingredient]") ?? null),
    );
    await suggests("ingredientName", "l", "Lutein", "Lisinopril");
    expect(field("name")?.value).toBe("Lisinopril");
    await userEvent.click(await found(() => FORM()?.querySelector<HTMLElement>("[data-clear-type]") ?? null));
    await suggests("ingredientName", "lis", "Lisinopril", "Lutein");
  });

  test("an old one with no type starts on none; a chosen type can be cleared again; the type writes no change entry; with an Rx number it opens on Essentials with Refills marked; an as-needed one shows its maximum and least hours, and a save keeps them", async () => {
    const device = await openWith(`${LIST}/${FOLIC.id}/edit`);
    await waitUntil(() => !!FORM(), "the edit sheet");
    expect(checkedType()).toBeNull();
    // An Rx number kept: it opens on Essentials with Refills marked.
    expect(openFormTab()).toBe("Essentials");
    expect(formTabMarker("Refills")).toBe("content");
    expect(formTab("Refills")?.getAttribute("aria-label")).toBe("Refills, filled in");
    expect(field("rxNumber")?.value).toBe("RX 5521");
    expect(field("maxPerDay")?.value).toBe("4");
    expect(field("minHours")?.value).toBe("4");

    // Clear is there only while a type is chosen, and takes it away.
    const clear = () => FORM()?.querySelector<HTMLElement>("[data-clear-type]") ?? null;
    expect(clear()).toBeNull();
    await userEvent.click(typeRadio("otc"));
    await userEvent.click(await found(clear));
    await expect.poll(checkedType).toBeNull();

    await userEvent.click(typeRadio("supplement"));
    await userEvent.click(submit());
    await expect.poll(() => !SHEET()).toBe(true);
    await device.settle();
    expect(await typeOf(device, FOLIC.id)).toBe("supplement");
    expect(JSON.parse(String((await medication(device, FOLIC.id)).schedule))).toEqual({
      type: "asNeeded",
      maxPerDay: 4,
      minMinutes: 240,
    });
    expect(await changes(device, FOLIC.id)).toEqual([]);
  });
});

describe("the tabs (B-694)", () => {
  const panelOf = (name: string) =>
    field(name)?.closest("[data-form-tab-panel]")?.getAttribute("data-form-tab-panel") ?? null;
  test("a new medication opens on Essentials with no type chosen and the schedule on As needed (visible); it marks exactly the name and the schedule as required (B-801), none optional; it saves from Essentials alone with no type, as needed without touching it, and a later Started on (B-2503); Save shows on every tab", async () => {
    const device = await open(`${LIST}/new`, { fixtures: [world(), condition({ name: "Glaucoma" })] });
    await waitUntil(() => !!FORM(), "the add sheet");
    expect(scheduleType("asNeeded").checked).toBe(true);
    expect(scheduleType("scheduled").checked).toBe(false);
    expect(scheduleType("asNeeded").checkVisibility({ visibilityProperty: true })).toBe(true);
    expect(FORM()?.querySelector("[data-schedule-times]")).toBeNull();
    expect(field("maxPerDay")).not.toBeNull();
    expect(requiredLabels(FORM())).toEqual(["Name", "Schedule"]);
    expect(saysOptional(FORM())).toBe(false);
    await expect.poll(() => field("name")?.getAttribute("aria-required")).toBe("true");
    await expect.poll(() => field("strength")?.hasAttribute("aria-required")).toBe(false);
    expect(openFormTab()).toBe("Essentials");
    expect(
      ["name", "type", "strength", "dose", "scheduleType", "prescriberId", "pharmacyId"].map(panelOf),
    ).toEqual(Array(7).fill("essentials"));
    expect(["form", "directions", "reason", "startedOn"].map(panelOf)).toEqual(Array(4).fill("details"));
    // The first screen, top to bottom.
    const firstScreen = [
      '[name="name"]',
      '[name="type"]',
      '[name="strength"]',
      '[name="dose"]',
      '[name="scheduleType"]',
      '[data-provider-picker="prescriber"]',
      '[data-provider-picker="pharmacy"]',
      "[data-conditions-picker]",
    ].map((selector) => FORM()!.querySelector(`[data-form-tab-panel="essentials"] ${selector}`)!);
    const inPageOrder = [...firstScreen].sort((a, b) =>
      a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    expect(inPageOrder).toEqual(firstScreen);
    // A prefilled Started on doesn't mark Details.
    expect(formTabMarker("Details")).toBeNull();
    expect(["refillsLeft", "rxNumber", "lastFilledOn", "quantity"].map(panelOf)).toEqual(
      Array(4).fill("refills"),
    );
    expect(FORM()?.querySelector<HTMLInputElement>('input[name="type"]:checked')).toBeNull();

    for (const tab of ["Details", "Refills"] as const) {
      await showFormTab(tab);
      expect(submit().element().checkVisibility()).toBe(true);
    }
    await showFormTab("Essentials");
    // Started on opens on the recipient's today; a chosen later day dates the Started entry at its start (B-2503).
    await showFormTab("Details");
    await expect.poll(() => field("startedOn")?.value).toBe(TODAY);
    const later = addDays(TODAY, 3);
    await typeDay("startedOn", later);
    await showFormTab("Essentials");
    await userEvent.fill(await found(() => field("name")), "Cetirizine");
    await userEvent.click(submit());
    const id = await savedOpens(device, "Cetirizine");
    expect(await startedOn(device, id)).toBe(later);
    expect(await startedAt(device, id)).toBe(dayStart(later));
    const [saved] = await device.query<{ type: string | null }>("SELECT type FROM medication WHERE id = ?", [
      id,
    ]);
    expect(saved?.type).toBeNull();
    expect(JSON.parse(String((await medication(device, id)).schedule))).toEqual({ type: "asNeeded" });
  });
});

/** Whether the form's field is on screen (its tab is shown). */
const shown = (name: string) => field(name)?.checkVisibility({ visibilityProperty: true }) ?? false;

/** The open stop dialog's date field: its value, and whether the hint describes it. */
const stopDay = () => {
  const described = (dayPart("stoppedOn", "month", OPEN_DIALOG)?.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent);
  return {
    value: postedDay("stoppedOn", OPEN_DIALOG),
    help: described.includes(textOf(medications)("status.stopDayHint")),
  };
};
/** The open stop dialog's date field's error, if it has one. */
const stopDayError = () => dayError("stoppedOn", OPEN_DIALOG);

describe("the status actions", () => {
  test("Restart brings it back with a Resumed entry; Mark completed requires nothing and is dated today; Restart in the edit sheet works too, and closes back to the page; a cleared stop date is stored as none, and the page says the date is unknown", async () => {
    const stopped = {
      ...LOSARTAN,
      row: { ...LOSARTAN.row, status: "discontinued", stop_reason: "ineffective", stopped_on: "2026-01-02" },
    };
    const device = await open(medicationUrl(LOSARTAN.id), {
      fixtures: [world(), stopped, LOSARTAN_STARTED],
    });
    await pageAction(TITLE, "Restart");
    await expect.poll(badge).toBe(null);
    expect(await medication(device, LOSARTAN.id)).toMatchObject({ status: "current", stopped_on: null });
    await expect.poll(() => historyTexts()[0]).toBe(said(LOSARTAN.id, { change: "resumed" }));

    await pageAction(TITLE, "Mark completed");
    await waitUntil(() => dialogButton("Mark completed")?.disabled === false, "the dialog");
    expect(requiredLabels(OPEN_DIALOG())).toEqual([]);
    expect(stopDay()).toEqual({ value: TODAY, help: true });
    await userEvent.click(await found(() => dialogButton("Mark completed")));
    await expect.poll(badge).toBe(STATUS_LABELS.completed);
    const day = TODAY;
    expect(await medication(device, LOSARTAN.id)).toMatchObject({
      status: "completed",
      stop_reason: null,
      stopped_on: day,
    });
    await expect
      .poll(() => historyTexts()[0])
      .toBe(said(LOSARTAN.id, { change: "stopped", stopStatus: "completed" }));
    expect((await changes(device, LOSARTAN.id)).map((c) => c.change)).toEqual([
      "started",
      "resumed",
      "stopped",
    ]);

    await pageAction(TITLE, "Edit");
    await waitUntil(() => !!SHEET()?.querySelector("[data-status-actions]"), "the sheet's status actions");
    // Under the form: Tags, Status, then Delete.
    const rowsUnder = [
      ...SHEET()!.querySelectorAll<HTMLElement>("[data-medication-tags] *, [data-status-actions] *"),
    ]
      .filter((el) => el.matches("[role=group], button"))
      .map((el) =>
        el.matches("button")
          ? (el.getAttribute("aria-label") ?? el.textContent?.trim())
          : el.firstElementChild?.firstElementChild?.textContent,
      );
    expect(rowsUnder).toEqual(["Tags", "Add tag", "Status", "Restart", "Delete medication"]);
    const restart = [...SHEET()!.querySelectorAll<HTMLButtonElement>("[data-status-actions] button")].find(
      (b) => b.textContent?.trim() === "Restart",
    )!;
    await userEvent.click(restart);
    await expect.poll(() => !SHEET() && device.location()).toBe(medicationUrl(LOSARTAN.id));
    await device.settle();
    expect(await medication(device, LOSARTAN.id)).toMatchObject({ status: "current" });

    await pageAction(TITLE, "Mark completed");
    await clearDay("stoppedOn", OPEN_DIALOG);
    await expect.poll(() => postedDay("stoppedOn", OPEN_DIALOG)).toBe("");
    await userEvent.click(await found(() => dialogButton("Mark completed")));
    await expect
      .poll(() => document.querySelector("[data-medication-stopped]")?.textContent)
      .toBe(stoppedText({ status: "completed", stoppedOn: null, stopReason: null }));
    expect(await medication(device, LOSARTAN.id)).toMatchObject({ status: "completed", stopped_on: null });
  });

  test.each([
    ["the edit sheet", `${LIST}/${LOSARTAN.id}/edit`],
    ["its page", medicationUrl(LOSARTAN.id)],
  ])("a stop from %s ends its Add's Undo, which refuses one changed since", async (where, url) => {
    const device = await open(url);
    onTestFinished(clearRecentActions);
    const undo = () => Promise.resolve({ ok: true } as const);
    recordAction({
      groupId: TEST_GROUP.id,
      label: "Losartan added",
      undo,
      quiet: true,
      data: { medicationId: LOSARTAN.id },
    });
    if (where === "its page") await pageAction(TITLE, "Mark completed");
    else
      await userEvent.click(
        await found(() =>
          [...(SHEET()?.querySelectorAll<HTMLButtonElement>("[data-status-actions] button") ?? [])].find(
            (b) => b.textContent?.trim() === "Mark completed",
          ),
        ),
      );
    await waitUntil(() => dialogButton("Mark completed")?.disabled === false, "the dialog");
    expect(recentActions(TEST_GROUP.id)).toHaveLength(1);
    await userEvent.click(await found(() => dialogButton("Mark completed")));
    await expect.poll(() => medication(device, LOSARTAN.id)).toMatchObject({ status: "completed" });
    await expect.poll(() => recentActions(TEST_GROUP.id)).toEqual([]);
  });

  test("a half-typed stop date is asked for, not stored as unknown: the date says so, takes focus and keeps the typed part; finishing it clears the error; the calendar opens inside the dialog, where a day can be picked and saved; Escape closes the calendar, then the dialog", async () => {
    const device = await open(medicationUrl(LOSARTAN.id));
    const calendar = () => OPEN_DIALOG()?.querySelector('[role="application"]');
    const openCalendar = async () => {
      await userEvent.click(
        await found(() =>
          OPEN_DIALOG()?.querySelector(`button[aria-label="${textOf(common)("kit.chooseDate")}"]`),
        ),
      );
      await found(calendar);
    };
    await pageAction(TITLE, "Mark completed");
    await openCalendar();
    await userEvent.keyboard("{Escape}");
    await expect.poll(calendar).toBeFalsy();
    expect(OPEN_DIALOG()).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");

    // Only a month typed, then the day and year.
    await pageAction(TITLE, "Mark completed");
    await clearDay("stoppedOn", OPEN_DIALOG);
    (await found(() => dayPart("stoppedOn", "month", OPEN_DIALOG))).focus();
    await userEvent.keyboard("06");
    await userEvent.click(await found(() => dialogButton("Mark completed")));
    await expect.poll(() => stopDayError()).toBe(textOf(common)("kit.dayUnfinished"));
    expect(document.activeElement?.closest("[data-day-field]")).not.toBeNull();
    await device.settle();
    expect(await medication(device, LOSARTAN.id)).toMatchObject({ status: "current" });
    await userEvent.keyboard("082027");
    await expect.poll(() => stopDayError()).toBe(null);
    expect(postedDay("stoppedOn", OPEN_DIALOG)).toBe("2027-06-08");

    await openCalendar();
    // That day has focus; the day before is one to the left.
    await userEvent.keyboard("{ArrowLeft}{Enter}");
    await expect.poll(() => postedDay("stoppedOn", OPEN_DIALOG)).toBe("2027-06-07");
    await userEvent.click(await found(() => dialogButton("Mark completed")));
    await expect.poll(badge).toBe(STATUS_LABELS.completed);
    expect(await medication(device, LOSARTAN.id)).toMatchObject({
      status: "completed",
      stopped_on: "2027-06-07",
    });
  });
});

// The write's answer and the live row can arrive in either order: each test holds one of them.
describe("deleting, whichever comes first", () => {
  type Screen = "page" | "sheet";
  const REFUSED = "Not this one.";
  const refused: ActionResult = { ok: false, error: REFUSED, issues: [] };

  /** The path of every navigation the Medications screens saw, in order. */
  let visits: string[] = [];
  let lastKey: string | null = null;
  const noted =
    (Screen: NonNullable<RouteModule["default"]>) =>
    // The stub passes route component props through.
    (props: object) => {
      const { key, pathname } = useLocation();
      useLayoutEffect(() => {
        if (key === lastKey) return;
        lastKey = key;
        visits.push(pathname);
      }, [key, pathname]);
      return <Screen {...props} />;
    };
  beforeEach(() => {
    visits = [];
    lastKey = null;
  });

  /** A promise the test opens when it chooses. */
  const gate = () => {
    let resolve = () => {};
    const promise = new Promise<void>((done) => (resolve = done));
    return { promise, resolve };
  };

  /** Posts go through `around`, which runs the route's own action (or doesn't) and answers when it likes. */
  const routesWith = (around: (write: () => Promise<ActionResult>) => Promise<ActionResult>) => {
    const wrap = (route: DeviceRoute): DeviceRoute => {
      const { module, children } = route;
      const acts = module === medicationPage || module === editSheet;
      const { clientAction } = module;
      const shows = module === medicationPage || module === medicationsLayout;
      return {
        ...route,
        module: {
          ...module,
          ...(shows && module.default && { default: noted(module.default) }),
          ...(acts &&
            clientAction && {
              clientAction: (args: unknown) =>
                around(() => Promise.resolve(clientAction(args) as Promise<ActionResult>)),
            }),
        },
        children: children?.map(wrap),
      };
    };
    return MEDICATION_ROUTES.map(wrap);
  };

  /** Keeps the live row's results from the screen between `hold()` and `release()`. Call before opening. */
  const holdableRow = () => {
    type Handler = { onResult: (result: unknown) => void };
    type Watch = (
      this: unknown,
      sql: string,
      params: unknown[],
      handler: Handler,
      ...rest: unknown[]
    ) => unknown;
    const { sql: rowSql, params: rowParams } = medicationQuery(LOSARTAN.id);
    const proto = PowerSyncDatabase.prototype as unknown as { watch: Watch };
    const watch = proto.watch;
    let holding = false;
    let held: (() => void)[] = [];
    const spy = vi.spyOn(proto, "watch").mockImplementation(function (
      this: unknown,
      sql,
      params,
      handler,
      ...rest
    ) {
      const isRow = sql === rowSql && params[0] === rowParams[0];
      const onResult = (result: unknown) =>
        isRow && holding ? void held.push(() => handler.onResult(result)) : handler.onResult(result);
      return watch.call(this, sql, params, { ...handler, onResult }, ...rest);
    });
    onTestFinished(() => spy.mockRestore());
    return {
      hold: () => (holding = true),
      /** How many results are waiting. */
      waiting: () => held.length,
      release: () => {
        holding = false;
        for (const hand of held) hand();
        held = [];
      },
    };
  };

  /** Open the page, or the sheet from it with a change not saved, and confirm its Delete. */
  const confirmDelete = async (on: Screen, routes: DeviceRoute[]) => {
    const device = await open(medicationUrl(LOSARTAN.id), { route: routes });
    if (on === "page") await pageAction(TITLE, "Delete");
    else {
      await pageAction(TITLE, "Edit");
      await waitUntil(() => !!FORM(), "the edit sheet");
      await userEvent.fill(await found(() => field("dose")), "2 tablets");
      await userEvent.click(
        await found(() =>
          [...(SHEET()?.querySelectorAll<HTMLElement>("[data-status-actions] button") ?? [])].find(
            (b) => b.textContent?.trim() === "Delete medication",
          ),
        ),
      );
    }
    await waitUntil(() => dialogButton("Delete")?.disabled === false, "the dialog");
    await device.settle();
    visits = [];
    await userEvent.click(await found(() => dialogButton("Delete")));
    return device;
  };

  const refusalShown = () =>
    waitUntil(() => OPEN_DIALOG()?.textContent?.includes(REFUSED), "the refusal's message");
  const deleteAgain = async () => {
    await waitUntil(() => dialogButton("Delete")?.disabled === false, "Delete to be ready again");
    await userEvent.click(await found(() => dialogButton("Delete")));
  };

  /** On the list, gone there once, with the medication gone and nothing asked ("Discard changes?" would hold it). */
  const leftForList = async (device: Awaited<ReturnType<typeof open>>) => {
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
    await device.settle();
    expect(OPEN_DIALOG()).toBeNull();
    expect(visits).toEqual([LIST]);
    expect(listNames("Current medications")).toEqual(SEEDED_CURRENT);
    expect((await medication(device, LOSARTAN.id)).deleted_at).toBeTruthy();
  };

  // The page goes on the row and the sheet on the answer: each is held the other one back, on a second
  // try after a refusal.
  // medication.browser.test.tsx has the page with the row first.
  test("a refused delete stays on the sheet, with its message, and changes nothing; tried again, the live row first and the write's answer after, the sheet leaves for the list", async () => {
    const answer = gate();
    const answered = gate();
    let tries = 0;
    const device = await confirmDelete(
      "sheet",
      routesWith(async (write) => {
        if (++tries === 1) return refused;
        const result = await write();
        await answer.promise;
        answered.resolve();
        return result;
      }),
    );
    await refusalShown();
    await device.settle();
    expect(visits).toEqual([]);
    expect(SHEET()).not.toBeNull();
    expect((await medication(device, LOSARTAN.id)).deleted_at).toBeNull();
    expect(await device.queued()).toEqual([]);

    await deleteAgain();
    await leftForList(device);
    answer.resolve();
    await answered.promise;
    await leftForList(device);
    expect(tries).toBe(2);
  });

  test("a refused delete tried again and written, the write's answer first and the live row after: the page leaves for the list, once", async () => {
    const row = holdableRow();
    let tries = 0;
    const device = await confirmDelete(
      "page",
      routesWith((write) => (++tries === 1 ? Promise.resolve(refused) : write())),
    );
    await refusalShown();
    row.hold();
    await deleteAgain();
    await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");
    await waitUntil(() => row.waiting() > 0, "the live row's result");
    expect(device.location()).toBe(medicationUrl(LOSARTAN.id));
    row.release();
    await leftForList(device);
    expect(tries).toBe(2);
  });

  /** Someone else's delete of it, arriving as a sync would bring it. */
  const deletedByAnother = () => ({
    ...LOSARTAN,
    row: { ...LOSARTAN.row, deleted_at: at(daysAgo(0, 11)) },
  });
  const closeRefused = async () => {
    await refusalShown();
    await userEvent.click(await found(() => dialogButton("Cancel")));
    await waitUntil(() => !OPEN_DIALOG(), "the dialog to close");
  };
  const deletedNotice = () =>
    [...document.querySelectorAll<HTMLElement>("main a")].find(
      (a) => a.textContent?.trim() === "Back to medications",
    );

  test("a refused delete stays on the page, with its message, and changes nothing; then someone else's: the page stays and says it was deleted", async () => {
    const device = await confirmDelete(
      "page",
      routesWith(() => Promise.resolve(refused)),
    );
    await refusalShown();
    await device.settle();
    expect(visits).toEqual([]);
    expect(SHEET()).toBeNull();
    expect((await medication(device, LOSARTAN.id)).deleted_at).toBeNull();
    expect(await device.queued()).toEqual([]);
    await closeRefused();
    await device.sync([deletedByAnother()]);
    await device.settle();
    await waitUntil(() => !!deletedNotice(), "the deleted page");
    await device.settle();
    expect(device.location()).toBe(medicationUrl(LOSARTAN.id));
    expect(visits).toEqual([]);
  });

  test("someone else's delete while one is being sent, its refusal after: the page leaves for the list, once", async () => {
    const answer = gate();
    const answered = gate();
    const device = await confirmDelete(
      "page",
      routesWith(async () => {
        await answer.promise;
        answered.resolve();
        return refused;
      }),
    );
    await device.sync([deletedByAnother()]);
    await leftForList(device);
    answer.resolve();
    await answered.promise;
    await leftForList(device);
  });
});

describe("a viewer", () => {
  test("gets no Add, Edit or status controls, and the sheet URLs show the list with no form", async () => {
    const device = await open(`${LIST}/new?q=lis`, { role: "viewer" });
    await expect.poll(device.location).toBe(`${LIST}?q=lis`);
    expect(FORM()).toBeNull();
    expect(document.querySelector<HTMLElement>("main [data-add-medication]")).toBeNull();
    await device.screen.unmount();

    const edit = await open(`${LIST}/${LISINOPRIL.id}/edit`, { role: "viewer" });
    await expect.poll(edit.location).toBe(LIST);
    expect(listNames("Current medications")).toContain("Lisinopril 10 mg");
    expect(document.querySelector<HTMLElement>("[data-medication-form]")).toBeNull();
    await edit.screen.unmount();

    await open(medicationUrl(LISINOPRIL.id), { role: "viewer" });
    await waitUntil(
      () => !!document.querySelector<HTMLElement>("main [data-medication-history]"),
      "the page",
    );
    expect(document.querySelector<HTMLElement>('main header [data-region="actions"]')).toBeNull();
    expect(document.querySelector<HTMLElement>('main button[aria-label^="Actions for"]')).toBeNull();
  });
});

describe("every few hours", () => {
  /** A moment on the fixed clock's day in the recipient's zone (Los Angeles). */
  const today = (time: string) => zonedInstant("2027-06-09", time, TEST_TIME_ZONE).toISOString();
  /** Every 6 hours from the due time, since 02:00 yesterday: due at 02:00 and 08:00 today, next at 14:00. */
  const MORPHINE = fx.medication({
    name: "Morphine oral solution",
    strength: "10 mg/5 mL",
    dose: "2.5 mL",
    schedule: {
      type: "interval",
      everyMinutes: 360,
      from: "due",
      startsAt: zonedInstant("2027-06-08", "02:00", TEST_TIME_ZONE).toISOString(),
    },
  });
  const MORPHINE_STARTS = zonedInstant("2027-06-08", "02:00", TEST_TIME_ZONE).toISOString();
  /** 08:00's dose, given at 08:05. */
  const GIVEN_AT_8 = fx.dose({
    medicationId: MORPHINE.id,
    occurredAt: at(new Date(today("08:05"))),
    details: JSON.stringify({ medicationId: MORPHINE.id, status: "given", amount: "2.5 mL" }),
  });
  const fromChoice = (value: "due" | "given") =>
    FORM()!.querySelector<HTMLInputElement>(`input[name="intervalFrom"][value="${value}"]`)!;
  const schedule = async (device: Awaited<ReturnType<typeof open>>, id: string) =>
    JSON.parse(String((await medication(device, id)).schedule)) as Record<string, unknown>;

  beforeEach(() => {
    fixClock(CLOCK);
  });

  test("choosing Every few hours shows its fields inline, no overlay; missing hours show the shared schema's message; a save writes the interval, next dose now; choosing Unknown on the next one shows no schedule fields and saves it, its row on the list offers to set one, and Log records a dose now with no scheduled time", async () => {
    const device = await open(`${LIST}/new`);
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.fill(await found(() => field("name")), "Lorazepam");
    await userEvent.click(await found(() => scheduleType("interval")));
    await waitUntil(() => !!field("everyHours"), "the hours");
    expect(FORM()?.querySelector("[data-schedule-times]")).toBeNull();
    expect(fromChoice("due").checked).toBe(true);
    // Nothing to count from yet: the next dose is now, in her zone.
    expect(nextDose()).toBe("2027-06-09T10:00");

    await userEvent.click(submit());
    await expect.poll(() => errorOf("everyHours")).toBeTruthy();
    await expect.poll(() => document.activeElement).toBe(field("everyHours"));
    expect(refused()).toEqual(only("everyHours"));

    await userEvent.fill(await found(() => field("everyHours")), "4");
    await userEvent.click(fromChoice("given"));
    await userEvent.click(submit());
    const id = await savedOpens(device, "Lorazepam");
    expect(await schedule(device, id)).toEqual({
      type: "interval",
      everyMinutes: 240,
      from: "given",
      startsAt: today("10:00"),
    });

    await userEvent.click(getByCss("main a[href$='/medications/list']"));
    await expect.poll(device.location).toBe(LIST);
    await openAddSheet();
    await userEvent.fill(await found(() => field("name")), "Melatonin");
    await userEvent.click(await found(() => scheduleType("unknown")));
    await waitUntil(() => !field("maxPerDay"), "the as-needed fields to go");
    const form = await found(FORM);
    expect(
      ["maxPerDay", "minHours", "everyHours", "time"].filter((n) => form.querySelector(`[name="${n}"]`)),
    ).toEqual([]);
    expect(form.querySelector("[data-schedule-times]")).toBeNull();
    await userEvent.click(submit());
    const melatonin = await savedOpens(device, "Melatonin");
    expect(await schedule(device, melatonin)).toEqual({ type: "unknown" });

    // On the list its row offers to set a schedule, and Log records a dose now with no scheduled time.
    await userEvent.click(getByCss("main a[href$='/medications/list']"));
    await expect.poll(device.location).toBe(LIST);
    const row = () =>
      [...document.querySelectorAll<HTMLElement>("main li[data-medication-id]")].find((li) =>
        li.textContent?.includes("Melatonin"),
      );
    await found(() => row()?.querySelector("[data-set-schedule]"));
    await userEvent.click(await found(() => row()?.querySelector<HTMLElement>("[data-log-as-needed]")));
    const doses = () =>
      device.query<DoseRow>(DOSES_SQL).then((rows) => rows.filter((d) => d.medicationId === melatonin));
    await expect.poll(async () => (await doses()).length).toBe(1);
    const [dose] = await doses();
    expect(dose).toMatchObject({ status: "given", scheduledFor: null });
    const sinceLogged = Date.now() - Date.parse(dose!.occurredAt);
    expect(Math.abs(sinceLogged)).toBeLessThan(60_000);
  });

  test("saving one unchanged keeps its first dose and writes no change entry; editing every 6 hours to 4 saves with the default next dose (the last due time plus 4 hours) and one change entry", async () => {
    const device = await open(medicationUrl(MORPHINE.id), {
      fixtures: [world(), LOSARTAN, LOSARTAN_STARTED, MORPHINE, GIVEN_AT_8],
    });
    await pageAction("Morphine oral solution 10 mg/5 mL", "Edit");
    await waitUntil(() => !!field("everyHours"), "the edit sheet's hours");
    await userEvent.click(submit());
    await expect.poll(() => !!SHEET()).toBe(false);
    await device.settle();
    expect(await schedule(device, MORPHINE.id)).toMatchObject({
      everyMinutes: 360,
      startsAt: MORPHINE_STARTS,
    });
    expect(await changes(device, MORPHINE.id)).toEqual([]);

    await pageAction("Morphine oral solution 10 mg/5 mL", "Edit");
    await waitUntil(() => !!field("everyHours"), "the edit sheet's hours");
    expect(scheduleType("interval").checked).toBe(true);
    expect(field("everyHours")?.value).toBe("6");
    // On its own rule it shows its next open dose: 08:00's is given.
    expect(nextDose()).toBe("2027-06-09T14:00");
    await userEvent.fill(await found(() => field("everyHours")), "4");
    // 08:00, the last due time, plus 4 hours.
    await expect.poll(nextDose).toBe("2027-06-09T12:00");
    // From given it counts from the answer instead (08:05 plus 4 hours); back on due for the save.
    await userEvent.click(fromChoice("given"));
    await expect.poll(nextDose).toBe("2027-06-09T12:05");
    await userEvent.click(fromChoice("due"));
    await userEvent.click(submit());
    await expect.poll(() => !!SHEET()).toBe(false);
    await device.settle();
    expect(await schedule(device, MORPHINE.id)).toEqual({
      type: "interval",
      everyMinutes: 240,
      from: "due",
      startsAt: today("12:00"),
    });
    expect((await changes(device, MORPHINE.id)).map((c) => c.change)).toEqual(["changed"]);
  });
});
