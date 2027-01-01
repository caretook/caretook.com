import type { Route } from "./+types/route";
import type { DeviceRoute } from "../../../../../test/device";
import type * as Body from "~/components/entry/EntryBody";
import type * as RowItem from "./TimelineRowItem";

import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { PAGE_SIZE } from "~/lib/core/paging";
import { fixClock, found, TEST_NOW, waitUntil } from "../../../../../test/found";
import { at, fx, tag, recordTag, TEST_GROUP } from "../../../../../test/fixtures";
import * as editSheet from "./edit/route";
import * as newSheet from "./new/route";
import * as timeline from "./route";
import {
  iconOf,
  LONG_NOTE,
  rows,
  rowWith,
  SAM,
  SAM_SYMPTOM,
  TIMELINE_URL as T,
  world,
} from "./timelineWorld";

// The timeline's rows render again only for their own entry: a sheet opening
// and closing over the list (the vital's with its `?type=`) renders none of
// them, a change to one entry renders that row alone, and a row's filter
// link still leads to the search as it is now after the search changes
// under it. In the real /app frame, which provides the page's search. An
// event's Remind me goes when its time passes, the entry unchanged.
// Renders are counted at each row's body (`EntryBody`, once per row render),
// and the entry each row is handed is remembered at the list (`TimelineRowItem`),
// which says whose entry object a redraw replaced.

const renders = vi.hoisted(() => ({
  ids: [] as string[],
  seen: new Map<string, unknown>(),
  replaced: [] as string[],
}));
vi.mock("./TimelineRowItem", async () => {
  const original = await vi.importActual<typeof RowItem>("./TimelineRowItem");
  const Original = original.TimelineRowItem;
  function Remembered(props: Parameters<typeof Original>[0]) {
    if (renders.seen.has(props.entry.id) && renders.seen.get(props.entry.id) !== props.entry)
      renders.replaced.push(props.entry.id);
    renders.seen.set(props.entry.id, props.entry);
    return <Original {...props} />;
  }
  return { ...original, TimelineRowItem: Remembered };
});
vi.mock("~/components/entry/EntryBody", async () => {
  const original = await vi.importActual<typeof Body>("~/components/entry/EntryBody");
  const Original = original.EntryBody;
  function CountedBody(props: Parameters<typeof Original>[0]) {
    renders.ids.push(props.entry.id);
    return <Original {...props} />;
  }
  return { ...original, EntryBody: CountedBody };
});

/** Goes to a URL inside the app, as a link does. */
let go = (_to: string) => {};
function NavProbe() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    go = (to) => void navigate(to, { preventScrollReset: true });
  }, [navigate]);
  return null;
}
function TimelineWithNav(props: Route.ComponentProps) {
  const Timeline = timeline.default;
  return (
    <>
      <NavProbe />
      <Timeline {...props} />
    </>
  );
}

/** Stands in for an entry's page: Back is a step back in history, as from the timeline. */
function EntryProbe() {
  const navigate = useNavigate();
  return (
    <main>
      <h1>Entry page</h1>
      <button type="button" onClick={() => void navigate(-1)}>
        Go back
      </button>
    </main>
  );
}

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: { ...timeline, default: TimelineWithNav },
    children: [
      { path: "/app/groups/:groupId/timeline/new/:kind", module: newSheet },
      { path: "/app/groups/:groupId/timeline/:entryId/edit", module: editSheet },
    ],
  },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: EntryProbe } },
];

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
/** `row`'s ⋯ menu's items, the menu closed again after. */
const rowMenu = async (row: () => Element | null | undefined) => {
  await userEvent.click(
    await found(() => row()?.querySelector<HTMLButtonElement>('button[aria-label^="Actions for"]')),
  );
  await expect.poll(() => menuItems().length).toBeGreaterThan(0);
  const items = menuItems();
  await userEvent.keyboard("{Escape}");
  await waitUntil(() => !document.querySelector("[role=menu]"), "the menu closed");
  return items;
};

afterEach(() => vi.useRealTimers());

