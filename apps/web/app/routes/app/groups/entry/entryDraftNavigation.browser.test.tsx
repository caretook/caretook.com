import type { ContextType } from "react";
import type { RouteObject } from "react-router";
import type { DeviceRoute } from "../../../../../test/device";
import type { NavigateFunction } from "react-router";
import type { Route } from "./+types/route";

import { useContext, useLayoutEffect, useState } from "react";
import {
  createBrowserRouter,
  redirect,
  RouterContextProvider,
  RouterProvider,
  UNSAFE_DataRouterContext,
  UNSAFE_FrameworkContext,
  useLocation,
  useNavigate,
} from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { entryMembers } from "@caretook/data/i18n";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { draftState, eventDraftFor } from "~/lib/assistant/quickEntryDraft";
import { plannerReturnState } from "~/lib/appointments/plannerReturn";
import { renderWithDevice } from "../../../../../test/device";
import { found, waitUntil } from "../../../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { PROBE } from "../../../../../test/probe";
import { closeSheet } from "../providers/providerWorld";
import * as entryRoute from "./route";

// A draft's first save gives its page the entry's own URL. An open sheet is
// neither closed nor asked about by it, and it never cancels a navigation
// under way: it waits, and happens only if that one is called off.

const HOME = appUrls.timeline(TEST_GROUP.id);
const NEW_EVENT = appUrls.newEntry(TEST_GROUP.id, "event");
const SLOW = `/app/groups/${TEST_GROUP.id}/slow`;
const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;
const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const ALVAREZ = fx.provider({ name: "Dr. Elena Alvarez" });

let go: NavigateFunction;
let state: unknown;
let dataRouter: ContextType<typeof UNSAFE_DataRouterContext> = null;
let framework: ContextType<typeof UNSAFE_FrameworkContext>;
function Nav() {
  const ofRouter = useContext(UNSAFE_DataRouterContext);
  const ofFramework = useContext(UNSAFE_FrameworkContext);
  const navigate = useNavigate();
  const location = useLocation();
  useLayoutEffect(() => {
    go = navigate;
    state = location.state;
    dataRouter = ofRouter;
    framework = ofFramework;
  }, [navigate, location, ofRouter, ofFramework]);
  return null;
}

/** A load that waits for `open`, saying when it has begun. */
const gate = () => {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  const wait = vi.fn(() => opened);
  return { wait, open: () => open(), begun: () => waitUntil(() => wait.mock.calls.length > 0, "the load") };
};
type Gate = ReturnType<typeof gate>;
let slow: Gate;
/** Where the slow page's load sends the person instead. */
let slowTo: string | null = null;
/** Set by a test to keep a stored entry's load waiting. */
let entryLoad: Gate | null = null;
/** The role of the person whose page it is. */
let role: "caretaker" | "easy_helper" = "caretaker";

const Entry = entryRoute.default;
function EntryWithSheet(props: Parameters<typeof Entry>[0]) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Nav />
      <Entry {...props} />
      <button type="button" onClick={() => setOpen(true)}>
        Open the sheet
      </button>
      <Sheet isOpen={open} onOpenChange={setOpen} title="A sheet" guardChanges>
        <form>
          <input aria-label="What" />
        </form>
      </Sheet>
    </>
  );
}
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/entries/:entryId",
    id: "entry",
    module: {
      ...entryRoute,
      default: EntryWithSheet,
      clientLoader: async (args: Route.ClientLoaderArgs) => {
        if (args.params.entryId !== "new") await entryLoad?.wait();
        return entryRoute.clientLoader(args);
      },
    },
  },
  {
    path: "/app/groups/:groupId/slow",
    module: {
      clientLoader: async () => {
        await slow.wait();
        if (slowTo) throw redirect(slowTo);
        return null;
      },
      default: () => (
        <>
          <Nav />
          <p data-slow="">Slow</p>
        </>
      ),
    },
  },
  {
    ...PROBE,
    module: {
      default: () => (
        <>
          <Nav />
          <p data-home="">Home</p>
        </>
      ),
    },
  },
];

const TITLE = () => document.querySelector<HTMLInputElement>("main header input");
const EDITOR = () => document.querySelector<HTMLElement>("main .ProseMirror");
const FIELD = () => document.querySelector<HTMLInputElement>("[data-sheet=panel] input");
const ASKED = () => document.querySelector("dialog[open]");
const TOAST = () => document.querySelector('[role="alertdialog"]');
/** An error the page shows: an alert with nothing in it says none. */
const ERROR = () => document.querySelector('main [role="alert"]:not(:empty)');
const chips = () =>
  [...document.querySelectorAll('main header [data-region="with"] li[data-chip]')].map((li) =>
    li.textContent.trim(),
  );

