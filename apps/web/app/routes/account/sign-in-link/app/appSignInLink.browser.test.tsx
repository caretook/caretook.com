import { joining } from "@caretook/data/i18n";
import { afterEach, beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { createRoutesStub, useLocation, useNavigate } from "react-router";
import { authMessages } from "~/lib/auth/authMessages";
import { cacheSessionUser } from "~/lib/auth/session";
import * as signIn from "../../../sign-in";
import { TWO_FACTOR_ASK } from "../../TwoFactorStep";
import * as appSignInLink from "./route";

// The sign-in email's link opened in the app: only a tap uses the one-time
// link, and never while someone is signed in. The server is a stubbed fetch.

const realFetch = window.fetch.bind(window);

const ROBIN = { id: "robin-1", name: "Robin", email: "robin@example.test" };
const SESSION = {
  user: { ...ROBIN, emailVerified: true },
  session: { id: "session-1", userId: ROBIN.id },
};

/** The server: who has a session, what the link's verify answers, and what was asked of it. */
const server = {
  session: () => Response.json(null) as Response | Promise<Response>,
  verify: () => Response.json({ token: "unsigned", user: ROBIN }) as Response | Promise<Response>,
  verified: [] as { query: Record<string, string>; user: string | null }[],
};

const offline = () => Promise.reject(new TypeError("Failed to fetch"));
const tooMany = () => Response.json({ message: "Too many requests." }, { status: 429 });
/** A redirect as fetch gives it when told not to follow it (no constructor makes one). */
const unfollowed = () => Object.defineProperty(Response.error(), "type", { value: "opaqueredirect" });

beforeEach(() => {
  localStorage.clear();
  server.session = () => Response.json(null);
  server.verify = () => Response.json({ token: "unsigned", user: ROBIN });
  server.verified = [];
  window.fetch = (input, init) => {
    const request = new Request(input, init);
    const { pathname, searchParams } = new URL(request.url);
    if (pathname === "/api/auth/get-session") return Promise.resolve(server.session());
    if (pathname !== "/api/auth/magic-link/verify") return realFetch(input, init);
    server.verified.push({
      query: Object.fromEntries(searchParams),
      user: request.headers.get("x-caretook-user"),
    });
    expect(request.redirect).toBe("manual");
    return Promise.resolve(server.verify());
  };
});

afterEach(() => {
  window.fetch = realFetch;
  localStorage.clear();
});

/** Where the page went on to, and a way back. */
function Landed() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="landed">{pathname + search}</p>
      <button onClick={() => void navigate(-1)}>Back</button>
    </>
  );
}

const open = (next = "/app/groups/x", token = "fictional-token") => {
  const Stub = createRoutesStub([
    { path: "/before", Component: () => <p>Before</p> },
    { path: "/app/*", Component: Landed },
    {
      path: "/sign-in",
      loader: signIn.clientLoader as never,
      action: signIn.clientAction as never,
      Component: signIn.default as never,
    },
    {
      path: "/sign-in-link",
      loader: appSignInLink.clientLoader,
      action: appSignInLink.clientAction as never,
      Component: appSignInLink.default as never,
    },
  ]);
  const link = `/sign-in-link?${new URLSearchParams({ token, next }).toString()}`;
  return render(<Stub initialEntries={["/before", link]} initialIndex={1} />);
};

const proceed = () => page.getByRole("button", { name: "Continue" });
const landed = () => page.getByTestId("landed");
const named = () => page.getByText("You're signed in as robin@example.test.");

/** The card for someone signed in: it says so, and its Continue is a way home that uses nothing. */
const expectSignedInCard = async () => {
  await expect.element(named()).toBeVisible();
  await expect.element(page.getByText(joining.text.link.signOutFirst)).toBeVisible();
  await userEvent.click(page.getByRole("link", { name: "Continue" }));
  await expect.poll(() => landed().element().textContent).toBe("/app");
};

