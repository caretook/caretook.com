import type { DeviceRoute } from "../../../test/device";
import type { GroupRole } from "../../../test/fixtures";
import type { NavigateFunction } from "react-router";
import type { ComponentProps } from "react";

import { useLayoutEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { draftState, eventDraftFor } from "~/lib/assistant/quickEntryDraft";
import { landingWaits, releaseLanding } from "~/lib/assistant/quickEntryLanding";
import { closeQuickEntry, openQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { clearUndo } from "~/lib/medications/passUndo";
import * as entryRoute from "~/routes/app/groups/entry/route";
import { renderWithDevice } from "../../../test/device";
import { found, waitUntil } from "../../../test/found";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { PROBE } from "../../../test/probe";
import { JOT, READER_REFUSAL } from "./quickEntryCopy";

// Jot opened on a new entry's own page: what it opens is often that same
// URL, with another draft in its history state. The page shows the draft Jot
// made, with focus in its empty field; what was typed first is kept; Back
// goes to the page before.

const ALVAREZ = fx.provider({ name: "Dr. Elena Alvarez" });
const LEE = fx.provider({ name: "Dr. Sandra Lee" });
const HOME = appUrls.timeline(TEST_GROUP.id);
const NEW_EVENT = appUrls.newEntry(TEST_GROUP.id, "event");
const NEW_NOTE = appUrls.newEntry(TEST_GROUP.id, "note");
const ON_ENTRY = /\/entries\/[0-9a-f-]{36}$/;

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
let slow: Promise<void> = Promise.resolve();
const EntryPage = entryRoute.default;
const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/entries/:entryId",
    id: "entry",
    module: {
      ...entryRoute,
      default: (props: ComponentProps<typeof EntryPage>) => (
        <>
          <Nav />
          <EntryPage {...props} />
        </>
      ),
    },
  },
  {
    path: "/app/groups/:groupId/slow",
    id: "slow",
    module: { clientLoader: () => slow.then(() => null), default: () => <p data-slow>Slow</p> },
  },
  PROBE,
];

const HIDDEN = () => document.querySelector("[data-landing-field]");
const TITLE = () => document.querySelector<HTMLInputElement>("main header input");
const EDITOR = () => document.querySelector<HTMLElement>("main .ProseMirror");
const PLACE = () => document.querySelector<HTMLInputElement>('main [data-region="place"] input');
const BOX = () => document.querySelector<HTMLTextAreaElement>("[data-quick-entry] textarea");
const CARD = () => document.querySelector<HTMLElement>("[data-quick-card]");
const SUBMIT = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]");
const EDIT = () => document.querySelector<HTMLButtonElement>('[data-quick-card] button[aria-label^="Edit "]');
const chips = () =>
  [...document.querySelectorAll('main header [data-region="with"] li[data-chip]')].map((li) =>
    li.textContent.trim(),
  );

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

const ME = fx.member({ userId: TEST_USER.id, role: "caretaker" });
const me = (role: GroupRole) => ({ ...ME, row: { ...ME.row, role } });

/** The home page, as `role`. */
const atHome = async (role: GroupRole) => {
  const Home = PROBE.module.default!;
  return renderWithDevice({
    route: ROUTES.map((r) =>
      r === PROBE
        ? {
            ...PROBE,
            module: {
              default: () => (
                <>
                  <Nav />
                  <Home />
                </>
              ),
            },
          }
        : r,
    ),
    url: HOME,
    frame: true,
    // Wide: a phone's entry page has no tab bar, so only the keys open Jot there.
    width: 900,
    role: null,
    fixtures: [me(role), ALVAREZ, LEE],
  });
};

/** The home page, then a new entry's page, as its + opens it. */
const onNew = async (
  url: string,
  { state, role = "caretaker" }: { state?: object; role?: GroupRole } = {},
) => {
  const device = await atHome(role);
  await go(url, { state });
  await found(EDITOR);
  expect(device.location()).toBe(url);
  return device;
};

/** The page's own way to Jot: its button, or the keys (from a field too). */
const openers = {
  button: () => userEvent.click(page.getByRole("button", { name: JOT, exact: true })),
  keys: () => userEvent.keyboard("{Control>}k{/Control}"),
};

