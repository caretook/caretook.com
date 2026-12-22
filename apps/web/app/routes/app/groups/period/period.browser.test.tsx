import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { buildNoteDoc, noteText } from "@caretook/data/domain";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { renderWithDevice } from "../../../../../test/device";
import { clearRecentActions } from "../../../../lib/app-shell/recentActions";
import { at, fx, TEST_TIME_ZONE, TEST_USER } from "../../../../../test/fixtures";
import {
  daysAgo,
  field,
  FORM,
  GROUP,
  HOME_FIRST,
  HOSPITAL,
  listRows,
  PERIOD_ROUTES,
  PERIODS_URL,
  periodUrl,
  REHAB,
  RIVERSIDE,
  SHEET,
  submit,
  track,
} from "../periods/periodWorld";
import { chosenType } from "../periods/periodType";

// A care period's page (care-periods.mjs's page, notes, edit, delete and
// removed-place steps): its details, the place with every contact action,
// the periods before and after, the notes document made on the first change
// (read-only for a viewer, who gets no Edit or Delete), the edit sheet from
// the page and back, Delete at once with its toast's Undo (the label, place
// and notes back), a period deleted elsewhere,
// a place deleted from the directory, and the 404s. Two browsers writing
// one document together, and an offline edit reaching another, are
// live-notes.mjs's; a period's row reaching another device is roundtrip.mjs's
// sync matrix (6b).

/** An Other period inside the rehab stay (10 days back, 14:00), then a hospital one at 18:00. */
const NOTES_START = daysAgo(10, 14);
const NOTES_STAY = fx.period({ type: "other", label: "Notes stay", startedAt: at(NOTES_START) });
const GONE_STAY = fx.period({ type: "hospital", label: "Gone stay", startedAt: at(daysAgo(10, 18)) });
const fixtures = () => [...track(), NOTES_STAY, GONE_STAY];

/**
 * "Jun 4, 3:30 PM" for this instant on the recipient's clock. The fixtures are
 * built on the browser's clock and the page shows the recipient's, so a viewer
 * in another zone sees the same instant at a different hour.
 */
const shownAt = (when: Date) => {
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone: TEST_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(when);
  // `Intl` puts a narrow no-break space before AM and PM; the page may write either space.
  return new RegExp(`^\\w{3} \\d+, ${clock.replace(/[\u00a0\u202f ]/, "[\\s\\u00a0\\u202f]")}$`);
};
const TWO_HOURS = 2 * 3_600_000;

const open = (url: string, options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({ route: PERIOD_ROUTES, url, fixtures: fixtures(), ...options });

const pageState = () => ({
  h1: document.querySelector<HTMLElement>("main h1")?.textContent?.trim(),
  type: document.querySelector<HTMLElement>("main [data-period-type]")?.textContent?.trim(),
  now: !!document.querySelector<HTMLElement>('main header [data-region="title"] .badge'),
  place: document.querySelector<HTMLElement>("main [data-period-place]")?.textContent?.trim() ?? null,
  placeLink: document.querySelector<HTMLElement>("main [data-period-place] a")?.getAttribute("href") ?? null,
  removed: !!document.querySelector<HTMLElement>("main [data-place-removed]"),
  actions: [...document.querySelectorAll<HTMLElement>("main [data-contact-actions] a[data-action]")].map(
    (a) => a.dataset.action,
  ),
  start: document.querySelector<HTMLElement>("main [data-period-start]")?.textContent?.trim(),
  end: document.querySelector<HTMLElement>("main [data-period-end]")?.textContent?.trim(),
  length: document.querySelector<HTMLElement>("main [data-period-length]")?.textContent?.trim() ?? null,
  previous:
    document
      .querySelector<HTMLElement>('main [data-period-neighbour="previous"]')
      ?.getAttribute("aria-label") ?? null,
  next:
    document.querySelector<HTMLElement>('main [data-period-neighbour="next"]')?.getAttribute("aria-label") ??
    null,
  menu: !!document.querySelector<HTMLElement>('main header button[aria-label^="Actions for"]'),
  editable: document.querySelector<HTMLElement>("main .ProseMirror")?.getAttribute("contenteditable") ?? null,
});
const onPage = (id: string) => () =>
  !!document.querySelector<HTMLElement>(`main[data-period-page="${id}"]`) &&
  !!document.querySelector<HTMLElement>("main .ProseMirror");
/** The rows of the other periods, in order. */
const neighbours = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-period-neighbour]")].map(
    (a) => a.dataset.periodNeighbour,
  );