describe("timeline rows", () => {
  test("a sheet opening and closing renders no row; a change to one entry renders that row only; a filter link follows the search", async () => {
    const device = await renderWithDevice({ route: ROUTES, url: T, fixtures: world(10), frame: true });
    await found(() => rowWith("Dizzy when standing"));
    const shown = rows().length;
    expect(shown).toBeGreaterThan(5);

    for (const sheet of [`${T}/new/symptom`, `${T}/new/vital?type=heartRate`]) {
      renders.ids.length = 0;
      go(sheet);
      await found(SHEET);
      await device.settle();
      go(T);
      await expect.poll(SHEET).toBeNull();
      await device.settle();
      expect(renders.ids, sheet).toEqual([]);
    }

    renders.ids.length = 0;
    renders.replaced.length = 0;
    const occurredAt = String(SAM_SYMPTOM.row.occurred_at);
    await device.sync([
      fx.symptom({
        id: SAM_SYMPTOM.id,
        name: "Dizzy when standing",
        severity: 7,
        occurredAt,
        createdBy: SAM.id,
      }),
    ]);
    await device.settle();
    expect(new Set(renders.ids)).toEqual(new Set([SAM_SYMPTOM.id]));
    // The watch handed over every row again, and only the changed one's entry is a new object.
    expect(new Set(renders.replaced)).toEqual(new Set([SAM_SYMPTOM.id]));

    // Only Sam's entries: the symptom's row stays, and its kind link keeps the author.
    go(`${T}?author=${SAM.id}`);
    await expect.poll(() => rows().length).toBeLessThan(shown);
    const link = new URL(iconOf(rowWith("Dizzy when standing")!).href);
    expect(link.searchParams.getAll("author")).toEqual([SAM.id.toLowerCase()]);
    expect(link.searchParams.getAll("kind")).toEqual(["symptom"]);
  });

  test("a note's preview, a medication and a tag each render only the rows they change", async () => {
    const lisinopril = fx.medication({ name: "Lisinopril", strength: "10 mg" });
    const doses = [5, 6].map((m) =>
      fx.dose({ medicationId: lisinopril.id, occurredAt: at(new Date(Date.now() - m * 60_000)) }),
    );
    const device = await renderWithDevice({
      route: ROUTES,
      url: T,
      fixtures: [...world(4), lisinopril, ...doses],
      frame: true,
    });
    await found(() => rowWith("Dizzy when standing"));
    await expect.poll(() => rows().length).toBeGreaterThan(8);
    const change = async (fixtures: Parameters<typeof device.sync>[0]) => {
      renders.ids.length = 0;
      renders.replaced.length = 0;
      await device.sync(fixtures);
      await device.settle();
    };

    // A live note's preview changes: its entry and row only.
    await change([
      fx.document({ ownerId: LONG_NOTE.id, text: "Slept through the night.", editedAt: at(new Date()) }),
    ]);
    expect(new Set(renders.ids)).toEqual(new Set([LONG_NOTE.id]));
    expect(new Set(renders.replaced)).toEqual(new Set([LONG_NOTE.id]));

    // A medication changes: the entries naming it, no others.
    const ingredients = JSON.stringify({ lines: [{ strength: "20 mg" }] });
    await change([{ ...lisinopril, row: { ...lisinopril.row, ingredients } }]);
    const doseIds = new Set(doses.map((d) => d.id));
    expect(new Set(renders.ids)).toEqual(doseIds);
    expect(new Set(renders.replaced)).toEqual(doseIds);

    // Tagging one entry renders its row; no entry is replaced.
    const care = tag();
    await change([care, recordTag(care.id, SAM_SYMPTOM.id)]);
    expect(new Set(renders.ids)).toEqual(new Set([SAM_SYMPTOM.id]));
    expect(renders.replaced).toEqual([]);
  });

  test("Back to a restored window renders each row once: the watches' first answers, the same rows, render none again", async () => {
    const lisinopril = fx.medication({ name: "Lisinopril", strength: "10 mg" });
    const doses = [5, 6].map((m) =>
      fx.dose({ medicationId: lisinopril.id, occurredAt: at(new Date(Date.now() - m * 60_000)) }),
    );
    const device = await renderWithDevice({
      route: ROUTES,
      url: T,
      fixtures: [...world(40), lisinopril, ...doses],
      frame: true,
    });
    await found(() => rowWith("Lisinopril"));
    // Two pages: a window past one page is the least that's restored with its rows.
    await waitUntil(() => {
      if (rows().length > PAGE_SIZE) return true;
      window.scrollTo(0, document.documentElement.scrollHeight);
      return false;
    }, "the second page");
    await device.settle();
    const shown = rows().length;

    go(`/app/groups/${TEST_GROUP.id}/entries/${SAM_SYMPTOM.id}`);
    await waitUntil(() => document.querySelector("main h1")?.textContent === "Entry page", "the entry page");
    renders.ids.length = 0;
    await userEvent.click(
      await found(() => [...document.querySelectorAll("button")].find((b) => b.textContent === "Go back")),
    );
    await waitUntil(() => rows().length > 0, "the timeline");
    await device.settle();
    expect(rows().length).toBe(shown);
    // Each row once, as the restored window mounts: not again as each watch answers with what it shows.
    const counts = new Map<string, number>();
    for (const id of renders.ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    expect([...counts].filter(([, n]) => n > 1)).toEqual([]);
    for (const dose of doses) expect(counts.get(dose.id)).toBe(1);
  });

  test("an event's Remind me goes when its time passes, with no change to the entry, rendering that row alone", async () => {
    const start = TEST_NOW;
    fixClock(start);
    // Under way: begun five minutes ago, ending in two.
    const call = fx.event({
      title: "Clinic phone call",
      occurredAt: at(new Date(start - 5 * 60_000)),
      endsAt: at(new Date(start + 2 * 60_000)),
    });
    const device = await renderWithDevice({
      route: ROUTES,
      url: T,
      fixtures: [...world(4), call],
      frame: true,
    });
    const row = () => rowWith("Clinic phone call");
    expect(await rowMenu(row)).toContain("Remind me");

    renders.ids.length = 0;
    vi.advanceTimersByTime(3 * 60_000);
    await expect.poll(() => renders.ids).toEqual([call.id]);
    expect(await rowMenu(row)).not.toContain("Remind me");

    // The clock moves on between ticks, and a row arriving then reads the
    // clock, not the last tick: a visit that ended a minute ago offers no
    // Remind me.
    vi.setSystemTime(start + 5 * 60_000);
    const visit = fx.event({
      title: "Pharmacy visit",
      occurredAt: at(new Date(start - 60_000)),
      endsAt: at(new Date(start + 4 * 60_000)),
    });
    await device.sync([visit]);
    expect(await rowMenu(() => rowWith("Pharmacy visit"))).not.toContain("Remind me");
  });
});