/** Jot opened here, with `line` typed and its card showing. */
const jot = async (line: string, kind: string, by: keyof typeof openers = "button") => {
  await openers[by]();
  await userEvent.fill(await found(BOX), line);
  await waitUntil(() => CARD()?.dataset.quickCard === kind, "the card");
};
const save = async () => userEvent.click(await found(SUBMIT));
const titled = (title: string) => expect.poll(() => TITLE()?.value).toBe(title);

/** The page Jot opened is all there: focus in its text, the sheet and the hidden field gone. */
const landed = async (device: Device, field: () => Element | null = EDITOR) => {
  await waitUntil(() => document.activeElement && document.activeElement === field(), "the field's focus");
  expect(HIDDEN()).toBeNull();
  expect(landingWaits()).toBe(false);
  await waitUntil(() => !document.querySelector("[data-sheet=overlay]"), "the sheet to go");
  await device.settle();
  expect(document.activeElement).toBe(field());
};
const back = async (device: Device, url: string | RegExp) => {
  await go(-1);
  await expect
    .poll(() => device.location())
    .toEqual(typeof url === "string" ? url : expect.stringMatching(url));
};
const entries = (device: Device) =>
  device.query<{ id: string; kind: string; title: string | null; place: string | null }>(
    "SELECT id, kind, title, place FROM timeline_entry ORDER BY created_at",
  );

/** The first draft has its own address: text saves as it is typed, a title or place as the field is left. */
const saved = async (device: Device) => {
  await expect.poll(() => device.location()).toMatch(ON_ENTRY);
  await device.settle();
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
  return { write, release: () => release() };
};

afterEach(() => {
  releaseLanding();
  closeQuickEntry();
  clearUndo();
  vi.restoreAllMocks();
});

