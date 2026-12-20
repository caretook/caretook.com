import type { Route } from "./+types/route";
import type { DeviceRoute } from "../../../../../test/device";

import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { placeChipLabel } from "~/lib/care-periods/periodPlaces";
import { createCarePeriod, removeCarePeriod, updateCarePeriod } from "~/lib/care-periods/carePeriods.sync";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, recipientHome, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { requiredLabels, saysOptional } from "../../../../../test/required";
import * as periods from "./route";
import {
  daysAgo,
  ER,
  errorOf,
  field,
  FORM,
  formButton,
  GROUP,
  HOME_FIRST,
  HOME_NOW,
  HOSPITAL,
  listRows,
  PERIOD_ROUTES,
  PERIODS_URL,
  pickerChip,
  pickPlace,
  REHAB,
  SHEET,
  submit,
  track,
  TRACK_SQL,
} from "./periodWorld";
import { chooseType, chosenType, TYPE_TRIGGER } from "./periodType";
import { dayInZone, FUTURE_DATE_MESSAGE, startOfDay } from "@caretook/data/domain";
import { OTHER_NEEDS_LABEL_ISSUE } from "@caretook/data/schema";
import { textContrast } from "../../../../../test/contrast";

// The periods page and its add sheet (care-periods.mjs's list, add, earlier,
// offline, tie and viewer steps): the track newest first with Now, adding
// with a new place typed in the picker (one local transaction), Other's
// label, the URL's prefills, a date-only start slotting into the track, the
// device refusing a future start and a viewer's writes, two periods with one
// start, and a viewer's list and sheet URL. The device is offline
// throughout, so every write here is an offline write. Another device
// receiving a period is roundtrip.mjs's sync matrix (6b); the server's rules
// are carePeriod.int.test.ts's and syncCarePeriods.int.test.ts's.

/** Back (history −1), as the browser's button does. */
let back = () => {};
function BackProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    back = () => void navigate(-1);
  }, [navigate]);
  return null;
}
function PeriodsWithBack(props: Route.ComponentProps) {
  const Periods = periods.default;
  return (
    <>
      <BackProbe />
      <Periods {...props} />
    </>
  );
}
const ROUTES: DeviceRoute[] = [
  { ...PERIOD_ROUTES[0]!, module: { ...periods, default: PeriodsWithBack } },
  ...PERIOD_ROUTES.slice(1),
];

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: ROUTES, url: PERIODS_URL, fixtures: track(), ...options });

const ADD = () => document.querySelector<HTMLAnchorElement>("main a[data-add-period]");
const listed = (text: string) => listRows().find((r) => r.title?.includes(text));
// The page shows times and days in the recipient's zone; the world's `daysAgo`
// is the device's, which can be another zone.
const dayOf = (d: Date) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TEST_TIME_ZONE, month: "short", day: "numeric" }).format(d);

