import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, Outlet, redirect, RouterContextProvider, useLocation } from "react-router";
import { useLayoutEffect } from "react";
import { forgetSettings, loadSettings } from "~/lib/app-shell/me";
import { sessionContext } from "~/lib/auth/session";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { getByCss } from "../../../../test/locators";
import { termsGate } from "../../app/layout/termsGate";
import * as agree from "./route";

// Caretook's terms on first opening: the /app frame's gate (its real middleware after the session
// check, which a stand-in sets) and the `/agree` page. The screens are stand-ins whose loader asks for
// the settings, as /app's screens do; the server is a stubbed fetch.

const realFetch = window.fetch.bind(window);

afterEach(() => {
  window.fetch = realFetch;
  forgetSettings();
});

const PLANNER = `/app/groups/${TEST_GROUP.id}/planner`;

/** The server: `me.get` says `due` (or is offline with null), and counts every call. */
const serve = (state: { due: boolean | null }) => {
  const calls = { get: 0, accept: [] as unknown[] };
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (pathname === "/rpc/me/get") {
      calls.get++;
      if (state.due === null) throw new TypeError("Failed to fetch");
      return Response.json({ json: { id: TEST_USER.id, preferences: {}, termsDue: state.due }, meta: [] });
    }
    if (pathname === "/rpc/me/acceptTerms") {
      calls.accept.push(((await request.json()) as { json: unknown }).json);
      state.due = false;
      return Response.json({ json: { termsDue: false }, meta: [] });
    }
    return realFetch(request);
  };
  return calls;
};

/** What the test saw: where the router is, which screens rendered, and what /sign-out was sent. */
const seen = { at: "", screens: [] as string[], signOut: null as FormData | null };

function Probe() {
  const { pathname, search } = useLocation();
  useLayoutEffect(() => {
    seen.at = pathname + search;
  }, [pathname, search]);
  return <Outlet />;
}

const screen = (name: string) => ({
  loader: ({ request }: { request: Request }) => loadSettings(request, TEST_USER.id),
  Component: function Screen() {
    seen.screens.push(name);
    return <p data-screen={name}>{name}</p>;
  },
});

const open = async (url: string) => {
  seen.at = "";
  seen.screens = [];
  seen.signOut = null;
  const Stub = createRoutesStub(
    [
      {
        Component: Probe,
        children: [
          {
            path: "/app",
            middleware: [
              ({ context }, next) => (
                context.set(sessionContext, { user: TEST_USER, db: null } as never),
                next()
              ),
              termsGate as never,
            ],
            Component: Outlet,
            children: [
              { index: true, ...screen("home") },
              { path: "groups/:groupId/planner", ...screen("planner") },
            ],
          },
          {
            path: "/agree",
            loader: agree.clientLoader as never,
            action: agree.clientAction as never,
            Component: agree.default as never,
          },
          { path: "/sign-in", Component: () => <p data-screen="sign-in">sign-in</p> },
          {
            path: "/sign-out",
            action: async ({ request }: { request: Request }) => {
              seen.signOut = await request.formData();
              return redirect("/sign-in");
            },
          },
        ],
      },
    ],
    new RouterContextProvider(),
  );
  return render(<Stub initialEntries={[url]} />);
};

const box = () => page.getByRole("checkbox");
const continueButton = () => page.getByRole("button", { name: "Continue" });
const onScreen = (name: string) => expect.element(getByCss(`[data-screen="${name}"]`)).toBeVisible();

/** A settings copy this device already knows, as an earlier answer leaves it. */
const known = (termsDue: boolean) => {
  localStorage.setItem(`caretook:settings:${TEST_USER.id}`, JSON.stringify({ termsDue }));
  localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
};

describe("the /app frame's terms gate", () => {
  test("a new device whose first answer says they're owed asks first, then goes on, and next time asks nothing", async () => {
    const state = { due: true };
    const calls = serve(state);
    const { unmount } = await open(PLANNER);
    await expect.element(continueButton()).toBeVisible();
    expect(seen.at).toBe(`/agree?redirectTo=${encodeURIComponent(PLANNER)}`);
    expect(seen.screens).toEqual([]);

    // Unticked: nothing is sent and the page stays, the box saying it's needed.
    await userEvent.click(continueButton());
    expect(calls.accept).toEqual([]);
    expect(seen.at.startsWith("/agree")).toBe(true);
    expect((box().element() as HTMLInputElement).validity.valueMissing).toBe(true);

    await userEvent.click(box());
    await userEvent.click(continueButton());
    await onScreen("planner");
    expect(calls.accept).toEqual([{ legal: true }]);
    expect(seen.at).toBe(PLANNER);
    await unmount();

    await open("/app");
    await onScreen("home");
    expect(seen.at).toBe("/app");
    expect(calls.accept).toHaveLength(1);
  });

  test("a cached due goes to /agree before any screen loads", async () => {
    known(true);
    const calls = serve({ due: true });
    await open(PLANNER);
    await expect.element(continueButton()).toBeVisible();
    // Only the terms page asked: the screens' loaders never ran.
    expect(calls.get).toBe(1);
    expect(seen.screens).toEqual([]);
  });

  test("someone who owes nothing sees the screen, with the one settings call", async () => {
    const calls = serve({ due: false });
    await open("/app");
    await onScreen("home");
    expect(calls.get).toBe(1);
  });

  test("with no answer from the server, /app opens as it does today", async () => {
    serve({ due: null });
    await open("/app");
    await onScreen("home");
  });
});

describe("the terms page", () => {
  test("someone who owes nothing goes straight on, and a stale cached due is put right", async () => {
    known(true);
    serve({ due: false });
    await open(`/agree?redirectTo=${encodeURIComponent(PLANNER)}`);
    await onScreen("planner");
  });

  test("signed out goes to sign-in and back", async () => {
    window.fetch = async (input, init) =>
      new URL(new Request(input, init).url).pathname === "/rpc/me/get"
        ? Response.json(
            {
              json: { defined: false, code: "UNAUTHORIZED", status: 401, message: "Unauthorized" },
              meta: [],
            },
            { status: 401 },
          )
        : realFetch(input, init);
    await open("/agree");
    await onScreen("sign-in");
    expect(seen.at).toBe(`/sign-in?redirectTo=${encodeURIComponent("/agree")}`);
  });

  test("Sign out signs out the person it was shown to", async () => {
    serve({ due: true });
    await open("/agree");
    await userEvent.click(page.getByRole("button", { name: "Sign out" }));
    await onScreen("sign-in");
    expect(seen.signOut?.get("userId")).toBe(TEST_USER.id);
  });
});
