import type { DeviceRoute } from "../../../test/device";
import type { NavigateFunction } from "react-router";

import { useLayoutEffect } from "react";
import { useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cdp, page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import * as entryRoute from "~/routes/app/groups/entry/route";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { JOT } from "./quickEntryCopy";

// Opening Jot over a new event or note leaves its title or place, which saves
// it: its page gets the entry's own URL, which is no leave, so Jot stays open
// with what is typed in it. Every real navigation still closes it.

const HOME = appUrls.timeline(TEST_GROUP.id);
const NEW_EVENT = appUrls.newEntry(TEST_GROUP.id, "event");
const NEW_NOTE = appUrls.newEntry(TEST_GROUP.id, "note");
const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;
const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });

let go: NavigateFunction;
function Nav() {
  const navigate = useNavigate();
  useLayoutEffect(() => {
    go = navigate;
  }, [navigate]);
  return null;
}
const withNav = (route: DeviceRoute): DeviceRoute => {
  const Screen = route.module.default!;
  return {
    ...route,
    module: {
      ...route.module,
      default: (props: object) => (
        <>
          <Nav />
          <Screen {...props} />
        </>
      ),
    },
  };
};
/** Set by a test to keep a stored entry's load waiting. */
let entryLoad: Promise<void> | null = null;
const ENTRY: DeviceRoute = {
  path: "/app/groups/:groupId/entries/:entryId",
  id: "entry",
  module: {
    ...entryRoute,
    clientLoader: async (args: Parameters<typeof entryRoute.clientLoader>[0]) => {
      if (args.params.entryId !== "new") await entryLoad;
      return entryRoute.clientLoader(args);
    },
  },
};
const ROUTES = [ENTRY, PROBE].map(withNav);

const TITLE = () => document.querySelector<HTMLInputElement>("main header input");
const PLACE = () => document.querySelector<HTMLInputElement>('main [data-region="place"] input');
const EDITOR = () => document.querySelector<HTMLElement>("main .ProseMirror");
const BOX = () => document.querySelector<HTMLTextAreaElement>("[data-quick-entry] textarea");
const OVERLAY = () => document.querySelector("[data-sheet=overlay]");

const devtools = () => cdp() as unknown as { send: (method: string, params: object) => Promise<unknown> };
const motion = (value: string | null) =>
  devtools().send("Emulation.setEmulatedMedia", {
    features: value ? [{ name: "prefers-reduced-motion", value }] : [],
  });

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

const onNew = async (url: string) => {
  const device = await renderWithDevice({
    route: ROUTES,
    url: HOME,
    frame: true,
    width: 900,
    role: null,
    fixtures: [ME],
  });
  await go(url);
  await found(EDITOR);
  return device;
};

/** The next write to the device waits for `release`. */
const heldSave = (device: Device) => {
  const { drizzle } = device.db;
  const real = drizzle.transaction.bind(drizzle);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const write = vi.spyOn(drizzle, "transaction").mockImplementationOnce(async (run, config) => {
    await held;
    return real(run, config);
  });
  return { begun: () => waitUntil(() => write.mock.calls.length === 1, "the save"), release };
};

/** Whether a sheet's exit started or a dialog asked, from now on. */
const watchSheets = () => {
  const seen = { exit: false, asked: false, gone: false };
  const look = () => {
    seen.exit ||= !!document.querySelector("[data-sheet=overlay][data-closing]");
    seen.asked ||= !!document.querySelector("dialog[open]");
    seen.gone ||= !OVERLAY();
  };
  const observer = new MutationObserver(look);
  observer.observe(document.body, { subtree: true, childList: true, attributes: true });
  return () => {
    look();
    observer.disconnect();
    return seen;
  };
};
const UNTOUCHED = { exit: false, asked: false, gone: false };

const openJot = async () => {
  await userEvent.keyboard("{Control>}k{/Control}");
  await waitUntil(() => BOX() && document.activeElement === BOX(), "Jot's focus");
};
const typeIn = async (field: () => HTMLInputElement | null, text: string) => {
  await userEvent.click(await found(field));
  await userEvent.keyboard(text);
};
const onEntry = async (device: Device) => {
  await expect.poll(() => device.location()).toMatch(ON_ENTRY);
  await device.settle();
};
const jotCloses = () => expect.poll(() => BOX()).toBeNull();