describe("the periods page", () => {
  test("lists the track newest first, under one h1: only the latest is Now; the hospital shows its place and room, until its end; a date-only start has no time", async () => {
    await open();
    await expect.poll(() => listRows().length).toBe(5);
    const rows = listRows();
    expect(rows.map((r) => r.title)).toEqual([
      "Home",
      "Rehab · Oak Hills Rehab",
      "Hospital · Cardiac unit (4 West)",
      "Emergency room · Riverside ER",
      "Home",
    ]);
    expect(rows.map((r) => r.current)).toEqual([true, false, false, false, false]);
    expect(rows[0]?.dates).toMatch(/– now · day \d+$/);
    const hospital = rows.find((r) => r.id === HOSPITAL.id)!;
    expect(hospital.place).toBe("Riverside General Hospital, Room 412, bed B");
    // The page writes the clock by the locale (AM and PM here); `Intl` puts a narrow no-break space before it.
    const hospitalTime = new Intl.DateTimeFormat("en-US", {
      timeZone: TEST_TIME_ZONE,
      hour: "numeric",
      minute: "2-digit",
    })
      .format(new Date(HOSPITAL.row.started_at as string))
      .replace(/[\u00a0\u202f ]/, "[\\s\\u00a0\\u202f]");
    expect(hospital.dates).toMatch(new RegExp(`^\\w{3} \\d+, ${hospitalTime} – until \\w{3} \\d+ · 7 days$`));
    const first = rows.at(-1)!;
    expect(first.id).toBe(HOME_FIRST.id);
    expect(first.dates).toMatch(/^\w{3} \d+(, \d{4})? – until/);
    expect(first.dates.split("–")[0]).not.toMatch(/\d:\d/);
    // The list is one bordered box, each period marked by an icon chip.
    const box = getComputedStyle(document.querySelector<HTMLElement>("main [data-period-list]")!);
    expect(box.borderTopWidth).toBe("1px");
    expect(box.borderTopLeftRadius).not.toBe("0px");
    for (const row of rows)
      expect(document.querySelector(`[data-period="${row.id}"] [data-icon-chip]`)).not.toBeNull();
    // Each row opens its period.
    const link = document.querySelector(`[data-period="${HOSPITAL.id}"] a`)!;
    expect(link.getAttribute("href")).toBe(`${PERIODS_URL}/${HOSPITAL.id}`);
    // The page title is one h1.
    await expect.element(page.getByRole("heading", { level: 1, name: "Care periods" })).toBeVisible();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
  });

  test("a period at a place deleted from the directory reads greyed Removed place, never its name", async () => {
    const place = fx.provider({ name: "Hillcrest Clinic", type: "practice", deletedAt: at(daysAgo(1)) });
    const stay = fx.period({
      type: "rehab",
      placeProviderId: place.id,
      placeDetail: "Room 3",
      startedAt: at(daysAgo(4)),
    });
    await open({ fixtures: [place, stay] });
    await expect.poll(() => listRows().find((r) => r.id === stay.id)?.place).toBe("Removed place, Room 3");
    const shown = document.querySelector(`[data-period="${stay.id}"] [data-period-place] > span`);
    expect(shown?.classList.contains("text-faint")).toBe(true);
  });

  test("a group with no periods says so, and a writer gets the header's +, Add period", async () => {
    await open({ fixtures: [] });
    await expect.element(getByCss("main [data-periods-empty]")).toBeVisible();
    const add = page.getByRole("link", { name: "Add period" });
    await expect.element(add).toHaveAttribute("title", "Add period");
    expect(add.element()).toBe(ADD());
    expect(add.element().textContent.trim()).toBe("");
    expect([...document.querySelectorAll("main header a, main header button")].at(-1)).toBe(add.element());
  });
});