/** Take the draft's provider off in the People sheet, and close it. */
const dropProvider = async () => {
  await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
  await userEvent.click(await found(() => document.querySelector<HTMLElement>("[data-people-button]")));
  const name = entryMembers.text.sheet.list.remove.replace("{{name}}", "Dr. Elena Alvarez");
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>(`[role=dialog] button[aria-label="${name}"]`)),
  );
  await expect.poll(chips).toEqual([]);
  await closeSheet();
};

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

/** What the page is opened with: a draft is made for the person whose copy is open, so after the device. */
type Opened = (() => object) | null;
/** A new event's page opened from home, its title typed, the next write held. */
const typed = async (opened: Opened = null, title = "Haircut", first?: () => Promise<void>) => {
  const device = await renderWithDevice({
    route: ROUTES,
    url: HOME,
    role: null,
    fixtures: [{ ...ME, row: { ...ME.row, role } }, ALVAREZ],
  });
  await go(NEW_EVENT, { state: opened?.() });
  await found(EDITOR);
  await device.settle();
  await first?.();
  const { drizzle } = device.db;
  const real = drizzle.transaction.bind(drizzle);
  const write = gate();
  vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
    await write.wait();
    return real(run, config);
  });
  await userEvent.fill(await found(TITLE), title);
  return { device, write };
};
/** The same, its save begun and held. */
const saving = async (opened: Opened = null, title = "Haircut") => {
  const made = await typed(opened, title);
  await userEvent.keyboard("{Tab}");
  await made.write.begun();
  return made;
};
/** A changed sheet over a new event whose save is held. */
const sheetOver = async () => {
  const made = await typed();
  await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
  await made.write.begun();
  await userEvent.fill(await found(FIELD), "typed");
  return made;
};
const saveEnds = async ({ device, write }: { device: Device; write: Gate }) => {
  write.open();
  await waitUntil(TOAST, "the saved toast");
  await device.settle();
};
const at = (device: Device, where: string | RegExp) =>
  expect
    .poll(() => device.location())
    .toEqual(typeof where === "string" ? where : expect.stringMatching(where));
const entries = (device: Device) =>
  device.query<{ id: string; title: string }>("SELECT id, title FROM timeline_entry");

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const motion = (value: string | null) =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: value ? [{ name: "prefers-reduced-motion", value }] : [],
  });

beforeEach(() => {
  slow = gate();
  slowTo = null;
  entryLoad = null;
  role = "caretaker";
});
afterEach(async () => {
  vi.restoreAllMocks();
  await motion(null);
});