describe("a provider event, from the new-event page", () => {
  test.each([
    ["Save", save],
    ["Edit", async () => userEvent.click(await found(EDIT))],
  ])(
    "by %s: an untouched draft becomes Jot's, nothing is written, and Back is the page before",
    async (_, tap) => {
      const device = await onNew(NEW_EVENT);
      await jot("saw Dr. Alvarez", "event");
      await tap();
      await titled("Dr. Elena Alvarez");
      await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
      await landed(device);
      expect(device.location()).toBe(NEW_EVENT);
      expect(await entries(device)).toEqual([]);
      await back(device, HOME);
    },
  );

  test("Jot's draft saves once, under its own address, the page and its text staying as they are", async () => {
    const device = await onNew(NEW_EVENT);
    await jot("saw Dr. Alvarez", "event");
    await save();
    await titled("Dr. Elena Alvarez");
    await landed(device);
    const editor = EDITOR();
    await userEvent.keyboard("Ask about the new pills");
    await expect.poll(() => device.location()).toMatch(ON_ENTRY);
    await device.settle();
    expect(EDITOR()).toBe(editor);
    expect(editor?.textContent).toBe("Ask about the new pills");
    const [event, ...more] = await entries(device);
    expect(more).toEqual([]);
    expect(device.location()).toContain(event!.id);
    await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    await back(device, HOME);
  });

  test.each([
    ["title", TITLE, { title: "Haircut" }],
    ["text", EDITOR, { title: "Event" }],
    ["place", PLACE, { place: "Haircut" }],
  ] as const)(
    "typed %s on the first draft is saved as its own event, and Back goes to it",
    async (_, field, row) => {
      const device = await onNew(NEW_EVENT);
      await userEvent.click(await found<HTMLElement>(field));
      await userEvent.keyboard("Haircut");
      // Leaves a title or place, which saves it; the text saved as it was typed.
      if (field !== EDITOR) await userEvent.keyboard("{Tab}");
      await saved(device);
      await jot("saw Dr. Alvarez", "event");
      await save();
      await titled("Dr. Elena Alvarez");
      await landed(device);
      expect(device.location()).toBe(NEW_EVENT);
      expect(await entries(device)).toMatchObject([{ kind: "event", ...row }]);
      const [first] = await entries(device);
      await back(device, appUrls.entry(TEST_GROUP.id, first!.id));
    },
  );

  test("a first draft still being saved is kept, and its save leaves Jot's draft open", async () => {
    const device = await onNew(NEW_EVENT);
    const { write, release } = heldSave(device);
    await userEvent.click(await found(TITLE));
    await userEvent.keyboard("Haircut");
    await jot("saw Dr. Alvarez", "event", "keys");
    await waitUntil(() => write.mock.calls.length === 1, "the first draft's save");
    await save();
    await titled("Dr. Elena Alvarez");
    expect(await entries(device)).toEqual([]);
    release();
    await expect.poll(() => entries(device)).toMatchObject([{ title: "Haircut" }]);
    await device.settle();
    expect(device.location()).toBe(NEW_EVENT);
    expect(TITLE()?.value).toBe("Dr. Elena Alvarez");
    await landed(device);
  });

  test.each([
    ["Back", () => go(-1)],
    ["its link", () => userEvent.click(page.getByRole("main").getByRole("link", { name: "Timeline" }))],
  ])("a draft left by %s while it's being saved is stored, and the page gone to stays", async (_, leave) => {
    const device = await onNew(NEW_EVENT);
    const { write, release } = heldSave(device);
    await userEvent.click(await found(TITLE));
    await userEvent.keyboard("Haircut{Tab}");
    await waitUntil(() => write.mock.calls.length === 1, "the draft's save");
    await leave();
    await waitUntil(() => !TITLE(), "the draft's page to go");
    expect(await entries(device)).toEqual([]);
    release();
    await expect.poll(() => entries(device)).toMatchObject([{ title: "Haircut" }]);
    await device.settle();
    expect(device.location()).toBe(HOME);
  });

  test("a draft saved while the page it's left for still loads: that page opens", async () => {
    const device = await onNew(NEW_EVENT);
    let load = () => {};
    slow = new Promise<void>((resolve) => (load = resolve));
    const { write, release } = heldSave(device);
    await userEvent.click(await found(TITLE));
    await userEvent.keyboard("Haircut{Tab}");
    await waitUntil(() => write.mock.calls.length === 1, "the draft's save");
    const to = `/app/groups/${TEST_GROUP.id}/slow`;
    void go(to);
    release();
    await expect.poll(() => entries(device)).toMatchObject([{ title: "Haircut" }]);
    await device.db.powersync.getAll("SELECT 1");
    await new Promise((resolve) => setTimeout(resolve, 300));
    load();
    await expect.poll(() => device.location()).toBe(to);
  });

  test("a second from Jot's own draft opens too, and Back opens the first as Jot filled it", async () => {
    const device = await onNew(NEW_EVENT);
    await jot("saw Dr. Alvarez", "event");
    await save();
    await titled("Dr. Elena Alvarez");
    await landed(device);
    await jot("saw Dr. Lee", "event");
    await save();
    await titled("Dr. Sandra Lee");
    await expect.poll(chips).toEqual(["Dr. Sandra Lee"]);
    await landed(device);
    await go(-1);
    await titled("Dr. Elena Alvarez");
    await expect.poll(chips).toEqual(["Dr. Elena Alvarez"]);
    expect(await entries(device)).toEqual([]);
    await back(device, HOME);
  });

  test("another person's draft on the page is replaced: Back never reaches it", async () => {
    const theirs = draftState(
      eventDraftFor({
        type: "addEvent",
        title: "Dr. Sandra Lee",
        occurredAt: "2027-06-09T17:00:00.000Z",
        providerIds: [LEE.id],
        timeZone: "America/Los_Angeles",
      }),
    );
    const device = await onNew(NEW_EVENT, { state: { ...theirs, quickEntryDraftOwner: "someone-else" } });
    expect(TITLE()?.value).toBe("");
    await jot("saw Dr. Alvarez", "event");
    await save();
    await titled("Dr. Elena Alvarez");
    expect(JSON.stringify(state)).not.toContain(LEE.id);
    await back(device, HOME);
  });

  test("the page's way back to the Planner stays", async () => {
    const device = await onNew(NEW_EVENT, {
      state: { plannerReturn: { from: HOME, added: true, idx: null } },
    });
    const link = () => document.querySelector("main a[href]")?.textContent;
    const before = link();
    expect(before).toContain("Planner");
    await jot("saw Dr. Alvarez", "event");
    await save();
    await titled("Dr. Elena Alvarez");
    await device.settle();
    expect(link()).toBe(before);
  });

  test("from a new note's page it's a page of its own, and Back is the note's", async () => {
    const device = await onNew(NEW_NOTE);
    await jot("saw Dr. Alvarez", "event");
    await save();
    await titled("Dr. Elena Alvarez");
    await landed(device);
    expect(await entries(device)).toEqual([]);
    await back(device, NEW_NOTE);
  });
});