const openMenu = async () =>
  userEvent.click(await found(() => document.querySelector('main header button[aria-label^="Actions for"]')));
const NOT_FOUND = () => page.getByRole("heading", { name: "Not found" });

describe("the period page", () => {
  test("shows the type, label, place with its room and every contact action, start, end and length, and the periods before and after; Next opens the next period, whose Previous links back", async () => {
    const device = await open(periodUrl(HOSPITAL.id));
    await waitUntil(onPage(HOSPITAL.id), "the page");
    const state = pageState();
    expect(state).toMatchObject({
      h1: "Hospital · Cardiac unit (4 West)",
      type: "Hospital",
      now: false,
      place: "Riverside General Hospital, Room 412, bed B",
      placeLink: `/app/groups/${GROUP}/providers/${RIVERSIDE.id}`,
      length: "7 days",
    });
    expect(state.actions.filter((a) => a === "call")).toHaveLength(2);
    expect(state.actions).toEqual(expect.arrayContaining(["map", "website"]));
    expect(state.start).toMatch(shownAt(daysAgo(19, 3, 15)));
    expect(state.end).toMatch(shownAt(daysAgo(12, 11)));
    expect(neighbours()).toEqual(["previous", "next"]);
    expect(state.previous).toMatch(/^Previous period: Emergency room, /);
    expect(state.next).toMatch(/^Next period: Rehab, /);

    // Next opens the next period, whose Previous links back.
    await userEvent.click(getByCss('main [data-period-neighbour="next"]'));
    await waitUntil(
      () => document.querySelector<HTMLElement>("main h1")?.textContent === "Rehab · Oak Hills Rehab",
      "the next page",
    );
    expect(device.location()).toBe(periodUrl(REHAB.id));
    expect(
      document.querySelector<HTMLElement>('main [data-period-neighbour="previous"]')?.getAttribute("href"),
    ).toBe(periodUrl(HOSPITAL.id));
  });

  test("the current period has the Now badge and 'Now · day N'", async () => {
    const [current] = track().slice(-1);
    await open(periodUrl(current!.id));
    await waitUntil(onPage(current!.id), "the page");
    const state = pageState();
    expect(state.now).toBe(true);
    expect(state.end).toMatch(/^Now · day \d+$/);
    expect(state.length).toBeNull();
    expect(neighbours()).toEqual(["previous"]);
  });

  test("the first period shows only the one after; its type isn't said again under a title that is just that", async () => {
    await open(periodUrl(HOME_FIRST.id));
    await waitUntil(onPage(HOME_FIRST.id), "the page");
    expect(neighbours()).toEqual(["next"]);
    expect(pageState()).toMatchObject({ h1: "Home", type: undefined });
  });

  test("a title that is only the type's short name keeps the full one under it", async () => {
    const stay = fx.period({ type: "rehab", startedAt: at(daysAgo(9, 12)) });
    await open(periodUrl(stay.id), { fixtures: [...fixtures(), stay] });
    await waitUntil(onPage(stay.id), "the page");
    const { h1, type } = pageState();
    expect(h1).toBe("Rehab");
    expect(type).toBeTruthy();
    expect(type).not.toBe(h1);
  });

  test("a place deleted from the directory reads greyed 'Removed place', with no link or contact actions", async () => {
    const place = fx.provider({ name: "Hillcrest Clinic", type: "practice", deletedAt: at(daysAgo(1)) });
    const stay = fx.period({
      type: "rehab",
      label: "After surgery",
      placeProviderId: place.id,
      startedAt: at(daysAgo(9, 12)),
    });
    await open(periodUrl(stay.id), { fixtures: [...fixtures(), place, stay] });
    await waitUntil(onPage(stay.id), "the page");
    expect(pageState()).toMatchObject({
      removed: true,
      place: "Removed place",
      placeLink: null,
      actions: [],
    });
  });
});

