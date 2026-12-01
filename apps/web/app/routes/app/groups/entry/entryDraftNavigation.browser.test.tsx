import type { DeviceRoute } from "../../../../../test/device";
import type { NavigateFunction } from "react-router";
import type { Route } from "./+types/route";

import { useLayoutEffect, useState } from "react";
import { redirect, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { Sheet } from "~/components/ui";
import { appUrls } from "~/lib/app-shell/appUrls";
import { draftState, eventDraftFor } from "~/lib/assistant/quickEntryDraft";
import { plannerReturnState } from "~/lib/appointments/plannerReturn";
import { renderWithDevice } from "../../../../../test/device";
import { found, waitUntil } from "../../../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { PROBE } from "../../../../../test/probe";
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
function Nav() {
  const navigate = useNavigate();
  const location = useLocation();
  useLayoutEffect(() => {
    go = navigate;
    state = location.state;
  }, [navigate, location]);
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
const chips = () =>
  [...document.querySelectorAll('main header [data-region="with"] li[data-chip]')].map((li) =>
    li.textContent.trim(),
  );

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

/** What the page is opened with: a draft is made for the person whose copy is open, so after the device. */
type Opened = (() => object) | null;
/** A new event's page opened from home, its title typed, the next write held. */
const typed = async (opened: Opened = null, title = "Haircut") => {
  const device = await renderWithDevice({ route: ROUTES, url: HOME, role: null, fixtures: [ME, ALVAREZ] });
  await go(NEW_EVENT, { state: opened?.() });
  await found(EDITOR);
  await device.settle();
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