describe.each(["no-preference", "reduce"])("a changed sheet over the draft (reduced motion: %s)", (pref) => {
  beforeEach(() => motion(pref));

  test("the save asks nothing, and the sheet keeps its text and focus", async () => {
    const made = await sheetOver();
    const { device } = made;
    const field = FIELD();
    let asked = false;
    let closing = false;
    const observer = new MutationObserver(() => {
      asked ||= !!ASKED();
      closing ||= !!document.querySelector("[data-sheet=overlay][data-closing]");
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    await saveEnds(made);
    await at(device, ON_ENTRY);
    await userEvent.keyboard(" on");
    await device.settle();
    observer.disconnect();
    expect([asked, closing]).toEqual([false, false]);
    expect(FIELD()).toBe(field);
    expect(field?.value).toBe("typed on");
    expect(document.activeElement).toBe(field);
  });

  test("a leave asked about is called off: the URL is the entry's then, the sheet as it was", async () => {
    const made = await sheetOver();
    const { device } = made;
    void go(HOME);
    await waitUntil(ASKED, "the question");
    await saveEnds(made);
    expect(device.location()).toBe(NEW_EVENT);
    expect(ASKED()).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await at(device, ON_ENTRY);
    await device.settle();
    expect(FIELD()?.value).toBe("typed");
    expect(ASKED()).toBeNull();
  });

  test("a leave asked about goes ahead: no replace, the page asked for", async () => {
    const made = await sheetOver();
    void go(HOME);
    await waitUntil(ASKED, "the question");
    await saveEnds(made);
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await found(() => document.querySelector("[data-home]"));
    await made.device.settle();
    expect(made.device.location()).toBe(HOME);
  });

  test.each([
    ["a link", () => go(HOME)],
    ["Back", () => go(-1)],
  ])("%s asked about while the entry's URL loads can still go ahead", async (_, leave) => {
    entryLoad = gate();
    const made = await sheetOver();
    await saveEnds(made);
    await entryLoad.begun();
    void leave();
    await waitUntil(ASKED, "the question");
    entryLoad.open();
    await at(made.device, ON_ENTRY);
    await made.device.settle();
    expect(ASKED()).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await found(() => document.querySelector("[data-home]"));
    await made.device.settle();
    expect(made.device.location()).toBe(HOME);
  });
});

describe("a save ending while another page loads", () => {
  test("the page asked for shows, and stays", async () => {
    const made = await saving();
    const { device } = made;
    void go(SLOW);
    await slow.begun();
    await saveEnds(made);
    expect(device.location()).toBe(NEW_EVENT);
    slow.open();
    await at(device, SLOW);
    await device.settle();
    expect(device.location()).toBe(SLOW);
    expect(await entries(device)).toMatchObject([{ title: "Haircut" }]);
  });

  test("called off (sent back here): the URL is the entry's, the page as it was", async () => {
    slowTo = NEW_EVENT;
    const opened = plannerReturnState({ from: HOME, added: true, idx: null });
    const made = await saving(() => opened);
    const { device } = made;
    const editor = EDITOR();
    void go(SLOW);
    await slow.begun();
    await saveEnds(made);
    expect(device.location()).toBe(NEW_EVENT);
    slow.open();
    await at(device, ON_ENTRY);
    await device.settle();
    expect(EDITOR()).toBe(editor);
    expect(state).toMatchObject(opened);
    expect(await entries(device)).toHaveLength(1);
  });

  test("a page asked for while the entry's URL loads shows, and stays", async () => {
    entryLoad = gate();
    const made = await saving();
    const { device } = made;
    await saveEnds(made);
    await entryLoad.begun();
    void go(SLOW);
    await slow.begun();
    entryLoad.open();
    slow.open();
    await at(device, SLOW);
    await device.settle();
    expect(device.location()).toBe(SLOW);
  });

  test("that one called off too: the URL is the entry's after all", async () => {
    slowTo = NEW_EVENT;
    entryLoad = gate();
    const made = await saving();
    const { device } = made;
    await saveEnds(made);
    await entryLoad.begun();
    void go(SLOW);
    await slow.begun();
    entryLoad.open();
    slow.open();
    await at(device, ON_ENTRY);
    await device.settle();
    expect(await entries(device)).toHaveLength(1);
  });
});

describe("Back to the draft's URL after such a navigation", () => {
  const leftAndBack = async (opened: Opened, title?: string) => {
    const made = await saving(opened, title);
    const { device } = made;
    void go(SLOW);
    await slow.begun();
    await saveEnds(made);
    slow.open();
    await found(() => document.querySelector("[data-slow]"));
    void go(-1);
    await found(EDITOR);
    await device.settle();
    return device;
  };

  test("a plain new event: an empty one, nothing written; what was saved is kept", async () => {
    const device = await leftAndBack(null);
    expect(device.location()).toBe(NEW_EVENT);
    expect(TITLE()?.value).toBe("");
    expect(await entries(device)).toMatchObject([{ title: "Haircut" }]);
  });

  test("Jot's draft: the saved event under its own URL, and a change to it is saved there", async () => {
    const draft = () =>
      draftState(
        eventDraftFor({
          type: "addEvent",
          title: "Dr. Elena Alvarez",
          occurredAt: "2027-06-09T17:00:00.000Z",
          providerIds: [ALVAREZ.id],
          timeZone: "America/Los_Angeles",
        }),
      );
    const device = await leftAndBack(draft, "Checkup");
    const [event, ...more] = await entries(device);
    expect(more).toEqual([]);
    expect(event?.title).toBe("Checkup");
    await at(device, appUrls.entry(TEST_GROUP.id, event!.id));
    await expect.poll(() => TITLE()?.value).toBe("Checkup");
    await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    await userEvent.fill(await found(TITLE), "Yearly checkup");
    await userEvent.keyboard("{Tab}");
    await expect.poll(() => entries(device)).toEqual([{ id: event!.id, title: "Yearly checkup" }]);
    expect(await device.query("SELECT id FROM note_document")).toHaveLength(1);
    await go(-1);
    await at(device, HOME);
  });
});

describe("Back to Jot's draft while its first save runs", () => {
  const EVENT = () =>
    eventDraftFor({
      type: "addEvent",
      title: "Dr. Elena Alvarez",
      occurredAt: "2027-06-09T17:00:00.000Z",
      providerIds: [ALVAREZ.id],
      timeZone: "America/Los_Angeles",
    });
  const rows = (device: Device) =>
    device.query<{ id: string; title: string; place: string | null; series_id: string | null }>(
      "SELECT id, title, place, series_id FROM timeline_entry ORDER BY occurred_at",
    );
  const PLACE = () => document.querySelector<HTMLInputElement>("main header [data-place] input");
  const fill = async (field: () => HTMLInputElement | null, text: string) => {
    await userEvent.fill(await found(field), text);
    await userEvent.keyboard("{Enter}");
  };
  const repeatWeekly = async () => {
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>("main [data-repeat-button]")),
    );
    const preset = () =>
      document.querySelector<HTMLSelectElement>('[data-repeat-field] select[name="repeat"]');
    await userEvent.selectOptions(await found(preset), "weekly");
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await waitUntil(() => !document.querySelector("[data-repeat-field]"), "the repeat sheet to close");
  };

  /** Jot's draft, `first` done on it and its save held, left, and gone Back to; every write waits its turn. */
  const back = async (first: () => Promise<void>, fails = false) => {
    const draft = EVENT();
    const device = await renderWithDevice({ route: ROUTES, url: HOME, role: null, fixtures: [ME, ALVAREZ] });
    await go(NEW_EVENT, { state: draftState(draft) });
    await found(EDITOR);
    await device.settle();
    const { drizzle } = device.db;
    const real = drizzle.transaction.bind(drizzle);
    const write = gate();
    let failing = fails;
    vi.spyOn(drizzle, "transaction").mockImplementation(async (run, config) => {
      const fail = failing;
      failing = false;
      await write.wait();
      if (fail) throw new Error("the disk is full");
      return real(run, config);
    });
    await first();
    await write.begun();
    await go(HOME);
    await found(() => document.querySelector("[data-home]"));
    await go(-1);
    await found(EDITOR);
    await device.settle();
    expect(await rows(device)).toEqual([]);
    return { device, write, id: draft.id! };
  };
  /** Released: what was saved, once nothing is being written. */
  const released = async ({ device, write }: Awaited<ReturnType<typeof back>>) => {
    write.open();
    await at(device, ON_ENTRY);
    await device.settle();
    expect(ERROR()).toBeNull();
    expect(document.querySelector("main")?.textContent).not.toMatch(/UNIQUE|constraint/i);
    return rows(device);
  };
  const documents = (device: Device, id: string) =>
    device.query("SELECT id FROM note_document WHERE id = ?", [id]);
  const titled = () => fill(TITLE, "Checkup");

  test("a title typed", async () => {
    const made = await back(titled);
    await fill(TITLE, "Yearly checkup");
    const saved = await released(made);
    expect(saved).toEqual([{ id: made.id, title: "Yearly checkup", place: null, series_id: null }]);
    expect(made.device.location()).toBe(appUrls.entry(TEST_GROUP.id, made.id));
    expect(await documents(made.device, made.id)).toHaveLength(1);
    await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    await expect.poll(() => TITLE()?.value).toBe("Yearly checkup");
  });

  test("text typed", async () => {
    const said = vi.spyOn(console, "error");
    const made = await back(titled);
    await userEvent.click(await found(EDITOR));
    await userEvent.keyboard("Bring the folder");
    const saved = await released(made);
    expect(saved).toMatchObject([{ id: made.id, title: "Checkup" }]);
    expect(await documents(made.device, made.id)).toHaveLength(1);
    await expect
      .poll(() => made.device.query("SELECT id FROM note_update WHERE document_id = ?", [made.id]))
      .not.toEqual([]);
    expect(EDITOR()?.textContent).toBe("Bring the folder");
    expect(said).not.toHaveBeenCalled();
  });

  test("a place typed, then a title", async () => {
    const made = await back(titled);
    await fill(PLACE, "12 Elm St");
    await fill(TITLE, "Yearly checkup");
    expect(await released(made)).toEqual([
      { id: made.id, title: "Yearly checkup", place: "12 Elm St", series_id: null },
    ]);
  });

  test("a provider dropped: the event is without them", async () => {
    const made = await back(titled);
    await dropProvider();
    await fill(TITLE, "Yearly checkup");
    expect(await released(made)).toMatchObject([{ title: "Yearly checkup" }]);
    expect(await made.device.query("SELECT id FROM timeline_entry_provider")).toEqual([]);
  });

  test.each([
    ["alone", null],
    ["and a title", "Yearly checkup"],
  ])("a repeat picked, %s: the event is its series' first visit", async (_, title) => {
    const made = await back(titled);
    await repeatWeekly();
    if (title) await fill(TITLE, title);
    made.write.open();
    const series = () => made.device.query<{ id: string }>("SELECT id FROM appointment_series");
    await expect.poll(async () => (await series()).length).toBe(1);
    const [event] = await released(made);
    expect(event).toMatchObject({
      id: made.id,
      title: title ?? "Checkup",
      series_id: (await series())[0]!.id,
    });
    expect(await documents(made.device, made.id)).toHaveLength(1);
  });

  test("saved as a series, and a repeat and a title on the second showing: one series, the title its visit's", async () => {
    const made = await back(async () => {
      await repeatWeekly();
      await titled();
    });
    await repeatWeekly();
    await fill(TITLE, "Yearly checkup");
    const [event] = await released(made);
    const series = await made.device.query<{ id: string }>("SELECT id FROM appointment_series");
    expect(series).toHaveLength(1);
    expect(event).toMatchObject({ id: made.id, title: "Yearly checkup", series_id: series[0]!.id });
    expect(await documents(made.device, made.id)).toHaveLength(1);
  });

  test("nothing changed: it takes the entry's URL", async () => {
    const made = await back(titled);
    expect(await released(made)).toMatchObject([{ id: made.id, title: "Checkup" }]);
  });

  test("the first save fails: the second saves as usual", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const made = await back(async () => {
      await userEvent.click(await found(EDITOR));
      await userEvent.keyboard("Bring");
    }, true);
    await fill(TITLE, "Yearly checkup");
    expect(await released(made)).toMatchObject([{ id: made.id, title: "Yearly checkup" }]);
    expect(await documents(made.device, made.id)).toHaveLength(1);
    await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    expect(said).toHaveBeenCalled();
  });
});