describe("the 404s", () => {
  const OTHER = {
    group: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02",
    recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c02",
  };
  const otherGroup = [
    fx.group({ id: OTHER.group, name: "Moreno Family 2" }),
    fx.recipient({
      id: OTHER.recipient,
      groupId: OTHER.group,
      name: "Lou Moreno",
      preferredName: "Grandpa Lou",
    }),
    fx.member({ userId: TEST_USER.id, groupId: OTHER.group, role: "owner" }),
  ];
  const deleted = fx.period({
    type: "rehab",
    label: "Deleted stay",
    startedAt: at(daysAgo(2)),
    deletedAt: at(daysAgo(1)),
  });

  test.each([
    ["another group's period (the user is in both)", `/app/groups/${OTHER.group}/periods/${HOSPITAL.id}`],
    ["a missing period", periodUrl("7e1c9a40-2b6d-4f3e-8a15-000000000000")],
    ["a deleted period", periodUrl(deleted.id)],
  ])("%s is Not found, with no names", async (_, url) => {
    await open(url, { fixtures: [...fixtures(), otherGroup, deleted] });
    await expect.element(NOT_FOUND()).toBeVisible();
    expect(document.querySelector<HTMLElement>("main")?.textContent).not.toMatch(/Cardiac|Deleted stay/);
  });
});

describe("the notes", () => {
  test("a viewer reads the notes read-only, with no Edit or Delete", async () => {
    const doc = fx.document({ ownerId: NOTES_STAY.id, subject: "carePeriod", text: "Visiting 2-8pm" });
    await open(periodUrl(NOTES_STAY.id), { role: "viewer", fixtures: [...fixtures(), doc] });
    await waitUntil(onPage(NOTES_STAY.id), "the page");
    await waitUntil(
      () =>
        !!document.querySelector<HTMLElement>("main .ProseMirror")?.textContent?.includes("Visiting 2-8pm"),
      "the notes",
    );
    expect(pageState()).toMatchObject({ editable: "false", menu: false });
  });
});

describe("editing from the page", () => {
  test("a writer's first change makes the period's document (subject carePeriod); a period deleted on another device: the page before it shows its end extended to the next one's start; Edit opens the sheet filled from the period; a new label and an earlier start save back to the page, and the period before now ends at it", async () => {
    const device = await open(periodUrl(NOTES_STAY.id));
    await waitUntil(onPage(NOTES_STAY.id), "the page");
    await waitUntil(() => pageState().editable === "true", "an editable editor");
    expect(await device.query("SELECT id FROM note_document WHERE id = ?", [NOTES_STAY.id])).toEqual([]);
    await userEvent.click(getByCss("main .ProseMirror"));
    await userEvent.keyboard("Bring the discharge papers");
    await expect
      .poll(() =>
        device.query("SELECT subject, care_period_id FROM note_document WHERE id = ?", [NOTES_STAY.id]),
      )
      .toEqual([{ subject: "carePeriod", care_period_id: NOTES_STAY.id }]);

    expect(pageState().next).toMatch(/^Next period: Hospital, /);
    await device.sync({ ...GONE_STAY, row: { ...GONE_STAY.row, deleted_at: at() } });
    await device.settle();
    // The period after GONE_STAY is the current Home, from 15:30 five days back.
    expect(pageState().end).toMatch(shownAt(daysAgo(5, 15, 30)));
    expect(pageState().next).toMatch(/^Next period: Home, /);

    await openMenu();
    const items = page.getByRole("menuitem");
    await expect.element(items.first()).toHaveTextContent("Edit");
    await userEvent.click(items.first());
    await waitUntil(() => !!FORM(), "the edit sheet");
    expect(device.location()).toBe(`${periodUrl(NOTES_STAY.id)}/edit`);
    expect(field("label")?.value).toBe("Notes stay");
    expect(chosenType()).toBe("other");

    await userEvent.fill(await found(() => field("label")), "Notes stay edited");
    // Two hours earlier on the recipient's clock (14:00 → 12:00 in Los Angeles, 11:00 → 09:00 for a
    // New York browser): the hour segment counts within AM or PM, so it mustn't cross noon.
    await userEvent.click(await found(() => FORM()?.querySelector('[data-period-start] [data-type="hour"]')));
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await userEvent.click(submit());
    await waitUntil(
      () => !SHEET() && document.querySelector<HTMLElement>("main h1")?.textContent === "Notes stay edited",
      "the page with the new label",
    );
    expect(device.location()).toBe(periodUrl(NOTES_STAY.id));
    await device.settle();
    const earlier = shownAt(new Date(NOTES_START.getTime() - TWO_HOURS));
    expect(pageState().start).toMatch(earlier);

    await userEvent.click(getByCss('main [data-period-neighbour="previous"]'));
    await waitUntil(
      () => document.querySelector<HTMLElement>("main h1")?.textContent === "Rehab · Oak Hills Rehab",
      "the period before",
    );
    expect(pageState().end).toMatch(earlier);
  });
});

