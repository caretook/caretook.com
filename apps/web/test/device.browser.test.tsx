import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Form, useActionData, useLoaderData, useLocation } from "react-router";
import { describe, expect, test, vi } from "vitest";
import { cdp, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { checkSessionNow } from "~/lib/auth/session";
import { searchEntryIds, searchIndexStatus } from "~/lib/search/search.sync";
import { syncUserId, watchLiveQuery } from "~/lib/sync";
import { createEntry, removeEntry } from "~/lib/timeline/timeline.sync";
import { resultsHeld } from "./database";
import { closeDevices, openDevice, renderWithDevice } from "./device";
import { found, WAIT_TIMEOUT } from "./found";
import { getByCss } from "./locators";
import { fx, TEST_GROUP, TEST_USER } from "./fixtures";
import { PROBE } from "./probe";
import { parseSearch } from "@caretook/data/domain";
import { LogLevels } from "@powersync/web";

// The test device's own tests: what every component test leans on, on the
// probe route (test/probe.tsx), never a real screen.

const url = `/app/groups/${TEST_GROUP.id}/probe`;
const open = (options: Parameters<typeof renderWithDevice>[0] = {}) =>
  renderWithDevice({ route: PROBE, url, ...options });
const SORE_KNEE = {
  kind: "symptom" as const,
  occurredAt: new Date().toISOString(),
  timeZone: "America/Los_Angeles",
  details: { name: "Sore knee", severity: 2 },
};

/**
 * A screen that's still until Start, then never settles: it changes on every frame, committed in the
 * frame itself (a render left to React's scheduler can miss frames on a slow machine).
 */
function Ticker() {
  const [n, setN] = useState(0);
  const [ticking, setTicking] = useState(false);
  useEffect(() => {
    if (!ticking) return;
    let id = requestAnimationFrame(function tick() {
      flushSync(() => setN((before) => before + 1));
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [ticking]);
  return (
    <>
      <button onClick={() => setTicking(true)}>Start</button>
      <p>Frame {n}</p>
    </>
  );
}

describe("the test device", () => {
  test("fixtures reach a route's live query: a document's text, a symptom, a co-member's entry; a local write updates the screen and queues an upload; rows synced down appear without a reload", async () => {
    const sam = fx.person({ name: "Sam Okafor", role: "caretaker" });
    const note = fx.note({ text: "Walked to the mailbox" });
    const device = await open({
      fixtures: [
        sam,
        fx.note({ text: "Slept through the night", createdBy: sam.id }),
        fx.symptom({ name: "Dizzy when standing", severity: 4 }),
      ],
    });
    const { screen } = device;
    await expect.element(screen.getByText("Dizzy when standing")).toBeVisible();
    // A data- hook through getByCss, retried until it's there.
    await expect
      .element(getByCss('li[data-kind="note"]'))
      .toHaveTextContent("Slept through the night · by Sam Okafor");
    await device.sync(note);
    await expect.element(screen.getByText("Walked to the mailbox")).toBeVisible();
    expect((await createEntry(device.db, TEST_GROUP.id, SORE_KNEE)).ok).toBe(true);
    await expect.element(screen.getByText("Sore knee")).toBeVisible();
    await removeEntry(device.db, note.id);
    await expect.element(screen.getByText("Walked to the mailbox")).not.toBeInTheDocument();
    // A new symptom name joins the group's catalog in the same write.
    expect((await device.queued()).map((w) => [w.op, w.type])).toEqual([
      ["PUT", "symptom_type"],
      ["PUT", "timeline_entry"],
      ["PATCH", "timeline_entry"],
    ]);

    await device.sync(fx.note({ text: "Pharmacy called back" }));
    await expect.element(screen.getByText("Pharmacy called back")).toBeVisible();
  });

  test("the next device's database, opened ahead while this one runs, is a new and empty one", async () => {
    const first = await open({ fixtures: [fx.note({ text: "Walked to the mailbox" })] });
    expect((await createEntry(first.db, TEST_GROUP.id, SORE_KNEE)).ok).toBe(true);
    const entries = "SELECT id FROM timeline_entry";
    expect(await first.query(entries)).toHaveLength(2);
    await cleanup();
    await closeDevices();

    const next = await open();
    expect(next.db.powersync).not.toBe(first.db.powersync);
    expect(next.db.powersync.closed).toBe(false);
    expect(await next.query(entries)).toEqual([]);
    expect(await next.queued()).toEqual([]);
  });

  test.each([
    ["owner", "Grandma June · owner · writer", true],
    ["viewer", "Grandma June · viewer · reader", false],
  ] as const)(
    "as %s: the role reaches useGroup(), and the screen's writer controls follow",
    async (role, line, add) => {
      const { screen } = await open({ role });
      await expect.element(screen.getByText(line)).toBeVisible();
      expect(screen.getByRole("button", { name: "Add" }).query() !== null).toBe(add);
    },
  );

  test("a group the user isn't in is the 404", async () => {
    const { screen } = await open({ role: null });
    await expect.element(screen.getByRole("heading", { name: "Not found" })).toBeVisible();
  });

  test("search: the device's search index is built over the fixtures", async () => {
    const note = fx.note({ text: "Walked to the mailbox" });
    const device = await open({ fixtures: [note, fx.note({ text: "Ate lunch" })], search: true });
    await expect.poll(searchIndexStatus).toBe("ready");
    await expect
      .poll(() => searchEntryIds(device.db, TEST_GROUP.id, parseSearch("mailbox")))
      .toEqual([note.id]);
  });

  test("width and theme apply", async () => {
    const light = await open({ width: 1280, theme: "light" });
    expect(document.documentElement.clientWidth).toBe(1280);
    const lightBg = getComputedStyle(document.body).backgroundColor;
    await light.screen.unmount();
    await open({ width: 420, theme: "dark" });
    expect(document.documentElement.clientWidth).toBe(420);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(getComputedStyle(document.body).backgroundColor).not.toBe(lightBg);
  });

  test("opening a device prints no multiple-tabs notice; PowerSync's other warnings still print", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const { db } = await open();
      expect(warn.mock.calls.flat().join("\n")).not.toMatch(/multiple tab/i);
      db.powersync.logger.log({ level: LogLevels.warn, message: "Sync aborted" });
      expect(warn).toHaveBeenCalledWith("[PowerSync]: Sync aborted");
    } finally {
      warn.mockRestore();
    }
  });
});

/** A web-only route as /admin's are: a server loader and action, which the device never runs. */
const serverRoute = {
  loader: () => {
    throw new Error("the server loader ran");
  },
  action: () => {
    throw new Error("the server action ran");
  },
  default: function Notes() {
    const { notes } = useLoaderData<{ notes: string[] }>();
    const result = useActionData<{ message: string }>();
    return (
      <>
        <p>{useLocation().pathname}</p>
        <ul>
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <Form method="post">
          <input name="note" aria-label="Note" />
          <button type="submit">Add</button>
        </Form>
        {result && <p role="status">{result.message}</p>}
      </>
    );
  },
};

describe("server-loaded routes", () => {
  test("a server loader renders from loaderData, outside /app; an action gets actionResult, then it reloads", async () => {
    const notes = ["Called the pharmacy"];
    const device = await renderWithDevice({
      route: {
        path: "/admin/notes",
        module: serverRoute,
        loaderData: () => ({ notes: [...notes] }),
        actionResult: (form: FormData) => {
          notes.push(form.get("note") as string);
          return { message: `Added ${form.get("note") as string}.` };
        },
      },
      url: "/admin/notes",
    });
    await expect.element(device.screen.getByText("Called the pharmacy")).toBeVisible();
    expect(device.location()).toBe("/admin/notes");
    await userEvent.fill(device.screen.getByRole("textbox", { name: "Note" }), "Booked a ride");
    await userEvent.click(device.screen.getByRole("button", { name: "Add" }));
    await expect.element(device.screen.getByRole("status")).toHaveTextContent("Added Booked a ride.");
    // The action's revalidation asked loaderData again.
    await expect.element(device.screen.getByText("Booked a ride")).toBeVisible();
  });

  test("without loaderData, a server loader is an error naming what to give", async () => {
    const device = await renderWithDevice({
      route: { path: "/admin/notes", module: serverRoute },
      url: "/admin/notes",
      settle: false,
    });
    await expect
      .element(
        device.screen.getByRole("heading", {
          name: /\/admin\/notes has a server loader: give the route loaderData/,
        }),
      )
      .toBeInTheDocument();
  });
});

describe("settle", () => {
  test("a stored write: missing from the screen straight after it, there once settled; after sync() and unsync(): the screen has caught up", async () => {
    const device = await open({ fixtures: [fx.note({ text: "Ate lunch" })] });
    await expect.element(device.screen.getByText("Ate lunch")).toBeVisible();
    await device.settle();
    await createEntry(device.db, TEST_GROUP.id, SORE_KNEE);
    // The race B-131 saw: the live query hasn't rerun yet (it's throttled).
    expect(device.screen.getByText("Sore knee").query()).toBeNull();
    await device.settle();
    expect(device.screen.getByText("Sore knee").query()).not.toBeNull();

    const note = fx.note({ text: "Pharmacy called back" });
    await device.sync(note);
    expect(device.screen.getByText("Pharmacy called back").query()).toBeNull();
    await device.settle();
    expect(device.screen.getByText("Pharmacy called back").query()).not.toBeNull();
    await device.unsync([note]);
    await device.settle();
    expect(device.screen.getByText("Pharmacy called back").query()).toBeNull();
  });

  test("results held for the next flush: settle waits until they reach the screen", async () => {
    const device = await open({ fixtures: [fx.note({ text: "Ate lunch" })] });
    await expect.element(device.screen.getByText("Ate lunch")).toBeVisible();
    // A watch whose first answer never reaches the screen's queue (a slow one, held for good): the
    // results after it wait for it, up to the app's hold, though every query has answered.
    const held = "SELECT count(*) AS n FROM timeline_entry";
    const powersync = device.db.powersync;
    const watchWithCallback = powersync.watchWithCallback.bind(powersync);
    powersync.watchWithCallback = (sql, params, handler, options) =>
      watchWithCallback(sql, params, sql === held ? { onResult: () => undefined } : handler, options);
    const heldKey = JSON.stringify([held, []]);
    const stop = watchLiveQuery(heldKey, () => undefined);
    try {
      await createEntry(device.db, TEST_GROUP.id, SORE_KNEE);
      // The hold took: the write's results wait behind this watch's owed first result. A held watch
      // that answers (PowerSync no longer watching through watchWithCallback) holds nothing to wait
      // out, and another watch still owed its first result isn't this one.
      await expect.poll(() => resultsHeld(heldKey)).toBe(true);
      await device.settle();
      expect(device.screen.getByText("Sore knee").query()).not.toBeNull();
    } finally {
      stop();
    }
  });

  test("a screen that never stops changing: settle times out, saying why", async () => {
    // Settled first, so every live query of the group layout has reported: one still owed a result at
    // the limit (a slow machine) is the reason settle would rightly give instead.
    const device = await renderWithDevice({ element: <Ticker /> });
    await userEvent.click(device.screen.getByRole("button", { name: "Start" }));
    await expect.element(device.screen.getByText(/Frame [1-9]/)).toBeVisible();
    await expect(device.settle({ timeout: 300 })).rejects.toThrow(
      "settle: the screen didn't settle within 300 ms: the screen kept changing (the DOM changed in every frame).",
    );
  });
});

describe("the first settle waits for the route to mount", () => {
  const lateUrl = `/app/groups/${TEST_GROUP.id}/late`;
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  /** A loader still reading long after the database and the DOM have gone quiet. */
  const framesLater = async (frames: number) => {
    for (let i = 0; i < frames; i++) await nextFrame();
    return null;
  };
  const lateRoute = (clientLoader: () => unknown) => ({
    path: "/app/groups/:groupId/late",
    module: { default: () => <p data-late>Mounted</p>, clientLoader },
  });
  const mounted = () => document.querySelector("[data-late]") !== null;

  test("a route whose loader resolves late is mounted when renderWithDevice returns", async () => {
    await renderWithDevice({ route: lateRoute(() => framesLater(30)), url: lateUrl });
    expect(mounted()).toBe(true);
  });

  test("settle: false still returns before a late route has mounted", async () => {
    await renderWithDevice({ route: lateRoute(() => framesLater(30)), url: lateUrl, settle: false });
    expect(mounted()).toBe(false);
    await expect.poll(mounted).toBe(true);
  });

  test("a screen with no main counts as mounted", async () => {
    await renderWithDevice({ route: lateRoute(() => framesLater(5)), url: lateUrl });
    expect(document.querySelector("main")).toBeNull();
    expect(mounted()).toBe(true);
  });

  test("a loader that throws returns with its error showing, without waiting out the limit", async () => {
    const start = performance.now();
    const device = await renderWithDevice({
      route: { path: "/admin/notes", module: serverRoute },
      url: "/admin/notes",
    });
    expect(performance.now() - start).toBeLessThan(WAIT_TIMEOUT);
    await expect
      .element(device.screen.getByRole("heading", { name: /has a server loader/ }))
      .toBeInTheDocument();
  });

  test("a render that never mounts returns at the limit instead of hanging or throwing", async () => {
    await renderWithDevice({
      route: lateRoute(() => new Promise(() => undefined)),
      url: lateUrl,
      settle: { timeout: 300 },
    });
    expect(mounted()).toBe(false);
  });
});

describe("found", () => {
  test("waits for an element that appears late, treating a throwing read as not there yet", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    setTimeout(() => host.append(Object.assign(document.createElement("button"), { id: "late" })), 150);
    const button = await found(() => {
      if (!host.querySelector("#late")) throw new TypeError("not rendered");
      return host.querySelector("#late");
    });
    expect(button.id).toBe("late");
    host.remove();
  });

  test("times out, saying what it waited for", async () => {
    await expect(
      // eslint-disable-next-line caretook/no-call-timeout -- the timeout itself is what's tested
      found(() => document.querySelector("#never"), { timeout: 100, message: "the never button" }),
    ).rejects.toThrow(/found: no element within 100 ms: the never button \(.*#never.*\)\./);
  });
});

describe("a closed device is let go, so a file can open any number of them", () => {
  const collectGarbage = () =>
    (cdp() as unknown as { send: (method: string) => Promise<void> }).send("HeapProfiler.collectGarbage");
  /** The device's database, held only weakly: nothing here keeps it. */
  const openedDatabase = async (options: Parameters<typeof renderWithDevice>[0]) =>
    new WeakRef((await renderWithDevice(options)).db.powersync);
  /** As after each test (test/setup.ts). */
  const close = async () => {
    await cleanup();
    await closeDevices();
  };

  test.each([
    ["a screen in the frame, searchable", { route: PROBE, url, frame: true, search: true }],
    ["a screen that failed", { route: { path: "/admin/notes", module: serverRoute }, url: "/admin/notes" }],
    [
      "a screen still loading",
      {
        route: {
          path: "/app/groups/:groupId/late",
          module: { default: () => null, clientLoader: () => new Promise(() => undefined) },
        },
        url: `/app/groups/${TEST_GROUP.id}/late`,
        settle: false,
      },
    ],
  ])("%s: its database and Wasm memory are freed", async (_, options) => {
    const opened = await openedDatabase(options);
    await close();
    // The app may keep its latest device (the frame does), never an earlier one.
    await openedDatabase(options);
    await close();
    await expect
      .poll(async () => {
        await collectGarbage();
        return opened.deref() === undefined;
      })
      .toBe(true);
  });
});

// Each database starts as a copy of the page's first, taken while that was empty (test/databaseTemplate.ts).
test("a new device's database has the first one's schema and nothing written on another", async () => {
  const schema = (device: Awaited<ReturnType<typeof openDevice>>) =>
    device.query("SELECT type, name, sql FROM sqlite_master ORDER BY type, name");
  const first = await openDevice({ fixtures: [fx.note({ text: "Written on the first" })] });
  await first.db.powersync.execute("UPDATE timeline_entry SET title = 'Changed on the first'");
  expect(await first.queued()).toHaveLength(1);
  const next = await openDevice();
  expect(await schema(next)).toEqual(await schema(first));
  expect(await next.query("SELECT id FROM timeline_entry")).toEqual([]);
  expect(await next.queued()).toEqual([]);
});

// The tables a query reads are remembered by its text (test/database.ts).
test("a query already watched on one device is live on the next, with other parameters too", async () => {
  const goesLive = async (device: Awaited<ReturnType<typeof openDevice>>, kind: string) => {
    const seen: number[] = [];
    const stop = new AbortController();
    device.db.powersync.watchWithCallback(
      "SELECT id FROM timeline_entry WHERE kind = ?",
      [kind],
      { onResult: (result) => void seen.push(result.rows?.length ?? 0) },
      { signal: stop.signal },
    );
    await expect.poll(() => seen).toEqual([0]);
    await device.sync(kind === "note" ? fx.note({ text: "New" }) : fx.symptom({ name: "Sore knee" }));
    await expect.poll(() => seen).toEqual([0, 1]);
    stop.abort();
  };
  await goesLive(await openDevice(), "note");
  await goesLive(await openDevice(), "symptom");
});

describe("a session check a test leaves running", () => {
  // Left running past the reset, it asked again on the next test's answers or none, and a
  // signed-out answer took Vitest's frame to /sign-in (the file hung).
  test("closeDevices waits for it: it ends on the test's own answer, with the device still open", async () => {
    const { id, name, email } = TEST_USER;
    let asked = 0;
    let answer!: (value: unknown) => void;
    await open({
      api: {
        "/api/auth/get-session": () => {
          asked++;
          return new Promise((resolve) => (answer = resolve));
        },
      },
    });
    /** Whose database the device still has when the check ends (null: closed by then). */
    let deviceAtEnd: string | null | undefined;
    void checkSessionNow(id).finally(() => (deviceAtEnd = syncUserId()));
    await expect.poll(() => asked).toBe(1);

    // As after each test (test/setup.ts), with the answer still to come.
    await cleanup();
    const closing = closeDevices();
    // A frame on, closeDevices would long have reset the device had it not waited.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const deviceAtAnswer = syncUserId();
    answer({
      session: { id: "session-fictional", userId: id },
      user: { id, name, email, emailVerified: true },
    });
    await closing;
    expect({ deviceAtAnswer, deviceAtEnd }).toEqual({ deviceAtAnswer: id, deviceAtEnd: id });
  });
});