describe("a change made while the draft's first save is held", () => {
  type Row = {
    id: string;
    title: string;
    place: string | null;
    all_day: number;
    ends_at: string | null;
    occurred_at: string;
    series_id: string | null;
    series_detached: number;
  };
  const HELD = { place: "12 Elm St", title: "Long haircut" };
  const rows = (device: Device) => device.query<Row>("SELECT * FROM timeline_entry ORDER BY occurred_at");
  const PLACE = () => document.querySelector<HTMLInputElement>("main header [data-place] input");
  const WHEN = () => document.querySelector<HTMLElement>('[role=dialog][aria-label="When it happened"]');
  const button = (text: string) =>
    [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
  const fill = async (field: () => HTMLInputElement | null, text: string) => {
    await userEvent.fill(await found(field), text);
    await userEvent.keyboard("{Enter}");
  };
  const title = (text: string) => fill(TITLE, text);
  const place = (text: string) => fill(PLACE, text);
  const schedule = async (edit: () => Promise<unknown>) => {
    await userEvent.click(page.getByRole("button", { name: "Change when it happened" }));
    await found(WHEN);
    await edit();
    await userEvent.click(await found(() => button("Done")));
    await waitUntil(() => !WHEN(), "the time to close");
  };
  const allDay = () =>
    schedule(async () => userEvent.click(await found(() => WHEN()?.querySelector("input[type=checkbox]"))));
  const end = () => schedule(async () => userEvent.click(await found(() => button("Add an end time"))));
  /** Its start an hour later. */
  const later = () =>
    schedule(async () => {
      (await found(() => WHEN()?.querySelector<HTMLElement>('[data-type="hour"]'))).focus();
      await userEvent.keyboard("{ArrowUp}");
    });
  const repeat = async (every: string) => {
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>("main [data-repeat-button]")),
    );
    const preset = () =>
      document.querySelector<HTMLSelectElement>('[data-repeat-field] select[name="repeat"]');
    await userEvent.selectOptions(await found(preset), every);
    await userEvent.click(page.getByRole("button", { name: "Done", exact: true }));
    await waitUntil(() => !document.querySelector("[data-repeat-field]"), "the repeat sheet to close");
  };
  /** Released: the event's row, the page at its URL with nothing left to write. */
  const released = async ({ device, write }: { device: Device; write: Gate }) => {
    await saveEnds({ device, write });
    await at(device, ON_ENTRY);
    await device.settle();
    const { pathname } = new URL(device.location(), "http://localhost");
    return (await rows(device)).find((row) => pathname.endsWith(row.id));
  };
  /** The event's own uploads: its first write, then each change's columns. */
  const uploads = async (device: Device) =>
    (await device.queued())
      .filter(({ type }) => type === "timeline_entry")
      .map(({ op, data }) => (op === "PATCH" ? Object.keys(data ?? {}).sort() : op));
  const onlyThen = (...columns: string[]) => ["PUT", [...columns, "updated_at", "updated_by"].sort()];
  /** Uploads without who and when, which a write by the same person may leave out. */
  const written = async (device: Device) =>
    (await uploads(device)).map((u) => (Array.isArray(u) ? u.filter((c) => !c.startsWith("updated_")) : u));
  const then = (...columns: string[]) =>
    onlyThen(...columns).map((u) => (Array.isArray(u) ? u.filter((c) => !c.startsWith("updated_")) : u));
  const jot = () =>
    draftState(
      eventDraftFor({
        type: "addEvent",
        title: "Dr. Elena Alvarez",
        occurredAt: "2027-06-09T17:00:00.000Z",
        providerIds: [ALVAREZ.id],
        timeZone: "America/Los_Angeles",
      }),
    );

  test("nothing changed: one write", async () => {
    const made = await saving();
    expect(await released(made)).toMatchObject({ title: "Haircut" });
    expect(await written(made.device)).toEqual(["PUT"]);
  });

  test("a place", async () => {
    const made = await saving();
    await place(HELD.place);
    expect(await released(made)).toMatchObject({ title: "Haircut", place: HELD.place });
    expect(await written(made.device)).toEqual(then("place"));
    await expect.poll(() => PLACE()?.value).toBe(HELD.place);
  });

  test("a title", async () => {
    const made = await saving();
    await title(HELD.title);
    expect(await released(made)).toMatchObject({ title: HELD.title });
    expect(await written(made.device)).toEqual(then("title"));
    await expect.poll(() => TITLE()?.value).toBe(HELD.title);
  });

  test("a time", async () => {
    const made = await saving();
    const before = document.querySelector("main header time")?.getAttribute("datetime");
    await later();
    const saved = await released(made);
    const moved = new Date(saved!.occurred_at).getTime() - new Date(before!).getTime();
    expect(moved).toBe(3_600_000);
    expect(await written(made.device)).toEqual(then("occurred_at"));
  });

  test("an end", async () => {
    const made = await saving();
    await end();
    const saved = await released(made);
    const lasts = new Date(saved!.ends_at!).getTime() - new Date(saved!.occurred_at).getTime();
    expect(lasts).toBe(3_600_000);
    expect(await written(made.device)).toEqual(then("ends_at"));
  });

  test("all day", async () => {
    const made = await saving();
    await allDay();
    expect(await released(made)).toMatchObject({ all_day: 1, ends_at: null });
    expect(await written(made.device)).toEqual(then("all_day", "occurred_at"));
  });

  test("several, one of them twice: the last values, in one write", async () => {
    const made = await saving();
    await place("1 Oak St");
    await title(HELD.title);
    await place(HELD.place);
    expect(await released(made)).toMatchObject(HELD);
    expect(await written(made.device)).toEqual(then("place", "title"));
  });

  test("a place typed and emptied again: none, and no more written", async () => {
    const made = await saving();
    await place(HELD.place);
    await place("");
    expect(await released(made)).toMatchObject({ place: null });
    expect(await written(made.device)).toEqual(["PUT"]);
  });

  test("the save fails: the change is on the page, and written by the next", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = vi.fn((event: PromiseRejectionEvent) => event.preventDefault());
    window.addEventListener("unhandledrejection", refused);
    try {
      const { device, write } = await typed();
      const { drizzle } = device.db;
      const transaction = vi.spyOn(drizzle, "transaction");
      transaction.mockReset();
      transaction.mockImplementationOnce(async () => {
        await write.wait();
        throw new Error("the disk is full");
      });
      await userEvent.click(await found(EDITOR));
      await userEvent.keyboard("Bring");
      await write.begun();
      await place(HELD.place);
      write.open();
      await device.settle();
      expect(await rows(device)).toEqual([]);
      expect(PLACE()?.value).toBe(HELD.place);
      await title(HELD.title);
      await at(device, ON_ENTRY);
      await device.settle();
      expect(await rows(device)).toMatchObject([HELD]);
      expect(await written(device)).toEqual(["PUT"]);
    } finally {
      window.removeEventListener("unhandledrejection", refused);
    }
  });

  test("the change's own write fails: the next one writes it too", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refused = vi.fn((event: PromiseRejectionEvent) => event.preventDefault());
    window.addEventListener("unhandledrejection", refused);
    try {
      const made = await saving(jot, "Checkup");
      const { device, write } = made;
      vi.spyOn(device.db.drizzle, "transaction").mockRejectedValueOnce(new Error("the disk is full"));
      await place(HELD.place);
      write.open();
      await waitUntil(() => refused.mock.calls.length > 0, "the failure");
      await device.settle();
      await title(HELD.title);
      await at(device, ON_ENTRY);
      await device.settle();
      expect(await rows(device)).toMatchObject([HELD]);
      await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    } finally {
      window.removeEventListener("unhandledrejection", refused);
    }
  });

  test("a change made while that change is written", async () => {
    const made = await saving();
    const { drizzle } = made.device.db;
    const second = gate();
    const real = drizzle.transaction.bind(drizzle);
    vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
      await second.wait();
      return real(run, config);
    });
    await place(HELD.place);
    made.write.open();
    await second.begun();
    await title(HELD.title);
    second.open();
    await waitUntil(TOAST, "the saved toast");
    await at(made.device, ON_ENTRY);
    await made.device.settle();
    expect(await rows(made.device)).toMatchObject([HELD]);
    expect(await written(made.device)).toEqual([...then("place"), ["title"]]);
  });

  test("another device's change to another field stays", async () => {
    const made = await saving();
    const { drizzle } = made.device.db;
    const second = gate();
    const real = drizzle.transaction.bind(drizzle);
    vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
      await second.wait();
      return real(run, config);
    });
    await place(HELD.place);
    made.write.open();
    await second.begun();
    await made.device.query("UPDATE timeline_entry SET title = 'Trim'");
    second.open();
    await at(made.device, ON_ENTRY);
    await made.device.settle();
    expect(await rows(made.device)).toMatchObject([{ title: "Trim", place: HELD.place }]);
  });

  test("an Easy helper: theirs, as any change to what they made", async () => {
    role = "easy_helper";
    const made = await saving();
    await title(HELD.title);
    expect(await released(made)).toMatchObject({ title: HELD.title });
    expect(ERROR()).toBeNull();
  });

  test("made a viewer meanwhile: it's refused, and said", async () => {
    const made = await saving();
    await place(HELD.place);
    await made.device.sync({ ...ME, row: { ...ME.row, role: "viewer" } });
    await made.device.settle();
    expect(await released(made)).toMatchObject({ title: "Haircut", place: null });
    expect(await written(made.device)).toEqual(["PUT"]);
    await found(ERROR);
  });

  describe("with a provider on the draft", () => {
    test("while its row is written", async () => {
      const made = await saving(jot, "Checkup");
      await place(HELD.place);
      await later();
      expect(await released(made)).toMatchObject({ title: "Checkup", place: HELD.place });
      expect(await written(made.device)).toEqual(then("occurred_at", "place"));
      await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    });

    test("while they're linked", async () => {
      const made = await saving(jot, "Checkup");
      const { drizzle } = made.device.db;
      const link = gate();
      const real = drizzle.insert.bind(drizzle);
      vi.spyOn(drizzle, "insert").mockImplementationOnce(((table: Parameters<typeof real>[0]) => ({
        values: async (row: never) => {
          await link.wait();
          await real(table).values(row);
        },
      })) as unknown as typeof real);
      made.write.open();
      await link.begun();
      await place(HELD.place);
      link.open();
      expect(await released(made)).toMatchObject({ title: "Checkup", place: HELD.place });
      expect(await written(made.device)).toEqual(then("place"));
      await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    });

    test("one dropped: the event is without them", async () => {
      const made = await saving(jot, "Checkup");
      await dropProvider();
      await released(made);
      expect(await made.device.query("SELECT id FROM timeline_entry_provider")).toEqual([]);
    });
  });

  describe("with a repeat picked", () => {
    const series = (device: Device) =>
      device.query<{ id: string; title: string; rule: string }>("SELECT * FROM appointment_series");
    const savingSeries = async () => {
      const made = await typed(null, "Haircut", () => repeat("weekly"));
      await userEvent.keyboard("{Tab}");
      await made.write.begun();
      return made;
    };

    test.each([
      ["a place", () => place(HELD.place), { place: HELD.place }],
      ["a title", () => title(HELD.title), { title: HELD.title }],
      ["all day", allDay, { all_day: 1 }],
      ["an end", end, { ends_at: expect.any(String) as string }],
    ])("%s: its first visit's alone, and nothing asked", async (_, change, expected) => {
      const made = await savingSeries();
      await change();
      const saved = await released(made);
      const [one, ...more] = await series(made.device);
      expect(more).toEqual([]);
      expect(saved).toMatchObject({ ...expected, series_id: one?.id, series_detached: 1 });
      expect(one?.title).toBe("Haircut");
      const others = (await rows(made.device)).filter((row) => row.id !== saved!.id);
      expect(others.every((row) => row.title === "Haircut" && !row.place && !row.series_detached)).toBe(true);
      expect(ASKED()).toBeNull();
    });

    test("nothing changed: the first visit isn't taken off its series", async () => {
      const made = await savingSeries();
      expect(await released(made)).toMatchObject({ series_detached: 0 });
      expect(ASKED()).toBeNull();
    });

    test("picked while a single event's save is held: it's that series' first visit", async () => {
      const made = await saving();
      await repeat("weekly");
      const saved = await released(made);
      const [one, ...more] = await series(made.device);
      expect(more).toEqual([]);
      expect(saved).toMatchObject({ title: "Haircut", series_id: one?.id });
      expect(document.querySelector("[data-repeat-lost]")).toBeNull();
    });
  });
});