/** The deleted notice's way out, where focus goes once what had it is gone. */
const NOTICE_LINK = () => document.querySelector<HTMLElement>('main [role="alert"] a');
const focusIsOnNotice = () =>
  expect.poll(() => !!NOTICE_LINK() && document.activeElement === NOTICE_LINK()).toBe(true);
/** Once the page is still and a restore of focus has had its frames (React Aria's one, the sheet's two). */
const focusSettles = async (device: { settle: () => Promise<unknown> }) => {
  await device.settle();
  for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
};
/** Whether focus was ever on the deleted notice, from here on. */
const watchNotice = () => {
  let was = false;
  const look = (e: FocusEvent) => (was ||= !!(e.target as Element).closest('main [role="alert"]'));
  document.addEventListener("focusin", look);
  onTestFinished(() => document.removeEventListener("focusin", look));
  return () => was;
};

/** The toast of a period's delete, and its Undo. */
const TOAST = (id: string) => document.querySelector<HTMLElement>(`[data-period-removed="${id}"]`);
const undo = async (id: string) =>
  userEvent.click(
    await found(() =>
      [...(TOAST(id)?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === "Undo"),
    ),
  );
const deleteFromMenu = async () => {
  await userEvent.click(getByCss('main header button[aria-label^="Actions for"]'));
  await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
};

describe("deleting", () => {
  afterEach(() => clearRecentActions());

  test("⋯ Delete asks nothing: the list, without it, and one delete queued", async () => {
    const device = await open(periodUrl(GONE_STAY.id));
    await waitUntil(onPage(GONE_STAY.id), "the page");
    await deleteFromMenu();
    await expect.poll(device.location).toBe(PERIODS_URL);
    expect(document.querySelector("dialog[open]")).toBeNull();
    await device.settle();
    expect(listRows().map((r) => r.id)).not.toContain(GONE_STAY.id);
    const queued = await device.queued();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ op: "PATCH", type: "care_period", id: GONE_STAY.id });
    expect(queued[0]?.data?.deleted_at).toBeTruthy();
    expect((await found(() => TOAST(GONE_STAY.id))).textContent).toContain("Deleted: Hospital · Gone stay");
  });

  test("the toast's Undo brings it back with its label, place and notes", async () => {
    const notes = fx.document({ ownerId: HOSPITAL.id, subject: "carePeriod", text: "Visiting 2-8pm" });
    const device = await open(periodUrl(HOSPITAL.id), { fixtures: [...fixtures(), notes] });
    await waitUntil(onPage(HOSPITAL.id), "the page");
    await deleteFromMenu();
    await expect.poll(device.location).toBe(PERIODS_URL);
    await device.settle();
    expect(listRows().map((r) => r.id)).not.toContain(HOSPITAL.id);
    const stored = () =>
      device.query<{
        label: string | null;
        place_provider_id: string | null;
        place_detail: string | null;
        deleted_at: string | null;
      }>("SELECT label, place_provider_id, place_detail, deleted_at FROM care_period WHERE id = ?", [
        HOSPITAL.id,
      ]);
    // Scrubbed here as the server scrubs it.
    expect((await stored())[0]).toMatchObject({ label: null, place_provider_id: null, place_detail: null });

    await undo(HOSPITAL.id);
    await expect
      .poll(() => listRows().find((r) => r.id === HOSPITAL.id)?.title)
      .toBe("Hospital · Cardiac unit (4 West)");
    expect(listRows().find((r) => r.id === HOSPITAL.id)?.place).toContain("Riverside General Hospital");
    expect((await stored())[0]).toEqual({
      label: "Cardiac unit (4 West)",
      place_provider_id: RIVERSIDE.id,
      place_detail: "Room 412, bed B",
      deleted_at: null,
    });
    const updates = await device.query<{ data: string }>(
      "SELECT data FROM note_update WHERE document_id = ? AND created_by = ?",
      [HOSPITAL.id, TEST_USER.id],
    );
    expect(
      noteText(
        buildNoteDoc(
          null,
          updates.map((u) => u.data),
        ),
      ),
    ).toBe("Visiting 2-8pm");
    // The restore uploads its words, then the document's update.
    const queued = await device.queued();
    const restore = queued.findIndex(
      (w) => w.id === HOSPITAL.id && w.op === "PATCH" && w.data?.deleted_at === null,
    );
    expect(restore).toBeGreaterThan(-1);
    expect(queued[restore]?.data).toMatchObject({
      label: "Cardiac unit (4 West)",
      place_provider_id: RIVERSIDE.id,
      place_detail: "Room 412, bed B",
    });
    const update = queued.findIndex((w) => w.type === "note_update" && w.data?.document_id === HOSPITAL.id);
    expect(update).toBeGreaterThan(restore);
  });

  test("the list still opens when the page learns of the delete before the action answers", async () => {
    const [list, pageRoute] = PERIOD_ROUTES;
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    const slow: DeviceRoute = {
      ...pageRoute!,
      module: {
        ...pageRoute!.module,
        clientAction: async (args: unknown) => {
          const result = await pageRoute!.module.clientAction?.(args);
          await answered;
          return result;
        },
      },
    };
    const device = await open(periodUrl(GONE_STAY.id), { route: [list!, slow] });
    await waitUntil(onPage(GONE_STAY.id), "the page");
    await userEvent.click(getByCss('main header button[aria-label^="Actions for"]'));
    const noticed = watchNotice();
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    await expect.element(page.getByCss("[data-period-deleted]")).toBeVisible();
    expect(device.location()).toBe(periodUrl(GONE_STAY.id));
    await focusSettles(device);
    answer();
    await expect.poll(device.location).toBe(PERIODS_URL);
    await device.settle();
    expect(noticed()).toBe(false);
    expect(listRows().map((r) => r.id)).not.toContain(GONE_STAY.id);
  });

  /** GONE_STAY as another device's delete brings it. */
  const gone = () => ({ ...GONE_STAY, row: { ...GONE_STAY.row, deleted_at: at() } });

  const menu = () => document.querySelector<HTMLElement>('main header button[aria-label^="Actions for"]');
  const TAKEN: [string, () => Promise<unknown>][] = [
    [
      "its ⋯ menu open",
      async () => {
        await userEvent.click(await found(menu));
        await waitUntil(() => document.activeElement?.closest('[role="menu"]'), "focus in the menu");
      },
    ],
    [
      "its notes focused",
      async () => (await found(() => document.querySelector<HTMLElement>("main .ProseMirror"))).focus(),
    ],
  ];
  test.each(TAKEN)("deleted on another device with %s: focus goes to the notice's link", async (_, take) => {
    const device = await open(periodUrl(GONE_STAY.id));
    await waitUntil(onPage(GONE_STAY.id), "the page");
    await take();
    expect(document.activeElement).not.toBe(document.body);
    await device.sync(gone());
    await focusIsOnNotice();
    await focusSettles(device);
    await focusIsOnNotice();
  });

  test("a period deleted on another device while its page is open says so, with no Edit; a control that stays keeps focus", async () => {
    const device = await open(periodUrl(GONE_STAY.id));
    await waitUntil(onPage(GONE_STAY.id), "the page");
    const stays = await found(() => document.querySelector<HTMLElement>("main a"));
    stays.focus();
    await device.sync(gone());
    await expect.element(page.getByCss("[data-period-deleted]")).toBeVisible();
    expect(pageState().menu).toBe(false);
    await focusSettles(device);
    expect(document.activeElement).toBe(stays);
  });
});