test("opening the link uses nothing; a double tap uses it once, and lands where it was headed", async () => {
  await open();
  await expect.element(proceed()).toBeEnabled();
  expect(server.verified).toEqual([]);
  await userEvent.dblClick(proceed());
  await expect.element(landed()).toHaveTextContent("/app/groups/x");
  expect(server.verified).toEqual([{ query: { token: "fictional-token" }, user: "nobody" }]);
  // Back never returns to the used link.
  await userEvent.click(page.getByRole("button", { name: "Back" }));
  await expect.element(page.getByText("Before")).toBeVisible();
});

test("a target off the site lands in /app", async () => {
  await open("//evil.example");
  await userEvent.click(proceed());
  await expect.poll(() => landed().element().textContent).toBe("/app");
});

test("an account with two-factor goes on to the code step, keeping where it was headed", async () => {
  server.verify = () => Response.json({ twoFactorRedirect: true });
  await open();
  await userEvent.click(proceed());
  await expect.element(page.getByText(TWO_FACTOR_ASK)).toBeVisible();
  await expect
    .poll(() => document.querySelector<HTMLInputElement>("input[name=redirectTo]")?.value)
    .toBe("/app/groups/x");
});

test("a used or expired link says so on sign-in; so does one without its token, asking nothing", async () => {
  server.verify = unfollowed;
  const screen = await open();
  await userEvent.click(proceed());
  await expect.element(page.getByText(authMessages.linkExpired)).toBeVisible();
  expect(server.verified).toHaveLength(1);
  await screen.unmount();

  await open("/app", "");
  await userEvent.click(proceed());
  await expect.element(page.getByText(authMessages.linkExpired)).toBeVisible();
  expect(server.verified).toHaveLength(1);
});

test.each([
  ["offline", offline, () => authMessages.offline],
  ["a rate limit", tooMany, () => authMessages.tooManyTries],
  ["a server error", () => new Response(null, { status: 500 }), () => authMessages.failed],
] as const)("%s says so on the card, and a second tap works", async (_name, answer, words) => {
  server.verify = answer;
  await open();
  await userEvent.click(proceed());
  await expect.element(page.getByRole("alert")).toHaveTextContent(words());
  server.verify = () => Response.json({ token: "unsigned", user: ROBIN });
  await userEvent.click(proceed());
  await expect.element(landed()).toHaveTextContent("/app/groups/x");
});

test("a server that finds someone signed in where the app then finds nobody says to try again", async () => {
  server.verify = () => Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
  await open();
  await userEvent.click(proceed());
  await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.failed);
  expect(named().elements()).toHaveLength(0);
});

test("someone signed in is named, and the link stays unused", async () => {
  server.session = () => Response.json(SESSION);
  await open();
  await expectSignedInCard();
  expect(server.verified).toEqual([]);
});

test("offline, the person the app opens as is named for 3 days, and then nobody", async () => {
  server.session = offline;
  cacheSessionUser(ROBIN);
  // The tests' day is 2027-06-09.
  const confirmed = (at: string) =>
    localStorage.setItem(`caretook:session-confirmed:${ROBIN.id}`, String(Date.parse(at)));
  confirmed("2027-06-08T00:00:00Z");
  const screen = await open();
  await expectSignedInCard();
  await screen.unmount();

  confirmed("2027-06-04T00:00:00Z");
  await open();
  await expect.element(proceed()).toBeEnabled();
  expect(named().elements()).toHaveLength(0);
  expect(server.verified).toEqual([]);
});

test("with no answer about who is signed in, the tap says offline and leaves the link unused", async () => {
  server.session = offline;
  await open();
  await userEvent.click(proceed());
  await expect.element(page.getByRole("alert")).toHaveTextContent(authMessages.offline);
  expect(server.verified).toEqual([]);
});

test("someone who signed in before the tap is named, whether we or the server found them", async () => {
  const screen = await open();
  await expect.element(proceed()).toBeEnabled();
  server.session = () => Response.json(SESSION);
  await userEvent.click(proceed());
  await expectSignedInCard();
  expect(server.verified).toEqual([]);
  await screen.unmount();

  server.session = () => Response.json(null);
  server.verify = () => {
    server.session = () => Response.json(SESSION);
    return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
  };
  await open();
  await userEvent.click(proceed());
  await expectSignedInCard();
});