describe("adding a period", () => {
  test("Add period opens the sheet over the list; Other needs a label; a new place from the picker; saving lists it first as Now with its place and room, ends the one before, and writes the place with it in one transaction", async () => {
    const device = await open();
    await userEvent.click(await found(ADD));
    await waitUntil(() => !!FORM(), "the add sheet");
    expect(device.location()).toBe(`${PERIODS_URL}/new`);
    expect(document.querySelector("main [data-period-list]")).not.toBeNull();
    await expect.element(formButton("Save period")).toHaveAttribute("type", "submit");
    await expect.element(formButton("Cancel")).toBeVisible();

    // Other with no label: the field says so.
    await chooseType("Other");
    await userEvent.click(submit());
    await expect.poll(() => errorOf("label")).toBe(OTHER_NEEDS_LABEL_ISSUE.message);

    await chooseType("Hospital");
    await userEvent.fill(await found(() => field("label")), "Ward 7");
    await pickPlace("Lakeview Medical", 'Add "Lakeview Medical" as a new place');
    await expect.poll(pickerChip).toBe(placeChipLabel("Lakeview Medical", { isNew: true }));
    await userEvent.fill(await found(() => field("placeDetail")), "Room 7");
    await userEvent.click(submit());

    await expect.poll(() => !SHEET() && device.location()).toBe(PERIODS_URL);
    await device.settle();
    const [top, previous] = listRows();
    expect(top).toMatchObject({
      title: "Hospital · Ward 7",
      current: true,
      place: "Lakeview Medical, Room 7",
    });
    expect(top?.dates).toMatch(/– now · day 1$/);
    expect(previous).toMatchObject({ id: HOME_NOW.id, current: false });
    expect(previous?.dates).toMatch(/until/);

    // The place is a practice in the directory, written first, in the period's transaction.
    const crud = await device.query<{ tx_id: number; data: string }>(
      "SELECT tx_id, data FROM ps_crud ORDER BY id",
    );
    const ops = crud.map((r) => ({
      tx: r.tx_id,
      ...(JSON.parse(r.data) as { type: string; id: string; data: Record<string, unknown> }),
    }));
    expect(ops.map((o) => o.type)).toEqual(["provider", "care_period"]);
    expect(ops[0]?.tx).toBe(ops[1]!.tx);
    expect(ops[0]?.data).toMatchObject({ type: "practice", name: "Lakeview Medical" });
    expect(ops[1]?.data).toMatchObject({
      type: "hospital",
      label: "Ward 7",
      place_detail: "Room 7",
      place_provider_id: ops[0]!.id,
    });
  });

  test("the Add sheet names the recipient's City, State in its zone note", async () => {
    await open({
      fixtures: [
        ...track(),
        fx.recipient({ timeZone: "America/Chicago" }),
        recipientHome({ city: "Springfield", state: "IL" }),
      ],
    });
    await userEvent.click(await found(ADD));
    await waitUntil(() => !!FORM(), "the add sheet");
    await expect.poll(() => FORM()?.textContent).toContain("Times are in Springfield, IL time");
  });

  test("Cancel and Back each close it onto the list, writing nothing", async () => {
    const device = await open();
    const closes: [string, () => Promise<void>][] = [
      ["Cancel", () => userEvent.click(formButton("Cancel"))],
      ["Back", () => Promise.resolve(back())],
    ];
    for (const [how, close] of closes) {
      // The list (and Add) can render after open(), or after a close, on a loaded machine.
      await waitUntil(() => !!ADD(), `Add before ${how}`);
      await userEvent.click(await found(ADD));
      await waitUntil(() => !!FORM(), `the sheet before ${how}`);
      await close();
      await expect.poll(() => !SHEET() && device.location(), { message: how }).toBe(PERIODS_URL);
    }
    expect(await device.queued()).toEqual([]);
  });

  test("the URL's type and date-only prefills fill the sheet; an earlier date-only period slots into the track by its start, with no time, and the period before it ends that day; a deep link closes to the list", async () => {
    // A week back: between the rehab stay (12 days back) and the current Home (5 days back).
    const prefill = daysAgo(7);
    // A date-only start is the first moment of that instant's day in the recipient's zone.
    const start = startOfDay(dayInZone(prefill, TEST_TIME_ZONE), TEST_TIME_ZONE);
    const device = await open({
      url: `${PERIODS_URL}/new?type=rehab&startedAt=${encodeURIComponent(prefill.toISOString())}&dateOnly=1`,
    });
    await waitUntil(() => !!FORM(), "the add sheet");
    expect(chosenType()).toBe("rehab");
    expect(field("dateOnly")?.checked).toBe(true);
    await userEvent.fill(await found(() => field("label")), "Short stay");
    await userEvent.click(submit());
    await expect.poll(() => !SHEET() && device.location()).toBe(PERIODS_URL);
    await device.settle();

    const rows = listRows();
    const i = rows.findIndex((r) => r.title === "Rehab · Short stay");
    expect(i).toBe(1);
    expect(rows[i]?.current).toBe(false);
    expect(rows[i]?.dates.split("–")[0]).not.toMatch(/\d:\d/);
    expect(rows[0]).toMatchObject({ id: HOME_NOW.id, current: true });
    const [stored] = await device.query<{ date_only: number; started_at: string }>(
      "SELECT date_only, started_at FROM care_period WHERE label = 'Short stay'",
    );
    expect(stored?.date_only).toBe(1);
    expect(new Date(stored?.started_at ?? 0).getTime()).toBe(start.getTime());
    // The rehab stay before it now ends that day.
    expect(rows[i + 1]?.id).toBe(REHAB.id);
    expect(rows[i + 1]?.dates).toContain(`until ${dayOf(start)}`);
  });

  test("a start with a blank part isn't saved as the earlier one: the field says so", async () => {
    await open({ url: `${PERIODS_URL}/${REHAB.id}/edit` });
    const part = await found(() =>
      document.querySelector<HTMLElement>(
        '[data-period-form] [data-period-start] [role="spinbutton"][data-type="day"]',
      ),
    );
    await userEvent.click(part);
    await userEvent.keyboard("{Backspace}{Backspace}");
    await expect.poll(() => part.dataset.placeholder).toBeDefined();
    await userEvent.click(submit());
    await expect
      .poll(() => document.querySelector('[data-period-start] [aria-invalid="true"]'))
      .not.toBeNull();
    expect(SHEET()).not.toBeNull();
    expect(document.activeElement).toBe(part);
  });

  test("an earlier dated period between two others: the one before it now ends at its start", async () => {
    const start = daysAgo(15, 9);
    const device = await open({
      url: `${PERIODS_URL}/new?type=other&startedAt=${encodeURIComponent(start.toISOString())}`,
    });
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.fill(await found(() => field("label")), "Daughter's house");
    await userEvent.click(submit());
    await expect.poll(() => !SHEET() && device.location()).toBe(PERIODS_URL);
    await device.settle();
    const ids = listRows().map((r) => r.id);
    const mine = listRows().find((r) => r.title === "Daughter's house")!;
    // Between the rehab stay (12 days back) and the hospital (19 days back).
    expect(ids.indexOf(mine.id)).toBe(ids.indexOf(REHAB.id) + 1);
    expect(ids.indexOf(HOSPITAL.id)).toBe(ids.indexOf(mine.id) + 1);
    expect(listRows().find((r) => r.id === HOSPITAL.id)?.dates).toContain(`until ${dayOf(start)}`);
  });

  test("two periods with one start (one from another device) both stay, in (started_at, created_at, id) order", async () => {
    const start = at(daysAgo(1));
    const fromThere = fx.period({
      type: "emergency",
      label: "Tie B",
      startedAt: start,
      dateOnly: 1,
      createdAt: at(new Date(Date.now() + 60_000)),
    });
    const device = await open({
      url: `${PERIODS_URL}/new?type=hospital&startedAt=${encodeURIComponent(daysAgo(1).toISOString())}&dateOnly=1`,
    });
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.fill(await found(() => field("label")), "Tie A");
    await userEvent.click(submit());
    await expect.poll(() => listed("Tie A") && !SHEET()).toBeTruthy();
    await device.sync(fromThere);
    await device.settle();

    // Newest first on the page: B (created later) above A.
    const shown = listRows()
      .filter((r) => r.title?.includes("Tie"))
      .map((r) => r.title);
    expect(shown).toEqual(["Emergency room · Tie B", "Hospital · Tie A"]);
    const local = await device.query<{ label: string }>(TRACK_SQL, [GROUP]);
    expect(local.map((r) => r.label).filter((l) => l?.startsWith("Tie"))).toEqual(["Tie A", "Tie B"]);
    // The earlier-created one has zero length and still shows.
    expect(listRows().find((r) => r.title === "Hospital · Tie A")?.dates).toMatch(/Less than a day$/);
  });
});

