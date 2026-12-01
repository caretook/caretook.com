import type { ComponentType } from "react";
import type { SyncDb } from "~/lib/sync";

import {
  createBrowserRouter,
  data,
  Link,
  redirect,
  RouterProvider,
  useFetcher,
  useLoaderData,
} from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { cachedSessionUser, pageLoad, sessionContext } from "~/lib/auth/session";
import { sessionChanged } from "~/lib/auth/sessionEpoch";
import { installTestDatabase } from "~/lib/sync";
import { setTestDatabaseFile } from "~/lib/sync/client";
import { openTestDatabase, syncDown } from "../../../../test/database";
import { fx, flattenFixtures, TEST_USER } from "../../../../test/fixtures";
import * as layout from "./route";

// A save refused because someone else has signed in, on the real /app
// middleware and `requireSession` in a browser router: the refusal shows and
// what was typed stays, though the router runs the middleware again after it.
// The server's answers and the page load are stubbed.

const SECOND = { ...TEST_USER, id: "6a1f0c2e-7b3d-4e5f-8a9b-0c1d2e3f4a5b", name: "Fictional Relative" };
const FORM = "/app/form";
const here = window.location.href;

let server: { id: string; name: string };
/** What ran after the page opened. */
let ran: string[];
/** What the save answers with: 401 is a refusal that loads nothing again. */
let status: number;
/** The save waits for this. */
let held: Promise<unknown>;
let db: SyncDb;
let router: ReturnType<typeof createBrowserRouter>;
const load = vi.fn<(url: string) => void>();
const realReplace = pageLoad.replace;

function FormPage() {
  const fetcher = useFetcher<{ error: string }>();
  return (
    <main>
      <fetcher.Form method="post" action={FORM}>
        <input aria-label="Draft" name="draft" />
        <button>Save</button>
      </fetcher.Form>
      {fetcher.data && <p>{fetcher.data.error}</p>}
      <Link to={FORM}>Same page</Link>
      <Link to="/app/other">Other page</Link>
    </main>
  );
}

// A plain data router passes no props.
function Frame() {
  const Layout = layout.default as ComponentType<{ loaderData: unknown }>;
  return <Layout loaderData={useLoaderData()} />;
}

const open = async () => {
  window.history.replaceState(null, "", FORM);
  router = createBrowserRouter([
    {
      id: "app",
      path: "/app",
      middleware: layout.clientMiddleware as never,
      loader: layout.clientLoader as never,
      Component: Frame,
      HydrateFallback: () => null,
      children: [
        {
          path: "form",
          // Stands in for a group's: sends a page load to sign-in once the settings are someone else's to read.
          middleware: [
            ({ request, context }) => {
              if (request.method !== "GET") return;
              ran.push(
                `middleware:${context.get(sessionContext).user.id === TEST_USER.id ? "first" : "second"}`,
              );
              if (server.id !== TEST_USER.id) throw redirect("/sign-in");
            },
          ],
          loader: () => {
            ran.push("loader");
            return null;
          },
          action: async () => {
            await held;
            if (server.id === TEST_USER.id) return { error: "Saved" };
            // As the API's client does when a call naming its user is refused.
            sessionChanged();
            return data({ error: "Your session ended" }, { status });
          },
          Component: FormPage,
        },
        {
          path: "other",
          loader: () => {
            ran.push("other");
            return null;
          },
          Component: () => <p>The other page</p>,
        },
      ],
    },
    { path: "/sign-in", Component: () => <p>Sign in</p> },
  ]);
  await render(<RouterProvider router={router} />);
};

const draft = () => page.getByLabelText("Draft");
const save = () => userEvent.click(page.getByRole("button", { name: "Save" }));
const go = (name: string) => userEvent.click(page.getByRole("link", { name }));

/** The refusal shows, what was typed is there, nothing was loaded and the page is the first person's. */
const expectKept = async () => {
  await expect.element(page.getByText("Your session ended")).toBeVisible();
  await expect.poll(() => [...router.state.fetchers.values()].every((f) => f.state === "idle")).toBe(true);
  await expect.element(draft()).toHaveValue("Fictional unsaved text");
  expect(router.state.location.pathname).toBe(FORM);
  expect(ran).toEqual([]);
  expect(load).not.toHaveBeenCalled();
  expect(cachedSessionUser()?.id).toBe(TEST_USER.id);
};

beforeEach(async () => {
  server = TEST_USER;
  ran = [];
  status = 401;
  held = Promise.resolve();
  load.mockReset();
  pageLoad.replace = load;
  const realFetch = window.fetch.bind(window);
  vi.spyOn(window, "fetch").mockImplementation(async (input, init) => {
    const { pathname, origin } = new URL(new Request(input, init).url);
    if (pathname === "/api/auth/get-session")
      return Response.json({
        user: { ...server, emailVerified: true },
        session: { id: `session-${server.id}`, userId: server.id },
      });
    if (origin === location.origin && /^\/(rpc|api)\//.test(pathname)) throw new TypeError("Failed to fetch");
    return realFetch(input, init);
  });
  setTestDatabaseFile({
    dbFilename: `test-refused-save-${crypto.randomUUID()}.sqlite`,
    enableMultiTabs: false,
    useWebWorker: false,
  });
  db = await openTestDatabase(TEST_USER.id);
  await syncDown(db, flattenFixtures([fx.user({ id: TEST_USER.id, name: TEST_USER.name })]));
  await installTestDatabase(db);
  // Each test is a page of its own: its first check waits for the server.
  sessionChanged();
  await open();
  await expect.element(draft()).toBeVisible();
  await userEvent.fill(draft(), "Fictional unsaved text");
  ran = [];
});

afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
  router.dispose();
  window.history.replaceState(null, "", here);
  await installTestDatabase(null);
  await db.powersync.close().catch(() => undefined);
  setTestDatabaseFile(null);
  pageLoad.replace = realReplace;
  document.body.hidden = false;
});

test("a refused save shows its refusal and keeps what was typed", async () => {
  server = SECOND;
  await save();
  await expectKept();
});

for (const name of ["Same page", "Other page"])
  test(`after a refused save, a navigation finds the other person and the page goes (${name})`, async () => {
    server = SECOND;
    await save();
    await expectKept();
    await go(name);
    await expect.poll(() => load.mock.calls).toEqual([["/app"]]);
    expect(document.body.hidden).toBe(true);
    expect(ran).toEqual([]);
  });

test("after a refused save, another save's session check finds the other person and the page goes", async () => {
  server = SECOND;
  await save();
  await expectKept();
  await save();
  await expect.poll(() => load.mock.calls).toEqual([["/app"]]);
});

test("a navigation under way when the save is refused is checked, and the page goes", async () => {
  let release = () => undefined as void;
  held = new Promise<void>((resolve) => (release = resolve));
  server = SECOND;
  await save();
  // Its own check is as old as the page's, so it waits for the server too.
  sessionChanged();
  await go("Other page");
  release();
  await expect.poll(() => load.mock.calls[0]).toEqual(["/app"]);
  expect(ran).toEqual([]);
});

test("an answer that isn't a refusal checks the session again, and the page goes", async () => {
  status = 200;
  server = SECOND;
  await save();
  await expect.poll(() => load.mock.calls).toEqual([["/app"]]);
  expect(ran).toEqual([]);
});

test("a save that's taken loads the page again as the first person", async () => {
  await save();
  await expect.element(page.getByText("Saved")).toBeVisible();
  await expect.poll(() => ran).toEqual(["middleware:first", "loader"]);
  expect(load).not.toHaveBeenCalled();
});
