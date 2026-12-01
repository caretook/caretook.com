import type { DeviceRoute, RouteModule } from "../../../../../test/device";
import type { Fixture } from "../../../../../test/fixtures";
import type { Route } from "./+types/route";
import type { EventDraft } from "~/lib/assistant/quickEntryDraft";

import { StrictMode } from "react";
import { useNavigate } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo, TEST_GROUP } from "../../../../../test/fixtures";
import { draftState } from "~/lib/assistant/quickEntryDraft";
import { beginLanding, landingWaits, releaseLanding } from "~/lib/assistant/quickEntryLanding";
import * as entryRoute from "./route";

// The entry page with a landing begun in the tap that opens it, as quick
// entry's Save does: the empty field takes the keyboard from the hidden
// one, once, for the person who may write in it.

const GROUP = TEST_GROUP.id;
const LAUNCH = `/app/groups/${GROUP}/launch`;
const entryPath = (id: string) => `/app/groups/${GROUP}/entries/${id}`;
const NEW_EVENT = `/app/groups/${GROUP}/entries/new?kind=event`;

const TITLED = fx.note({ title: "Short walk" });
const WRITTEN = fx.note({ title: null, text: "Slept through the afternoon" });
const UNNAMED = fx.event({ title: "Event", text: "Bring the folder", occurredAt: hoursAgo(1) });
const FULL = fx.note({ title: "Lunch", text: "Soup and bread" });
const DRAFT: EventDraft = {
  kind: "event",
  title: "Dr. Elena Alvarez",
  occurredAt: new Date(Date.now() + 86_400_000).toISOString(),
  allDay: false,
  place: null,
  providerIds: [],
  timeZone: "America/Los_Angeles",
};

const TITLE = () => document.querySelector<HTMLInputElement>("main header input");
const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
const HIDDEN = () => document.querySelector<HTMLElement>("[data-landing-field]");
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
const press = async (name: string) => userEvent.click(await found(() => button(name)));
const focused = () => {
  const el = document.activeElement;
  if (el && el === HIDDEN()) return "hidden";
  if (el && el === TITLE()) return "title";
  if (el && el === EDITOR()) return "text";
  return "elsewhere";
};

/** The real entry page, under StrictMode as in development when asked, with a way back. */
const page = (strict: boolean): RouteModule => {
  const Page = entryRoute.default;
  function EntryWithBack(props: Route.ComponentProps) {
    const navigate = useNavigate();
    return (
      <>
        {strict ? (
          <StrictMode>
            <Page {...props} />
          </StrictMode>
        ) : (
          <Page {...props} />
        )}
        <button type="button" onClick={() => void navigate(LAUNCH)}>
          Back to launch
        </button>
      </>
    );
  }
  return { ...entryRoute, default: EntryWithBack } as RouteModule;
};

/** Stands in for quick entry: opens `to` in a tap, with a landing or without. */
const launcher = (to: string, state?: EventDraft) =>
  function Launch() {
    const navigate = useNavigate();
    const go = () => void navigate(to, { state: state && draftState(state) });
    return (
      <>
        <button
          type="button"
          onClick={() => {
            beginLanding();
            go();
          }}
        >
          Save
        </button>
        <button type="button" onClick={go}>
          Open
        </button>
      </>
    );
  };

type Options = { role?: "viewer"; strict?: boolean; state?: EventDraft };
const launch = (to: string, { role, strict = false, state }: Options = {}) => {
  const route: DeviceRoute[] = [
    { path: "/app/groups/:groupId/launch", module: { default: launcher(to, state) } },
    { path: "/app/groups/:groupId/entries/:entryId", module: page(strict) },
  ];
  return renderWithDevice({ route, url: LAUNCH, role, fixtures: [TITLED, WRITTEN, UNNAMED, FULL] });
};
const open = async (entry: Fixture, options?: Options) => {
  const device = await launch(entryPath(entry.id), options);
  await press("Save");
  return device;
};
/** The page has opened, its editor mounted, and everything it does on its own is done. */
const opened = async (device: Awaited<ReturnType<typeof launch>>) => {
  await found(EDITOR);
  await device.settle();
};