describe("a save ending between a step back and its popstate, in the browser's own history", () => {
  const start = { state: null as unknown, url: "" };
  let router: ReturnType<typeof createBrowserRouter> | null = null;
  beforeEach(() => {
    start.state = window.history.state as unknown;
    start.url = window.location.href;
  });
  afterEach(() => {
    router?.dispose();
    router = null;
    vi.restoreAllMocks();
    window.history.replaceState(start.state, "", start.url);
  });

  /** A new event's save held, as `saving`, in a router on `window.history`; `step` lets a held step back go. */
  const held = async (before?: () => Promise<unknown>) => {
    const device = await renderWithDevice({ route: ROUTES, url: HOME, role: null, fixtures: [ME, ALVAREZ] });
    const routes = dataRouter!.router.routes as RouteObject[];
    const context = framework;
    await device.screen.unmount();
    window.history.replaceState(null, "", HOME);
    router = createBrowserRouter(routes, { getContext: () => new RouterContextProvider() });
    const screen = await render(
      <UNSAFE_FrameworkContext.Provider value={context}>
        <RouterProvider router={router} />
      </UNSAFE_FrameworkContext.Provider>,
    );
    await found(() => document.querySelector("[data-home]"));
    await before?.();
    const { idx } = window.history.state as { idx: number };
    const opened = plannerReturnState({ from: HOME, added: false, idx });
    await go(NEW_EVENT, { state: opened });
    await found(EDITOR);
    await device.settle();
    const { drizzle } = device.db;
    const real = drizzle.transaction.bind(drizzle);
    const write = gate();
    vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
      await write.wait();
      return real(run, config);
    });
    await userEvent.fill(await found(TITLE), "Haircut");
    await userEvent.keyboard("{Tab}");
    await write.begun();
    const realGo = window.history.go.bind(window.history);
    const step = gate();
    const popped = vi.spyOn(window.history, "go").mockImplementation((n) => {
      void step.wait().then(() => realGo(n));
    });
    return { device, write, step, popped, screen };
  };
  const arrived = async (device: Device) => {
    await found(() => document.querySelector("[data-home]"));
    await device.settle();
    expect(device.location()).toBe(HOME);
    expect(window.location.pathname).toBe(HOME);
    expect(router?.state).toMatchObject({ location: { pathname: HOME }, navigation: { state: "idle" } });
    expect(await entries(device)).toMatchObject([{ title: "Haircut" }]);
    expect(await device.query("SELECT id FROM note_document")).toHaveLength(1);
  };

  describe.each([
    ["a step back", () => go(-1)],
    ["the page's own Back", async () => userEvent.click(page.getByRole("link", { name: "Planner" }))],
  ])("%s", (_, leave) => {
    test("at once", async () => {
      const { device, write, step, popped } = await held();
      step.open();
      void leave();
      await waitUntil(() => popped.mock.calls.length > 0, "the step back");
      write.open();
      await arrived(device);
    });

    test("the entry's URL loading when it comes", async () => {
      entryLoad = gate();
      const made = await held();
      void leave();
      await made.step.begun();
      await saveEnds(made);
      await entryLoad.begun();
      made.step.open();
      await found(() => document.querySelector("[data-home]"));
      entryLoad.open();
      await arrived(made.device);
    });

    test("the entry's URL already shown when it comes", async () => {
      const made = await held();
      void leave();
      await made.step.begun();
      await saveEnds(made);
      await at(made.device, ON_ENTRY);
      expect(window.location.pathname).toMatch(ON_ENTRY);
      made.step.open();
      await arrived(made.device);
    });
  });

  /** Back over a changed sheet, the entry's URL shown before the step forward again, which is held. */
  const overtaken = async (before?: () => Promise<unknown>) => {
    entryLoad = gate();
    const { device, write, step, popped, screen } = await held(before);
    step.open();
    await userEvent.click(page.getByRole("button", { name: "Open the sheet" }));
    await userEvent.fill(await found(FIELD), "typed");
    await saveEnds({ device, write });
    await entryLoad.begun();
    const { href } = window.location;
    const forward = gate();
    const realGo = popped.getMockImplementation()!;
    popped.mockImplementation((n) => {
      if (n === 1) void forward.wait().then(() => realGo(n));
      else realGo(n);
    });
    void go(-1);
    await waitUntil(ASKED, "the question");
    await forward.begun();
    expect(window.location.href).not.toBe(href);
    entryLoad.open();
    await expect.poll(() => router?.state.location.pathname).toMatch(ON_ENTRY);
    await device.settle();
    return { device, forward, realGo, popped, screen };
  };
  /** The next step through history made by `move`: where it landed, once all who listen for it have run. */
  const lands = async (move: () => void) => {
    const landed = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
    move();
    await landed;
    return { path: window.location.pathname, idx: (window.history.state as { idx?: number } | null)?.idx };
  };

  test("a changed sheet's Back while the entry's URL loads: it ends before the step forward again", async () => {
    const { device, forward } = await overtaken();
    forward.open();
    await expect.poll(() => window.location.pathname).toMatch(ON_ENTRY);
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await arrived(device);
  });

  test("another Back before that step forward: the page it lands on keeps its own entry", async () => {
    const { popped, realGo } = await overtaken(async () => {
      slow.open();
      await go(SLOW);
      await found(() => document.querySelector("[data-slow]"));
      await go(HOME);
      await found(() => document.querySelector("[data-home]"));
    });
    const home = (window.history.state as { idx: number }).idx;
    expect(window.location.pathname).toBe(HOME);
    const landed = await lands(() => window.history.back());
    expect(landed).toEqual({ path: SLOW, idx: home - 1 });
    // On the event's own entry again, whatever the router makes of it: that one is renamed.
    popped.mockImplementation(() => {});
    const own = await lands(() => realGo(2));
    expect(own).toEqual({ path: expect.stringMatching(ON_ENTRY) as string, idx: home + 1 });
  });

  test("the page gone before that step forward: its history entry is left alone", async () => {
    const { popped, realGo, screen } = await overtaken();
    const { idx } = window.history.state as { idx: number };
    popped.mockImplementation(() => {});
    await screen.unmount();
    const landed = await lands(() => realGo(1));
    expect(landed).toEqual({ path: new URL(NEW_EVENT, window.location.origin).pathname, idx: idx + 1 });
  });
});
