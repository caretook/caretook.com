import type { SeriesEditChange } from "@caretook/data/series";
import type { Device } from "../../../../../test/device";
import type { Fixture } from "../../../../../test/fixtures";

import { frame } from "@caretook/data/i18n";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Locator } from "vitest/browser";

import { page, userEvent } from "vitest/browser";
import { fixClock, found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import {
  entryMember,
  entryNeed,
  fx,
  recordTag,
  series,
  seriesRole,
  tag,
  TEST_GROUP,
} from "../../../../../test/fixtures";
import { openDevice } from "../../../../../test/device";
import { clearRecentActions, recentActions } from "../../../../lib/app-shell/recentActions";
import { applySeriesEdit, restoreSeriesLater } from "../../../../lib/appointments/series.sync";
import { updateEntry } from "../../../../lib/timeline/timeline.sync";
import {
  dialogButton,
  entryUrl,
  fromNow,
  itemEl,
  laTime,
  menuItem,
  menuItems,
  NOW,
  openPlanner,
  rowActions,
  SAM,
  TIMELINE_URL,
  TRAN,
} from "./plannerWorld";
import { pickTime } from "../../../../../test/timeSelect";
import { deviceTime } from "../../../../../test/zone";

// Editing a series on the test device: the
// SeriesScopeDialog before Edit, Cancel, Reschedule and Delete on a series
// visit's ⋯ (Upcoming, the timeline and the entry page), and before an edit
// typed on a visit's page; both choices of each; the series sheet for "This
// and later". Every write is local. The plans themselves are
// seriesEdit.test.ts's; the upload of a split is syncSeriesEdit.int.test.ts's.
// A This and later change's Undo (`restoreSeriesLater`) puts back what the
// change did, or changes nothing once someone has built on it; most of that is
// read on a device with no screen. That the server takes it is
// syncRestoreSeries.int.test.ts's. The clock is Upcoming's: Wed 2026-11-18, 10:00 AM in Los Angeles.

/** The planner with the series and its people alone: the world's other events would only be drawn again at each write. */
const openSeries = ({ extra = [], ...options }: Parameters<typeof openPlanner>[0] = {}) =>
  openPlanner({ fixtures: [SAM, TRAN, extra], ...options });

const ENTRY_MENU = 'main header [data-region="actions"] button[aria-label^="Actions for"]';
const SCOPE = () => document.querySelector<HTMLDialogElement>("dialog[open][data-series-scope]");
const SHEET = () => document.querySelector<HTMLFormElement>("[data-series-edit]");
const TITLE = () => document.querySelector<HTMLTextAreaElement>("main header textarea");

/** Dialysis, Mon Wed Fri 6:00 for 4 h, since Mon 16 Nov, with its visits through Fri 27 Nov. */
const DIALYSIS = series({ startsOn: "2026-11-16", title: "Dialysis" });
const visit = (days: number, day: string) =>
  fx.event({
    title: "Dialysis",
    occurredAt: laTime(days, 6),
    endsAt: laTime(days, 10),
    seriesId: DIALYSIS.id,
    seriesDay: day,
    text: "",
  });
const DIALYSIS_RULE = "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR";
const MON_16 = visit(-2, "2026-11-16");
const WED_18 = visit(0, "2026-11-18"); // 6:00 today: already started.
const FRI_20 = visit(2, "2026-11-20");
const MON_23 = visit(5, "2026-11-23");
const WED_25 = visit(7, "2026-11-25");
const FRI_27 = visit(9, "2026-11-27");
/** Not in `SERIES`: one more, for a cancel of Fri 27 and later to drop. */
const MON_30 = visit(12, "2026-11-30");
const SERIES = [DIALYSIS, MON_16, WED_18, FRI_20, MON_23, WED_25, FRI_27];

type Row = {
  id: string;
  title: string | null;
  occurred_at: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
  series_id: string | null;
  series_day: string | null;
  series_detached: number | null;
  deleted_at: string | null;
};
const entry = async (device: Pick<Device, "query">, id: string) =>
  (await device.query<Row>("SELECT * FROM timeline_entry WHERE id = ?", [id]))[0]!;
const ruleOf = async (device: Pick<Device, "query">, id: string) =>
  (
    await device.query<{ rule: string; deleted_at: string | null }>(
      "SELECT rule, deleted_at FROM appointment_series WHERE id = ?",
      [id],
    )
  )[0]!;
const seriesCount = async (device: Device) =>
  (await device.query<{ n: number }>("SELECT COUNT(*) AS n FROM appointment_series"))[0]!.n;

const openMenu = async (button: Locator) => {
  await userEvent.click(button);
  await expect.poll(() => menuItems().length).toBeGreaterThan(0);
  return menuItems();
};
const rowMenu = (id: string) => openMenu(rowActions(id));
/** Pick a menu item, then a choice in the scope dialog. */
const pick = async (item: string, choice: "Only this visit" | "This and later visits" | "Cancel") => {
  await userEvent.click(menuItem(item));
  await found(SCOPE);
  await userEvent.click(dialogButton(choice));
  await expect.poll(SCOPE).toBeNull();
};
const confirmReason = async (reason: string) => {
  const input = await found(() =>
    document.querySelector<HTMLInputElement>("dialog[open] [data-cancel-reason]"),
  );
  await userEvent.fill(input, reason);
  await userEvent.click(dialogButton("Cancel event"));
  await expect.poll(() => document.querySelector("dialog[open]")).toBeNull();
};

beforeEach(() => fixClock(NOW));
afterEach(() => {
  vi.useRealTimers();
  clearRecentActions();
});

/** `Intl` puts a narrow no-break space before AM and PM; read it as a plain one. */
const plain = (text: string | null | undefined) => text?.replace(/[\u00a0\u202f]/g, " ");

describe("the scope dialog in Upcoming", () => {
  test("a viewer's ⋯ has neither Edit nor a dialog", async () => {
    await openSeries({ extra: SERIES, role: "viewer" });
    expect(await rowMenu(FRI_20.id)).toEqual(["Remind me", "Print", "Copy link"]);
    expect(SCOPE()).toBeNull();
  });

  test("a series visit's ⋯ starts with Edit; the question is a ChoiceDialog: a delete shows the danger tones, an edit the plain ones; Cancel changes nothing; Edit, only this visit opens the page", async () => {
    /** A theme colour read off a probe with this class. */
    const token = (cls: string, prop: "backgroundColor" | "color") => {
      const probe = document.createElement("div");
      probe.className = cls;
      document.body.append(probe);
      const value = getComputedStyle(probe)[prop];
      probe.remove();
      return value;
    };
    const look = (text: string) => {
      const style = getComputedStyle(dialogButton(text).element());
      return { background: style.backgroundColor, color: style.color };
    };
    const device = await openSeries({ extra: SERIES });
    expect(await rowMenu(FRI_20.id)).toEqual([
      "Edit",
      "Manage tags",
      "Prepare for this visit",
      "Reschedule",
      "Cancel event",
      "Remind me",
      "Print",
      "Copy link",
      "Delete",
    ]);
    await userEvent.click(menuItem("Delete"));
    const dialog = page.getByRole("dialog", { name: "Delete a repeating event" });
    await expect.element(dialog).toBeVisible();
    await expect.element(dialog).toHaveAccessibleDescription(/Delete only this visit/);
    await expect.poll(() => look("Only this visit").background).toBe(token("bg-error", "backgroundColor"));
    expect(look("This and later visits").color).toBe(token("text-error-ink", "color"));
    await userEvent.click(dialogButton("Cancel"));
    await expect.poll(SCOPE).toBeNull();
    expect((await entry(device, FRI_20.id)).deleted_at).toBeNull();
    expect(await device.queued()).toEqual([]);

    await rowMenu(FRI_20.id);
    await userEvent.click(menuItem("Edit"));
    await expect.element(page.getByRole("dialog", { name: "Change a repeating event" })).toBeVisible();
    // The pointer is still where Edit was, now over this button: rest it on the title to read the unhovered tone.
    await userEvent.hover(page.getByRole("heading", { name: "Change a repeating event" }));
    await expect.poll(() => look("Only this visit").background).toBe(token("bg-primary", "backgroundColor"));
    expect(look("This and later visits").color).not.toBe(token("text-error-ink", "color"));
    await userEvent.click(dialogButton("Only this visit"));
    await expect.poll(() => device.location()).toBe(entryUrl(FRI_20.id));
  });

  // Delete, only this visit and this and later: "Undo of a This and later delete"'s first and last tests.

  test("the repeat mark sits beside the time, on its one line; Reschedule, only this visit, just moving it: that visit moves a day and is detached, the rest stay; Cancel, only this visit: the reason, then that visit cancelled and detached; Cancel, this and later: this visit cancelled, later ones gone, the series ended; Reschedule, this and later, opens the series sheet", async () => {
    const device = await openSeries({ extra: [...SERIES, MON_30] });
    const when = (await found(() => itemEl(MON_23.id))).querySelector("[data-when]")?.getBoundingClientRect();
    const mark = itemEl(MON_23.id)
      ?.querySelector("[data-when-line] [data-repeat-mark]")
      ?.getBoundingClientRect();
    expect(mark?.left).toBeGreaterThanOrEqual(when?.right ?? Infinity);
    expect(mark?.top).toBeLessThan(when?.bottom ?? 0);
    expect(mark?.bottom).toBeGreaterThan(when?.top ?? Infinity);

    await rowMenu(FRI_20.id);
    await pick("Reschedule", "Only this visit");
    const sheet = await found(() => document.querySelector<HTMLFormElement>("[data-reschedule-sheet]"));
    (await found(() => sheet.querySelector<HTMLElement>('[data-type="day"]'))).focus();
    await userEvent.keyboard("{ArrowUp}");
    const keep = await found(() => sheet.querySelector<HTMLInputElement>("[data-keep-old]"));
    if (keep.checked) await userEvent.click(keep);
    await userEvent.click(getByCss('[data-reschedule-sheet] button[type="submit"]'));
    await expect.poll(() => document.querySelector("[data-reschedule-sheet]")).toBeNull();
    await device.settle();
    const moved = await entry(device, FRI_20.id);
    expect(moved).toMatchObject({ series_id: DIALYSIS.id, series_day: "2026-11-20", series_detached: 1 });
    expect(moved.occurred_at).toMatch(/^2026-11-21/);
    expect((await entry(device, MON_23.id)).series_detached).not.toBe(1);

    await rowMenu(MON_23.id);
    await pick("Cancel event", "Only this visit");
    await confirmReason("Clinic closed");
    // The dialog closes before the cancel's reads and write run, so settle can go quiet first: poll the row.
    await expect
      .poll(() => entry(device, MON_23.id))
      .toMatchObject({
        cancel_reason: "Clinic closed",
        series_detached: 1,
        series_id: DIALYSIS.id,
      });
    expect((await entry(device, WED_25.id)).cancelled_at).toBeNull();

    // Stored before it's drawn: the cancelled row's redraw moves the rows below it.
    await device.settle();
    await rowMenu(FRI_27.id);
    await pick("Cancel event", "This and later visits");
    await confirmReason("PT finished");
    await expect
      .poll(async () => (await ruleOf(device, DIALYSIS.id)).rule)
      .toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;UNTIL=20261126");
    expect(await entry(device, FRI_27.id)).toMatchObject({
      cancel_reason: "PT finished",
      series_detached: 1,
    });
    expect((await entry(device, MON_30.id)).deleted_at).not.toBeNull();
    expect((await entry(device, WED_25.id)).cancelled_at).toBeNull();

    await device.settle();
    await rowMenu(WED_25.id);
    await pick("Reschedule", "This and later visits");
    await found(SHEET);
  });

  test("Edit, this and later: the sheet prefilled; a new time moves this and later visits onto a new series", async () => {
    const device = await openSeries({ extra: SERIES });
    await rowMenu(FRI_20.id);
    await pick("Edit", "This and later visits");
    const sheet = await found(SHEET);
    const field = (name: string) => sheet.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
    expect(field("title").value).toBe("Dialysis");
    expect(field("startTime").value).toBe("06:00");
    expect(field("endTime").value).toBe("10:00");
    expect(sheet.querySelector<HTMLSelectElement>('select[name="repeat"]')?.value).toBe("weekly");
    expect(plain(sheet.querySelector("[data-repeat-text]")?.textContent)).toBe(
      "Every Mon, Wed, Fri at 6:00 AM",
    );

    // Each time has TimeSelect's room (w-48), so Spanish "12 p.m." shows whole (B-3120).
    const room = (name: string) =>
      field(name).closest("[data-time-select]")?.getBoundingClientRect().width ?? 0;
    expect(room("startTime")).toBeGreaterThanOrEqual(192);
    expect(room("endTime")).toBeGreaterThanOrEqual(192);

    await pickTime(() => field("startTime"), "07:00");
    await pickTime(() => field("endTime"), "11:00");
    await userEvent.click(getByCss("[data-series-edit] button").filter({ hasText: /^Save$/ }));
    await expect.poll(SHEET).toBeNull();
    await device.settle();

    expect(await seriesCount(device)).toBe(2);
    expect((await ruleOf(device, DIALYSIS.id)).rule).toBe(
      "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;UNTIL=20261119",
    );
    const moved = await entry(device, FRI_20.id);
    expect(moved.series_id).not.toBe(DIALYSIS.id);
    expect(moved.series_day).toBe("2026-11-20");
    // 7:00 in Los Angeles is 15:00 UTC.
    expect(moved.occurred_at).toMatch(/^2026-11-20[T ]15:00/);
    expect((await entry(device, MON_23.id)).series_id).toBe(moved.series_id);
    // Past visits stay on the old series, as they were.
    expect(await entry(device, WED_18.id)).toMatchObject({ series_id: DIALYSIS.id });
    expect((await entry(device, WED_18.id)).occurred_at).toMatch(/^2026-11-18[T ]14:00/);
    await expect
      .poll(() => itemEl(MON_23.id)?.querySelector("[data-when]")?.textContent ?? "")
      // In the viewer's zone: 7:00 AM here, 10:00 AM in New York.
      .toMatch(new RegExp(`^${deviceTime("2026-11-23T15:00:00Z")}`));

    await toastUndo(`[data-series-changed="${DIALYSIS.id}"]`);
    await expect.poll(async () => (await ruleOf(device, DIALYSIS.id)).rule).toBe(DIALYSIS_RULE);
    for (const [v, day] of [
      [FRI_20, "2026-11-20"],
      [MON_23, "2026-11-23"],
    ] as const) {
      const back = await entry(device, v.id);
      expect(back).toMatchObject({ series_id: DIALYSIS.id, series_day: day, series_detached: 0 });
      expect(back.occurred_at).toMatch(new RegExp(`^${day}[T ]14:00`));
    }
    expect((await ruleOf(device, moved.series_id ?? "")).deleted_at).not.toBeNull();
  });
});

describe("on the timeline", () => {
  test("an upcoming visit's ⋯ asks; one that has started doesn't (it goes at once)", async () => {
    const device = await openSeries({ url: TIMELINE_URL, extra: SERIES });
    const rowActions = (id: string) =>
      getByCss(`main li:has(a[href$="/entries/${id}"]) button[aria-label^="Actions for"]`);
    await openMenu(rowActions(WED_18.id));
    expect(menuItems()).not.toContain("Edit");
    await userEvent.click(menuItem("Delete"));
    await expect
      .poll(
        async () =>
          (
            await device.query<{ gone: number }>(
              `SELECT deleted_at IS NOT NULL AS gone FROM timeline_entry WHERE id = ?`,
              [WED_18.id],
            )
          )[0]?.gone,
      )
      .toBe(1);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(SCOPE()).toBeNull();
  });
});

describe("on a visit's page", () => {
  test("renaming asks: Cancel puts the title back, only this visit renames it alone and detaches it", async () => {
    const device = await openSeries({ url: entryUrl(FRI_20.id), extra: SERIES });
    const title = await found(TITLE);
    await userEvent.fill(title, "Dialysis, chair 4");
    await userEvent.keyboard("{Enter}");
    await found(SCOPE);
    await userEvent.click(dialogButton("Cancel"));
    await expect.poll(() => TITLE()?.value).toBe("Dialysis");
    expect(await device.queued()).toEqual([]);

    await userEvent.fill(await found(TITLE), "Dialysis, chair 4");
    await userEvent.keyboard("{Enter}");
    await found(SCOPE);
    await userEvent.click(dialogButton("Only this visit"));
    await device.settle();
    await expect
      .poll(async () => entry(device, FRI_20.id))
      .toMatchObject({ title: "Dialysis, chair 4", series_detached: 1 });
    expect((await entry(device, MON_23.id)).title).toBe("Dialysis");

    // Detached, its own edits don't ask again.
    await userEvent.fill(await found(TITLE), "Dialysis, chair 5");
    await userEvent.keyboard("{Enter}");
    await expect.poll(async () => (await entry(device, FRI_20.id)).title).toBe("Dialysis, chair 5");
    expect(SCOPE()).toBeNull();
  });

  test("renaming, this and later: later visits take the new title, earlier ones keep theirs; the page's ⋯: Delete, this and later ends the series and goes back to the timeline", async () => {
    const device = await openSeries({ url: entryUrl(MON_23.id), extra: SERIES });
    await userEvent.fill(await found(TITLE), "Dialysis, chair 4");
    await userEvent.keyboard("{Enter}");
    await found(SCOPE);
    await userEvent.click(dialogButton("This and later visits"));
    await device.settle();
    await expect.poll(async () => (await entry(device, FRI_27.id)).title).toBe("Dialysis, chair 4");
    expect(await entry(device, MON_23.id)).toMatchObject({ title: "Dialysis, chair 4", series_detached: 0 });
    expect((await entry(device, FRI_20.id)).title).toBe("Dialysis");

    await openMenu(getByCss(ENTRY_MENU));
    await pick("Delete", "This and later visits");
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    expect((await ruleOf(device, DIALYSIS.id)).rule).toBe(
      "FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;UNTIL=20261122",
    );
    expect((await entry(device, FRI_27.id)).deleted_at).not.toBeNull();
    expect((await entry(device, FRI_20.id)).deleted_at).toBeNull();
  });

  test("a viewer's page asks nothing and offers no Edit", async () => {
    await openSeries({ url: entryUrl(FRI_20.id), extra: SERIES, role: "viewer" });
    expect(await openMenu(getByCss(ENTRY_MENU))).toEqual(["Remind me", "Print"]);
  });
});

/** Speech therapy, Mon Wed Fri at the clinic with Dr. Tran, from Fri 20 Nov: every visit still ahead. */
const SPEECH = series({
  startsOn: "2026-11-20",
  title: "Speech therapy",
  place: "Harbor Clinic, room 3",
  providerIds: JSON.stringify([TRAN.id]),
});
const speech = (days: number, day: string, text = "") =>
  fx.event({
    title: "Speech therapy",
    place: "Harbor Clinic, room 3",
    occurredAt: laTime(days, 6),
    endsAt: laTime(days, 10),
    seriesId: SPEECH.id,
    seriesDay: day,
    text,
  });
const S_FRI_20 = speech(2, "2026-11-20");
const S_MON_23 = speech(5, "2026-11-23");
// Notes on it: a delete detaches it instead.
const S_WED_25 = speech(7, "2026-11-25", "Bring the word cards.");
const S_FRI_27 = speech(9, "2026-11-27");
const S_VISITS = [S_FRI_20, S_MON_23, S_WED_25, S_FRI_27];
/** One more visit, for the middle visit's Undo to skip: the next Monday, which another visit takes meanwhile. */
const S_MON_30 = speech(14, "2026-11-30");
/** A one-off session that was rescheduled to Mon 23's visit. */
const S_MOVED = fx.event({
  title: "Speech therapy",
  occurredAt: laTime(1, 6),
  endsAt: laTime(1, 10),
  cancelledAt: fromNow(-60 * 60_000),
  rescheduledTo: S_MON_23.id,
});
const SPEECH_WORLD = [SPEECH, ...S_VISITS, ...S_VISITS.map((v) => fx.link(v.id, TRAN.id)), S_MOVED];

type Stored = Row & { place: string | null; rescheduled_to: string | null };
const stored = async (device: Pick<Device, "query">, id: string) =>
  (await device.query<Stored>("SELECT * FROM timeline_entry WHERE id = ?", [id]))[0]!;
const seriesRow = async (device: Pick<Device, "query">, id: string) =>
  (
    await device.query<{
      rule: string;
      title: string | null;
      place: string | null;
      provider_ids: string | null;
      deleted_at: string | null;
    }>("SELECT * FROM appointment_series WHERE id = ?", [id])
  )[0]!;
/** Series days with more than one live visit. */
const doubledDays = async (device: Pick<Device, "query">, seriesId: string) =>
  device.query<{ series_day: string }>(
    `SELECT series_day FROM timeline_entry WHERE series_id = ? AND deleted_at IS NULL
      GROUP BY series_day HAVING COUNT(*) > 1`,
    [seriesId],
  );
const linked = async (device: Device, entryId: string) =>
  (
    await device.query<{ provider_id: string }>(
      "SELECT provider_id FROM timeline_entry_provider WHERE entry_id = ?",
      [entryId],
    )
  ).map((l) => l.provider_id);
const toastUndo = async (selector: string) =>
  userEvent.click(
    await found(() =>
      [...(document.querySelector(selector)?.querySelectorAll("button") ?? [])].find(
        (b) => b.textContent?.trim() === "Undo",
      ),
    ),
  );
const LABEL = "Deleted: Speech therapy and later visits";

describe("Undo of a This and later delete", () => {
  test("from a middle visit: the toast, the visits scrubbed; Undo brings them, the rule and the detached visit back, skips a visit whose series day has a live visit again; a single visit's delete still has its own Undo", async () => {
    const device = await openSeries({ extra: [...SPEECH_WORLD, S_MON_30] });
    await rowMenu(S_MON_23.id);
    await pick("Delete", "This and later visits");
    await device.settle();
    const toast = await found(() =>
      document.querySelector<HTMLElement>(`[data-series-removed="${SPEECH.id}"]`),
    );
    expect(toast.textContent).toContain(LABEL);
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).toContain(LABEL);
    await expect
      .poll(async () => (await seriesRow(device, SPEECH.id)).rule)
      .toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR;UNTIL=20261122");
    // Deleted and scrubbed here as the server scrubs them; the visit with notes detached instead.
    for (const v of [S_MON_23, S_FRI_27])
      expect(await stored(device, v.id)).toMatchObject({ title: null, place: null });
    expect((await stored(device, S_MON_23.id)).deleted_at).not.toBeNull();
    expect(await stored(device, S_WED_25.id)).toMatchObject({ deleted_at: null, series_detached: 1 });
    expect((await stored(device, S_MOVED.id)).rescheduled_to).toBeNull();
    expect((await stored(device, S_FRI_20.id)).deleted_at).toBeNull();
    expect((await stored(device, S_FRI_27.id)).deleted_at).not.toBeNull();
    expect(itemEl(S_FRI_20.id)).not.toBeNull();

    // Another visit on Mon 30's day, live meanwhile.
    const other = crypto.randomUUID();
    await device.db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, recipient_id, kind, title, occurred_at, ends_at, time_zone,
          all_day, series_id, series_day, series_detached, created_at, updated_at, created_by, updated_by)
        SELECT ?, group_id, recipient_id, kind, 'Speech therapy, moved', occurred_at, ends_at, time_zone,
          all_day, series_id, series_day, 0, created_at, updated_at, created_by, updated_by
        FROM timeline_entry WHERE id = ?`,
      [other, S_MON_30.id],
    );
    // Off the screen first, so the row coming back below is the Undo's write.
    await expect.poll(() => itemEl(S_FRI_27.id)).toBeNull();
    await toastUndo(`[data-series-removed="${SPEECH.id}"]`);
    await expect.poll(() => itemEl(S_FRI_27.id)).not.toBeNull();
    await device.settle();
    expect((await seriesRow(device, SPEECH.id)).rule).toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR");
    expect((await stored(device, S_MON_30.id)).deleted_at).not.toBeNull();
    expect((await stored(device, other)).deleted_at).toBeNull();
    for (const v of [S_MON_23, S_FRI_27]) {
      expect(await stored(device, v.id)).toMatchObject({
        title: "Speech therapy",
        place: "Harbor Clinic, room 3",
        deleted_at: null,
      });
      expect(await linked(device, v.id)).toEqual([TRAN.id]);
    }
    expect((await stored(device, S_MOVED.id)).rescheduled_to).toBe(S_MON_23.id);
    expect((await stored(device, S_WED_25.id)).series_detached).toBe(0);
    expect(await doubledDays(device, SPEECH.id)).toEqual([]);
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).not.toContain(LABEL);

    await rowMenu(S_FRI_27.id);
    await pick("Delete", "Only this visit");
    await device.settle();
    await expect.poll(() => itemEl(S_FRI_27.id)).toBeNull();
    expect((await stored(device, S_FRI_27.id)).title).toBeNull();
    // At once: the dialog was the confirm; the rest stay.
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(itemEl(S_FRI_20.id)).not.toBeNull();
    expect((await seriesRow(device, SPEECH.id)).rule).toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR");
    await toastUndo(`[data-entry-removed="${S_FRI_27.id}"]`);
    await expect.poll(() => itemEl(S_FRI_27.id)).not.toBeNull();
    expect(await stored(device, S_FRI_27.id)).toMatchObject({
      title: "Speech therapy",
      place: "Harbor Clinic, room 3",
      deleted_at: null,
    });
    expect((await seriesRow(device, SPEECH.id)).rule).toBe("FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE,FR");
  });

  test("from the first visit: Undo brings the series back, its restore uploading its title, place and providers", async () => {
    const device = await openSeries({ extra: SPEECH_WORLD });
    await rowMenu(S_FRI_20.id);
    await pick("Delete", "This and later visits");
    await device.settle();
    // The series is deleted and cleared here, as the server clears it.
    await expect
      .poll(async () => seriesRow(device, SPEECH.id))
      .toMatchObject({ title: null, place: null, provider_ids: "[]" });
    expect((await seriesRow(device, SPEECH.id)).deleted_at).not.toBeNull();
    expect((await stored(device, S_FRI_20.id)).title).toBeNull();

    await expect.poll(() => itemEl(S_FRI_20.id)).toBeNull();
    await toastUndo(`[data-series-removed="${SPEECH.id}"]`);
    await expect.poll(() => itemEl(S_FRI_20.id)).not.toBeNull();
    await device.settle();
    expect(await seriesRow(device, SPEECH.id)).toMatchObject({
      title: "Speech therapy",
      place: "Harbor Clinic, room 3",
      deleted_at: null,
    });
    for (const v of [S_FRI_20, S_MON_23, S_FRI_27])
      expect(await stored(device, v.id)).toMatchObject({ title: "Speech therapy", deleted_at: null });
    expect((await stored(device, S_WED_25.id)).series_detached).toBe(0);

    const queued = await device.queued();
    const restore = queued.filter(
      (w) =>
        w.type === "appointment_series" &&
        w.id === SPEECH.id &&
        w.op === "PATCH" &&
        w.data?.deleted_at === null,
    );
    expect(restore).toHaveLength(1);
    expect(restore[0]?.data).toMatchObject({
      title: "Speech therapy",
      place: "Harbor Clinic, room 3",
      provider_ids: JSON.stringify([TRAN.id]),
    });
    // The series uploads before its visits.
    const at = (id: string) =>
      queued.findIndex((w) => w.id === id && w.op === "PATCH" && w.data?.deleted_at === null);
    expect(at(S_FRI_20.id)).toBeGreaterThan(queued.indexOf(restore[0]!));
    expect(await doubledDays(device, SPEECH.id)).toEqual([]);
  });
});

type DataDevice = Awaited<ReturnType<typeof openDevice>>;

/** Everything live a This and later change may touch, as it reads (not when it was saved). */
const liveState = async (device: DataDevice) => ({
  visits: await device.query(
    `SELECT id, title, place, occurred_at, ends_at, all_day, cancelled_at, cancelled_by, cancel_reason,
        rescheduled_to, series_id, series_day, COALESCE(series_detached, 0) AS detached
      FROM timeline_entry WHERE deleted_at IS NULL ORDER BY id`,
  ),
  series: await device.query(
    `SELECT id, rule, starts_on, start_time, title, place, provider_ids, duration_minutes
      FROM appointment_series WHERE deleted_at IS NULL ORDER BY id`,
  ),
  links: await device.query(
    `SELECT l.id FROM timeline_entry_provider l JOIN timeline_entry e ON e.id = l.entry_id
      WHERE e.deleted_at IS NULL ORDER BY l.id`,
  ),
  notes: await device.query(
    `SELECT d.id, d.text, (SELECT COUNT(*) FROM note_update u WHERE u.document_id = d.id) AS updates
      FROM note_document d JOIN timeline_entry e ON e.id = d.id
      WHERE e.deleted_at IS NULL ORDER BY d.id`,
  ),
});

/** Cancelled on its own before: a cancel of this and later only detaches it. */
const S_OFF = fx.event({
  title: "Speech therapy",
  occurredAt: laTime(12, 6),
  endsAt: laTime(12, 10),
  seriesId: SPEECH.id,
  seriesDay: "2026-11-30",
  cancelledAt: fromNow(-60 * 60_000),
  cancelledBy: SAM.id,
  cancelReason: "Clinic closed",
});

describe("Undo of a This and later cancel, move or edit", () => {
  const REFUSED = { ok: false, error: frame.text.undoLaterChanged, final: true };
  const openSpeech = (extra: Fixture[] = []) =>
    openDevice({ fixtures: [SAM, TRAN, ...SPEECH_WORLD, S_OFF, ...extra] });
  const change = async (device: DataDevice, visitId: string, what: SeriesEditChange) => {
    const res = await applySeriesEdit(device.db, { visitId, scope: "later", change: what });
    if (!res.ok || !res.kept) throw new Error("The change was refused");
    return { kept: res.kept, seriesId: res.seriesId! };
  };
  const undo = (device: DataDevice, kept: Parameters<typeof restoreSeriesLater>[1]) =>
    restoreSeriesLater(device.db, kept);
  /** The Undo refuses, and nothing is written. */
  const refuses = async (device: DataDevice, kept: Parameters<typeof restoreSeriesLater>[1]) => {
    const before = { live: await liveState(device), queued: (await device.queued()).length };
    expect(await undo(device, kept)).toEqual(REFUSED);
    expect({ live: await liveState(device), queued: (await device.queued()).length }).toEqual(before);
  };
  const CANCEL = { action: "cancel", reason: "Therapist away" } as const;
  const LATER_TIME = { action: "edit", startTime: "07:00" } as const;
  const TUESDAYS = { action: "edit", rule: "FREQ=WEEKLY;INTERVAL=1;BYDAY=TU" } as const;

  test("the Planner's cancel shows the toast, whose Undo brings the visits back; one renamed since: it says it can't, with no Undo, and stays in Recent actions", async () => {
    const device = await openSeries({ extra: SPEECH_WORLD });
    const label = frame.text.cancelledLater.replace("{{title}}", "Speech therapy");
    const CHANGED = `[data-series-changed="${SPEECH.id}"]`;
    const cancel = async () => {
      await rowMenu(S_MON_23.id);
      await pick("Cancel event", "This and later visits");
      await confirmReason("Therapist away");
      await expect.poll(() => itemEl(S_FRI_27.id)).toBeNull();
      expect((await found(() => document.querySelector(CHANGED))).textContent).toContain(label);
    };
    await cancel();
    await toastUndo(CHANGED);
    await expect.poll(() => itemEl(S_FRI_27.id)).not.toBeNull();
    expect(await stored(device, S_MON_23.id)).toMatchObject({ cancelled_at: null, series_detached: 0 });
    await expect.poll(() => document.querySelector(CHANGED)).toBeNull();
    await device.settle();

    await cancel();
    await updateEntry(device.db, S_MON_23.id, { title: "Speech therapy, room 5" });
    await toastUndo(CHANGED);
    const refusal = page.getByRole("alertdialog", { name: frame.text.undoLaterChanged });
    await expect.element(refusal).toBeVisible();
    expect(refusal.getByRole("button", { name: "Undo", exact: true }).elements()).toEqual([]);
    expect((await stored(device, S_FRI_27.id)).deleted_at).not.toBeNull();
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).toEqual([label]);
  });

  test("a cancel's puts back the rule, the cancelled, dropped and detached visits; the same cancel again drops the same ones; from the first visit, the series too", async () => {
    const device = await openSpeech();
    const before = await liveState(device);
    const first = await change(device, S_MON_23.id, CANCEL);
    expect(await stored(device, S_WED_25.id)).toMatchObject({ cancel_reason: "Therapist away" });
    expect(await stored(device, S_OFF.id)).toMatchObject({
      cancel_reason: "Clinic closed",
      series_detached: 1,
    });
    expect(await stored(device, S_FRI_27.id)).toMatchObject({ title: null, place: null });
    const after = await liveState(device);
    expect(await undo(device, first.kept)).toEqual({ ok: true });
    expect(await liveState(device)).toEqual(before);

    const again = await change(device, S_MON_23.id, CANCEL);
    expect(again.kept.visits.map((v) => v.id)).toEqual(first.kept.visits.map((v) => v.id));
    expect((await liveState(device)).links).toEqual(after.links);
    expect(await undo(device, again.kept)).toEqual({ ok: true });

    const all = await change(device, S_FRI_20.id, CANCEL);
    expect(await seriesRow(device, SPEECH.id)).toMatchObject({ title: null, provider_ids: "[]" });
    expect(await undo(device, all.kept)).toEqual({ ok: true });
    expect(await liveState(device)).toEqual(before);
  });

  test("a cancel's is refused once a visit was renamed, by anyone, or deleted by someone else, or has started", async () => {
    const device = await openSpeech();
    const { kept } = await change(device, S_MON_23.id, CANCEL);
    const rename = (title: string, by: string) =>
      device.db.powersync.execute("UPDATE timeline_entry SET title = ?, updated_by = ? WHERE id = ?", [
        title,
        by,
        S_MON_23.id,
      ]);
    for (const by of [SAM.id, device.user.id]) {
      await rename("Speech therapy, room 5", by);
      await refuses(device, kept);
      await rename("Speech therapy", by);
    }
    // Another member's delete of a visit dropped here isn't this Undo's to take back.
    const deletedBy = (by: string) =>
      device.db.powersync.execute("UPDATE timeline_entry SET updated_by = ? WHERE id = ?", [by, S_FRI_27.id]);
    await deletedBy(SAM.id);
    await refuses(device, kept);
    await deletedBy(device.user.id);

    // Mon 23's 6:00 AM has passed.
    fixClock(new Date("2026-11-23T14:30:00.000Z"));
    await refuses(device, kept);
    fixClock(NOW);
    // Saved again with nothing changed: a sync alone doesn't end it.
    await device.db.powersync.execute("UPDATE timeline_entry SET updated_at = ? WHERE id = ?", [
      fromNow(60_000),
      S_MON_23.id,
    ]);
    expect(await undo(device, kept)).toEqual({ ok: true });
  });

  test("a changed repeat's removes the new days and brings back the dropped ones, a detached visit with its note; from the first visit, the series with its template", async () => {
    const device = await openSpeech();
    const before = await liveState(device);
    for (const from of [S_MON_23, S_FRI_20]) {
      const { kept, seriesId } = await change(device, from.id, TUESDAYS);
      expect(await stored(device, S_WED_25.id)).toMatchObject({ series_detached: 1, series_id: SPEECH.id });
      expect((await stored(device, S_FRI_27.id)).deleted_at).not.toBeNull();
      expect(kept.made?.created.length).toBeGreaterThan(5);
      expect(await undo(device, kept)).toEqual({ ok: true });
      expect(await liveState(device)).toEqual(before);
      expect((await seriesRow(device, seriesId)).deleted_at).not.toBeNull();
    }
  });

  test("a move's puts each visit back at its time on the old series, the old series first and the new one last in one write; two changes undo newest first", async () => {
    const device = await openSpeech();
    const before = await liveState(device);
    const moved = await change(device, S_MON_23.id, {
      action: "reschedule",
      occurredAt: "2026-11-23T17:00:00.000Z",
      endsAt: "2026-11-23T19:00:00.000Z",
      allDay: false,
      keepOld: false,
    });
    expect((await stored(device, S_FRI_27.id)).occurred_at).toMatch(/^2026-11-27[T ]17:00/);
    const between = await liveState(device);
    // The second drops visits the first one made, and all it moved but Wed 25 (its note).
    const second = await change(device, S_WED_25.id, TUESDAYS);
    const dropped = second.kept.visits.map((v) => v.id);
    expect(moved.kept.made?.created.some((c) => dropped.includes(c.id))).toBe(true);

    await refuses(device, moved.kept);
    expect(await undo(device, second.kept)).toEqual({ ok: true });
    expect(await liveState(device)).toEqual(between);
    const sent = (await device.queued()).length;
    expect(await undo(device, moved.kept)).toEqual({ ok: true });
    expect(await liveState(device)).toEqual(before);
    expect(await doubledDays(device, SPEECH.id)).toEqual([]);
    const ops = (await device.queued()).slice(sent);
    expect(ops[0]).toMatchObject({ type: "appointment_series", id: SPEECH.id });
    expect(ops.at(-1)).toMatchObject({ type: "appointment_series", id: moved.seriesId });
  });

  test("an edit's is refused once the new series changed or someone added to a visit it made; the series' own people and needs don't end it", async () => {
    const ROLES = [seriesRole(SPEECH.id, "driver"), seriesRole(SPEECH.id, "driver", { userId: SAM.id })];
    const device = await openSpeech(ROLES);
    const before = await liveState(device);
    const { kept, seriesId } = await change(device, S_MON_23.id, LATER_TIME);
    const made = kept.made!.created[0]!.id;
    // What the server's fill puts on a new visit.
    await device.sync([
      entryNeed(made, "driver"),
      entryMember(made, "driver", { userId: SAM.id }, { claimed: 1 }),
    ]);

    const setTitle = (title: string) =>
      device.db.powersync.execute("UPDATE appointment_series SET title = ? WHERE id = ?", [title, seriesId]);
    await setTitle("Speech therapy, new clinic");
    await refuses(device, kept);
    await setTitle("Speech therapy");

    const GARDEN = tag("Garden");
    await device.sync([GARDEN]);
    const additions: Fixture[] = [
      entryMember(made, "driver", { userId: device.user.id }),
      // In the role the series needs, too: a typed name isn't the series' need.
      entryMember(made, "driver", { name: "Wren" }),
      entryMember(made, "phoneSupport", { name: "Wren" }),
      entryNeed(made, "phoneSupport"),
      recordTag(GARDEN.id, made),
      seriesRole(seriesId, "phoneSupport"),
      fx.link(made, SAM.id),
    ];
    for (const added of additions) {
      await device.sync([added]);
      await refuses(device, kept);
      await device.unsync([added]);
    }
    const document = (text: string) =>
      device.db.powersync.execute("UPDATE note_document SET text = ? WHERE id = ?", [text, made]);
    await document("Bring the word cards.");
    await refuses(device, kept);
    await document("");

    expect(await undo(device, kept)).toEqual({ ok: true });
    expect(await liveState(device)).toEqual(before);
  });
});