/** A new event with a title, saved as Jot opened: its own URL, Jot open. */
const savedUnderJot = async () => {
  const device = await onNew(NEW_EVENT);
  await typeIn(TITLE, "Haircut");
  await openJot();
  await onEntry(device);
  await found(BOX);
  return device;
};

afterEach(async () => {
  closeQuickEntry();
  entryLoad = null;
  vi.restoreAllMocks();
  await motion(null);
});

describe.each(["no-preference", "reduce"])("a draft's first save under Jot (reduced motion: %s)", (pref) => {
  beforeEach(() => motion(pref));

  test.each([
    ["title on a new event", NEW_EVENT, TITLE, { title: "Haircut" }],
    ["place on a new event", NEW_EVENT, PLACE, { place: "Haircut" }],
    ["title on a new note", NEW_NOTE, TITLE, { title: "Haircut" }],
  ] as const)("a typed %s: Jot stays open, its text and focus as they were", async (_, url, field, row) => {
    const device = await onNew(url);
    const { begun, release } = heldSave(device);
    await typeIn(field, "Haircut");
    await openJot();
    await begun();
    await userEvent.keyboard("n: Went for");
    const box = BOX();
    const sheets = watchSheets();
    release();
    await userEvent.keyboard(" a walk");
    await onEntry(device);
    await userEvent.keyboard(" today");
    await device.settle();
    expect(sheets()).toEqual(UNTOUCHED);
    expect(BOX()).toBe(box);
    expect(box?.value).toBe("n: Went for a walk today");
    expect(document.activeElement).toBe(box);
    expect(await device.query("SELECT title, place FROM timeline_entry")).toMatchObject([row]);
  });

  test("a link followed with Jot open closes it", async () => {
    const device = await savedUnderJot();
    void go(HOME);
    await expect.poll(() => device.location()).toBe(HOME);
    await jotCloses();
  });

  test("Back after the replace closes it, and goes to the page before", async () => {
    const device = await savedUnderJot();
    void go(-1);
    await expect.poll(() => device.location()).toBe(HOME);
    await jotCloses();
  });

  test("Forward onto the entry, from a new event's page too, closes it: the mark is spent", async () => {
    const device = await savedUnderJot();
    closeQuickEntry();
    await jotCloses();
    void go(-1);
    await expect.poll(() => device.location()).toBe(HOME);
    // A new event's page right before the entry in history, the path the replace was made on.
    await go(NEW_EVENT, { replace: true });
    await found(EDITOR);
    await openJot();
    void go(1);
    await expect.poll(() => device.location()).toMatch(ON_ENTRY);
    await jotCloses();
  });
});

test.each([
  ["a link", () => go(HOME)],
  ["Back", () => go(-1)],
])("%s with Jot open while the entry's URL loads still goes there", async (_, leave) => {
  let release = () => {};
  entryLoad = new Promise((resolve) => (release = resolve));
  const device = await onNew(NEW_EVENT);
  const { begun, release: save } = heldSave(device);
  await typeIn(TITLE, "Haircut");
  await openJot();
  await begun();
  save();
  await waitUntil(() => document.querySelector('[role="alertdialog"]'), "the saved toast");
  void leave();
  await waitUntil(() => document.querySelector("[data-sheet=overlay][data-closing]"), "Jot's exit");
  release();
  await expect.poll(() => device.location()).toBe(HOME);
  await jotCloses();
  await device.settle();
  expect(device.location()).toBe(HOME);
});

test("Jot's own button opens it again on the entry's page, once it's saved", async () => {
  const device = await savedUnderJot();
  await userEvent.keyboard("{Escape}");
  await jotCloses();
  await waitUntil(() => !OVERLAY(), "the sheet to go");
  await userEvent.click(page.getByRole("button", { name: JOT, exact: true }));
  await found(BOX);
  expect(device.location()).toMatch(ON_ENTRY);
});