describe("what Jot writes and opens, from a new entry's page", () => {
  test.each([
    ["a plain event", NEW_EVENT, "e: Haircut", "event"],
    ["a note", NEW_NOTE, "n: Went for a walk", "note"],
  ])("%s opens on its own page, focus in its empty field", async (_, url, line, kind) => {
    const device = await onNew(url);
    await jot(line, kind);
    await save();
    await expect.poll(() => device.location()).toMatch(ON_ENTRY);
    await titled(line.slice(3));
    await landed(device);
    expect(await entries(device)).toMatchObject([{ kind, title: line.slice(3) }]);
  });

  test.each([
    ["a plain event", NEW_EVENT, "e: Haircut", "event"],
    ["a note", NEW_NOTE, "n: Went for a walk", "note"],
  ])("%s after typed text: both are saved, and Back goes to the first", async (_, url, line, kind) => {
    const device = await onNew(url);
    await userEvent.click(await found(TITLE));
    await userEvent.keyboard("Typed first{Tab}");
    await saved(device);
    await jot(line, kind);
    await save();
    await titled(line.slice(3));
    await landed(device);
    const both = await entries(device);
    expect(both.map((e) => e.title).sort()).toEqual([line.slice(3), "Typed first"].sort());
    await back(device, appUrls.entry(TEST_GROUP.id, both.find((e) => e.title === "Typed first")!.id));
  });
});

// Who may add: writers and an Easy helper (`canLog`), but the easy frame has no Jot over a page;
// a viewer and an Easy viewer add nothing, and a new entry's page is closed to them (`loadEntry`).
describe("who gets no new way in", () => {
  const jotButton = () => page.getByRole("button", { name: JOT, exact: true }).query();
  const keysOpenNothing = async (device: Device) => {
    await openers.keys();
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await device.settle();
    expect(BOX()).toBeNull();
  };
  const draft = draftState(
    eventDraftFor({
      type: "addEvent",
      title: "Dr. Elena Alvarez",
      occurredAt: "2027-06-09T17:00:00.000Z",
      providerIds: [ALVAREZ.id],
      timeZone: "America/Los_Angeles",
    }),
  );

  test("an Easy helper's new event is theirs to write, with no Jot over it", async () => {
    const device = await onNew(NEW_EVENT, { role: "easy_helper" });
    expect(TITLE()).not.toBeNull();
    expect(jotButton()).toBeNull();
    await keysOpenNothing(device);
    expect(device.location()).toBe(NEW_EVENT);
    expect(state).toBeNull();
    expect(await entries(device)).toEqual([]);
  });

  test.each(["viewer", "easy_viewer"] as const)(
    "a new event's page is closed to a %s, a draft in its state or not",
    async (role) => {
      for (const kept of [undefined, { ...draft }]) {
        const device = await atHome(role);
        expect(jotButton()).toBeNull();
        await go(NEW_EVENT, { state: kept });
        await waitUntil(() => !document.querySelector("[data-probe-path]"), "the home page to go");
        await device.settle();
        expect([TITLE(), EDITOR(), BOX()]).toEqual([null, null, null]);
        expect(document.body.textContent).not.toContain("Dr. Elena Alvarez");
        expect(await entries(device)).toEqual([]);
        await device.screen.unmount();
      }
    },
  );

  test("made a viewer with Jot's card up: it has no Save, and nothing opens or is written", async () => {
    const device = await onNew(NEW_EVENT);
    await jot("saw Dr. Alvarez", "event");
    await device.sync([me("viewer")]);
    await waitUntil(() => !CARD(), "the card to go");
    openQuickEntry();
    expect(document.querySelector("[role=dialog]")?.textContent).toContain(READER_REFUSAL);
    expect([SUBMIT(), EDIT()]).toEqual([null, null]);
    await userEvent.keyboard("{Enter}");
    await device.settle();
    expect(device.location()).toBe(NEW_EVENT);
    expect(state).toBeNull();
    expect(HIDDEN()).toBeNull();
    expect(await entries(device)).toEqual([]);
  });
});
