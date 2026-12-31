import { createBrowserRouter, Link, Outlet, redirect, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { appUrls } from "../app-shell/appUrls";
import { TAB_TAP } from "../app-shell/groupSections";
import { useBackButton } from "./backButton";

// The rule run in a real router with the app's own redirects: what is behind a page is what they leave there.

const app = vi.hoisted(() => ({ press: () => {}, minimizeApp: vi.fn(() => Promise.resolve()) }));
vi.mock("@capacitor/app", () => ({
  App: {
    addListener: (_: string, fn: () => void) => {
      app.press = fn;
      return Promise.resolve({ remove: () => Promise.resolve() });
    },
    minimizeApp: app.minimizeApp,
  },
}));

const GROUP = "0b7e4a52-0000-4000-8000-000000000001";
const TIMELINE = appUrls.timeline(GROUP);
const PLANNER = appUrls.planner(GROUP);
const MEDICATION = `/app/groups/${GROUP}/medications/0b7e4a52-0000-4000-8000-000000000003`;
const MEDICATIONS = `/app/groups/${GROUP}/medications`;

function Root() {
  useBackButton();
  return <Outlet />;
}
const screen = (name: string, to?: string, state?: unknown) => (
  <>
    <h1>{name}</h1>
    {to && (
      <Link to={to} state={state}>
        Go on
      </Link>
    )}
  </>
);

let router: ReturnType<typeof createBrowserRouter> | undefined;
let signedIn: boolean;
let invited = false;
let deleted = false;
const start = { state: null as unknown, url: "" };
const open = async (url: string) => {
  window.history.replaceState(null, "", url);
  const sendOn = ({ request }: { request: Request }) =>
    signedIn ? redirect(new URL(request.url).search ? "/invite" : "/app") : null;
  router = createBrowserRouter([
    {
      element: <Root />,
      children: [
        { path: "/", loader: () => redirect("/app"), element: null },
        { path: "/sign-in", loader: sendOn, element: screen("Sign in", "/sign-in-done") },
        { path: "/sign-in-done", loader: () => redirect(invited ? "/invite" : "/app"), element: null },
        { path: "/invite", element: screen("Invite", "/sign-in?for=invite") },
        { path: "/app", loader: () => redirect(signedIn ? TIMELINE : "/sign-in"), element: null },
        { path: TIMELINE, element: screen("Timeline", PLANNER) },
        { path: PLANNER, element: screen("Planner", MEDICATION) },
        {
          path: MEDICATION,
          loader: () => (deleted ? redirect(MEDICATIONS) : null),
          element: screen("Medication", MEDICATIONS, TAB_TAP),
        },
        { path: MEDICATIONS, element: screen("Medications") },
      ],
    },
  ]);
  await render(<RouterProvider router={router} />);
};
const shows = (name: string) =>
  expect.element(page.getByRole("heading", { name, exact: true })).toBeVisible();
const goOn = () => userEvent.click(page.getByRole("link", { name: "Go on" }));

beforeEach(() => {
  vi.stubEnv("BUILD_TARGET", "native");
  vi.stubGlobal("Capacitor", { isNativePlatform: () => true, getPlatform: () => "android" });
  start.state = window.history.state as unknown;
  start.url = window.location.href;
  app.minimizeApp.mockClear();
});
afterEach(() => {
  invited = false;
  deleted = false;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  router?.dispose();
  window.history.replaceState(start.state, "", start.url);
});

test("after signing in, Back on the Timeline leaves the app: sign-in behind it would only send the person back", async () => {
  signedIn = false;
  await open("/");
  await shows("Sign in");
  signedIn = true;
  await goOn();
  await shows("Timeline");
  app.press();
  await expect.poll(() => app.minimizeApp.mock.calls.length).toBe(1);
  await shows("Timeline");
});

test("each page a link opened is gone back through, then the app is left", async () => {
  signedIn = true;
  await open("/");
  await shows("Timeline");
  await goOn();
  await shows("Planner");
  await goOn();
  await shows("Medication");
  // By the medication's own way back, to a page that is no tab.
  await goOn();
  await shows("Medications");
  for (const name of ["Medication", "Planner", "Timeline"]) {
    app.press();
    await shows(name);
  }
  expect(app.minimizeApp).not.toHaveBeenCalled();
  app.press();
  await expect.poll(() => app.minimizeApp.mock.calls.length).toBe(1);
});

test("an invite signed in for: sign-in, behind it, sends Back to the invite again, so the app is left", async () => {
  signedIn = false;
  invited = true;
  await open("/invite");
  await shows("Invite");
  await goOn();
  await shows("Sign in");
  signedIn = true;
  await goOn();
  await shows("Invite");
  app.press();
  await expect.poll(() => app.minimizeApp.mock.calls.length).toBe(1);
  await shows("Invite");
});

test("a page since deleted that sends Back on to where it began is passed by: the one behind it shows", async () => {
  signedIn = true;
  await open(PLANNER);
  await shows("Planner");
  await goOn();
  await shows("Medication");
  await goOn();
  await shows("Medications");
  deleted = true;
  app.press();
  await shows("Planner");
  expect(app.minimizeApp).not.toHaveBeenCalled();
});