/** Focus is in `field`, the hidden field gone, and it stays there. */
const landsIn = async (device: Awaited<ReturnType<typeof launch>>, field: "title" | "text") => {
  await expect.poll(focused).toBe(field);
  await opened(device);
  expect(focused()).toBe(field);
  expect(HIDDEN()).toBeNull();
  expect(landingWaits()).toBe(false);
};
/** The page opened with focus in neither field, and no hidden field. */
const landsNowhere = async (device: Awaited<ReturnType<typeof launch>>) => {
  await opened(device);
  await waitUntil(() => !HIDDEN(), "the hidden field to go");
  expect(focused()).toBe("elsewhere");
  expect(landingWaits()).toBe(false);
};

afterEach(() => releaseLanding());

test("beginning a landing focuses a hidden text field in the same tap, at 16 px; a second replaces it", () => {
  beginLanding();
  expect(focused()).toBe("hidden");
  expect(getComputedStyle(document.activeElement!).fontSize).toBe("16px");
  beginLanding();
  expect(document.querySelectorAll("[data-landing-field]")).toHaveLength(1);
  expect(focused()).toBe("hidden");
});

// Both as it ships and as it mounts in development.
describe.each([{ strict: false }, { strict: true }])("a landing (StrictMode: $strict)", ({ strict }) => {
  test("a title and no text: the editor", async () => {
    await landsIn(await open(TITLED, { strict }), "text");
  });

  test("text and no title: the title", async () => {
    await landsIn(await open(WRITTEN, { strict }), "title");
  });

  test("an unnamed event with text: the title", async () => {
    await landsIn(await open(UNNAMED, { strict }), "title");
  });

  test("a provider draft, its title filled: the editor, where typing saves it", async () => {
    const device = await launch(NEW_EVENT, { strict, state: DRAFT });
    await press("Save");
    await landsIn(device, "text");
    await userEvent.keyboard("Ask about the new pills");
    await expect.poll(() => EDITOR()?.textContent).toBe("Ask about the new pills");
  });

  test("a new event with nothing filled: the title, and the editor's own autofocus gives way", async () => {
    const device = await launch(NEW_EVENT, { strict });
    await press("Save");
    await landsIn(device, "title");
  });

  test("both filled: neither", async () => {
    await landsNowhere(await open(FULL, { strict }));
  });

  test("a second visit to the same entry: nothing", async () => {
    const device = await open(WRITTEN, { strict });
    await landsIn(device, "title");
    await press("Back to launch");
    await press("Open");
    await landsNowhere(device);
  });
});

describe("no landing", () => {
  test("a stored entry: nothing focused", async () => {
    const device = await launch(entryPath(TITLED.id));
    await press("Open");
    await landsNowhere(device);
  });

  test("a new event: the editor, as ever", async () => {
    const device = await launch(NEW_EVENT);
    await press("Open");
    await landsIn(device, "text");
  });
});

describe("someone who can't change it", () => {
  test.each([
    { name: "no text", entry: TITLED },
    { name: "no title", entry: WRITTEN },
  ])("a viewer, $name: nothing", async ({ entry }) => {
    await landsNowhere(await open(entry, { role: "viewer" }));
  });

  test("a rescheduled event's notes are read-only: nothing", async () => {
    const next = fx.event({ title: "Checkup" });
    const moved = fx.event({ title: "Checkup", rescheduledTo: next.id, cancelledAt: hoursAgo(1) });
    const device = await launch(entryPath(moved.id));
    await device.sync([next, moved]);
    await press("Save");
    await landsNowhere(device);
  });
});

test("a landing released before the page opens: nothing", async () => {
  const device = await launch(entryPath(TITLED.id));
  beginLanding();
  releaseLanding();
  expect(HIDDEN()).toBeNull();
  await press("Open");
  await landsNowhere(device);
});

test("a landing no page takes is dropped after 3 seconds", () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  beginLanding();
  vi.advanceTimersByTime(2900);
  expect(focused()).toBe("hidden");
  vi.advanceTimersByTime(200);
  expect(HIDDEN()).toBeNull();
  expect(landingWaits()).toBe(false);
});