// The kind is a dropdown of the ten types, each with its icon, one ticked.
describe("the type choice", () => {
  test("at 360: a trigger with the chosen kind's name; the list is as wide as it, ten kinds with icons, one ticked", async () => {
    await open({ url: `${PERIODS_URL}/new`, width: 360 });
    const trigger = await found(TYPE_TRIGGER);
    expect(page.getByRole("button", { name: "Where is care now?: Choose one" }).element()).toBe(trigger);
    expect(chosenType()).toBe("");
    await userEvent.click(trigger);
    const items = page.getByRole("menuitemradio");
    await expect.poll(() => items.elements()).toHaveLength(10);
    const rows = items.elements();
    for (const row of rows) expect(row.querySelector("svg"), row.textContent ?? "").not.toBeNull();
    const menu = rows[0]!.closest<HTMLElement>('[role="menu"]')!;
    expect(Math.round(menu.getBoundingClientRect().width)).toBe(
      Math.round(trigger.getBoundingClientRect().width),
    );
    expect(menu.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    expect(rows.filter((r) => r.getAttribute("aria-checked") === "true")).toHaveLength(0);

    await userEvent.click(page.getByRole("menuitemradio", { name: "Hospital", exact: true }));
    await expect.poll(chosenType).toBe("hospital");
    expect(trigger.textContent).toContain("Hospital");
    await expect.poll(() => document.activeElement).toBe(trigger);
    await userEvent.click(trigger);
    await expect.element(page.getByRole("menuitemradio", { name: "Hospital", exact: true })).toBeChecked();
  });

  test("the edit sheet chooses the period's type and keeps its footer names: Cancel and Save changes", async () => {
    await open({ url: `${PERIODS_URL}/${REHAB.id}/edit` });
    await found(TYPE_TRIGGER);
    await expect.element(formButton("Save changes")).toHaveAttribute("type", "submit");
    await expect.element(formButton("Cancel")).toBeVisible();
    expect(chosenType()).toBe("rehab");
  });
});

// The place, unit and room fold away for Home (or no pick yet) unless the period has them.
describe("the place fields", () => {
  const place = () => document.querySelector<HTMLElement>("[data-period-form] [data-period-place]");

  test("hidden for Home on add and before a pick, shown for another kind; shown when editing a period that has a place", async () => {
    await open({ url: `${PERIODS_URL}/new?type=home` });
    await found(place);
    expect(place()?.inert).toBe(true);
    await chooseType("Hospital");
    await expect.poll(() => place()?.inert).toBe(false);
    await chooseType("Home");
    await expect.poll(() => place()?.inert).toBe(true);
  });

  test("a place refused after switching to Home opens them again, with its error", async () => {
    await open({ url: `${PERIODS_URL}/new` });
    await found(place);
    await chooseType("Hospital");
    const long = "Lakeview Medical ".repeat(13);
    await pickPlace(long, `Add "${long.trim()}" as a new place`);
    await chooseType("Home");
    await expect.poll(() => place()?.inert).toBe(true);
    await userEvent.click(submit());
    await expect.poll(() => place()?.inert).toBe(false);
    expect(document.querySelector("[data-period-place] [data-picker-error]")?.textContent).toBeTruthy();
  });

  test("an unpicked kind hides them too", async () => {
    await open({ url: `${PERIODS_URL}/new` });
    await found(place);
    expect(place()?.inert).toBe(true);
  });

  test("editing the hospital stay, which has a unit and room, shows them; a Home with none hides them", async () => {
    await open({ url: `${PERIODS_URL}/${HOSPITAL.id}/edit` });
    await found(place);
    expect(place()?.inert).toBe(false);
    expect(field("label")?.value).toBe("Cardiac unit (4 West)");
    expect(field("placeDetail")?.value).toBe("Room 412, bed B");
  });

  test("editing a Home with no place keeps them folded", async () => {
    await open({ url: `${PERIODS_URL}/${HOME_NOW.id}/edit` });
    await found(place);
    expect(place()?.inert).toBe(true);
  });
});

describe("required fields (B-801)", () => {
  test("the add sheet marks the type and the start, and the unit or name only for Other; no label says optional; arrow keys move the choice", async () => {
    await open({ url: `${PERIODS_URL}/new` });
    await found(TYPE_TRIGGER);
    expect(requiredLabels(FORM())).toEqual(["Where is care now?", "Started"]);
    expect(saysOptional(FORM())).toBe(false);
    await expect.poll(() => field("label")?.hasAttribute("aria-required")).toBe(false);

    await chooseType("Other");
    await expect
      .poll(() => requiredLabels(FORM()))
      .toEqual(["Where is care now?", "Unit or name", "Started"]);
    await expect.poll(() => field("label")?.getAttribute("aria-required")).toBe("true");

    await chooseType("Hospital");
    await expect.poll(() => requiredLabels(FORM())).toEqual(["Where is care now?", "Started"]);
    expect(saysOptional(FORM())).toBe(false);

    await chooseType("Hospice facility");
    // ArrowUp opens the list on its last kind, Other; Enter picks it.
    const focusedItem = () =>
      document.activeElement?.getAttribute("role") === "menuitemradio"
        ? document.activeElement.textContent
        : null;
    await expect.poll(() => document.activeElement).toBe(TYPE_TRIGGER());
    await userEvent.keyboard("{ArrowUp}");
    await expect.poll(focusedItem).toBe("Other");
    await userEvent.keyboard("{Enter}");
    await expect.poll(chosenType).toBe("other");
    await expect.poll(() => document.activeElement).toBe(TYPE_TRIGGER());
    await expect
      .poll(() => requiredLabels(FORM()))
      .toEqual(["Where is care now?", "Unit or name", "Started"]);
  });
});

describe("the device's writes", () => {
  test("refuses a future start, on startedAt", async () => {
    const device = await open();
    const future = await createCarePeriod(device.db, GROUP, {
      type: "home",
      startedAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect(future).toMatchObject({
      ok: false,
      issues: [{ path: "startedAt", message: FUTURE_DATE_MESSAGE }],
    });
    expect(await device.queued()).toEqual([]);
  });

  test("a viewer's device refuses every write", async () => {
    const device = await open({ role: "viewer" });
    const results = [
      await createCarePeriod(device.db, GROUP, { type: "home", startedAt: new Date().toISOString() }),
      await updateCarePeriod(device.db, HOSPITAL.id, { label: "Nope" }),
      await removeCarePeriod(device.db, HOSPITAL.id),
    ];
    expect(results.map((r) => r.ok)).toEqual([false, false, false]);
    expect(await device.queued()).toEqual([]);
  });
});

describe("a viewer", () => {
  test("sees the list without Add period", async () => {
    await open({ role: "viewer" });
    expect(listRows()).toHaveLength(5);
    expect(ADD()).toBeNull();
    await expect.element(page.getByText(/You can view this list/)).toBeVisible();
  });

  test.each([
    ["periods/new", `${PERIODS_URL}/new`],
    ["a period's edit URL", `${PERIODS_URL}/${ER.id}/edit`],
  ])("%s sends them to the list", async (_, url) => {
    const device = await open({ role: "viewer", url });
    await expect.poll(device.location).toBe(PERIODS_URL);
    expect(SHEET()).toBeNull();
  });
});

describe("the edit sheet's URL", () => {
  const OTHER_GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b09";
  const gone = fx.period({
    type: "rehab",
    label: "Gone",
    startedAt: at(daysAgo(2)),
    deletedAt: at(daysAgo(1)),
  });
  const elsewhere = fx.period({ groupId: OTHER_GROUP, type: "home", startedAt: at(daysAgo(2)) });

  test.each([
    ["a deleted period", gone.id],
    ["another group's period", elsewhere.id],
    ["a missing period", "7e1c9a40-2b6d-4f3e-8a15-000000000000"],
  ])("%s sends a writer to the list", async (_, id) => {
    const device = await open({ url: `${PERIODS_URL}/${id}/edit`, fixtures: [...track(), gone, elsewhere] });
    await expect.poll(device.location).toBe(PERIODS_URL);
    expect(SHEET()).toBeNull();
  });

  test("a period deleted on another device while its sheet is open closes the sheet onto the list", async () => {
    const device = await open({ url: `${PERIODS_URL}/${REHAB.id}/edit` });
    await waitUntil(() => !!FORM(), "the edit sheet");
    await device.sync(fx.period({ ...rowOf(REHAB), deletedAt: at() }));
    await expect.poll(() => !SHEET() && device.location()).toBe(PERIODS_URL);
  });

  test("deleted on another device after an edit, the sheet closes without asking (B-602)", async () => {
    const device = await open({ url: `${PERIODS_URL}/${REHAB.id}/edit` });
    const label = await found(() => FORM()?.querySelector<HTMLInputElement>('input[name="label"]'));
    await userEvent.fill(page.elementLocator(label), "Changed here");
    await device.sync(fx.period({ ...rowOf(REHAB), deletedAt: at() }));
    await expect.poll(() => !SHEET() && device.location()).toBe(PERIODS_URL);
    expect(document.querySelector("dialog[open]")).toBeNull();
  });
});

/** A fixture's row back as builder values (camelCase), to sync a changed copy. */
const rowOf = (f: ReturnType<typeof fx.period>) => {
  const r = f.row as Record<string, unknown>;
  return {
    id: f.id,
    groupId: r.group_id as string,
    recipientId: r.recipient_id as string,
    type: r.type as "rehab",
    label: r.label as string | null,
    startedAt: r.started_at as string,
    dateOnly: r.date_only as number,
    createdAt: r.created_at as string,
  };
};

test.each(["light", "dark"] as const)(
  "a period's icon reads at 3:1 on what it sits on (%s)",
  async (theme) => {
    await open({ theme });
    const icon = await found(() => document.querySelector("[data-period-list] a [data-icon-chip] > svg"));
    const contrast = textContrast(icon);
    expect(contrast).toBeGreaterThanOrEqual(3);
  },
);
