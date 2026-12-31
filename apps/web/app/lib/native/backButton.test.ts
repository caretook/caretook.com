import { expect, it } from "vitest";
import { appUrls } from "../app-shell/appUrls";
import { backStep } from "./backButton";

const GROUP = "0b7e4a52-0000-4000-8000-000000000001";
const TABS = [
  appUrls.timeline(GROUP),
  appUrls.planner(GROUP),
  appUrls.medicationSchedule(GROUP),
  appUrls.providers(GROUP),
];
const CONTACT = `${appUrls.providers(GROUP)}/0b7e4a52-0000-4000-8000-000000000002`;

it("a page its tab opened, or the app started on, leaves the app: tabs are never retraced", () => {
  for (const pathname of TABS) {
    expect(backStep({ pathname, index: 7, first: 1, tab: 7, parent: null })).toBe("background");
    expect(backStep({ pathname, index: 1, first: 1, tab: 0, parent: null })).toBe("background");
  }
});

it("a tab's page a link opened goes back to the page with the link", () => {
  for (const pathname of TABS)
    expect(backStep({ pathname, index: 2, first: 1, tab: 1, parent: null })).toBe("history");
});

it("easy mode's Planner, no tab there, goes to its Back link's page when nothing is behind it", () => {
  const parent = appUrls.timeline(GROUP);
  const planner = { pathname: appUrls.planner(GROUP), first: 1, tab: 0, parent };
  expect(backStep({ ...planner, index: 2 })).toBe("history");
  expect(backStep({ ...planner, index: 1 })).toEqual({ to: parent });
});

it("the groups list and sign-in leave the app, whatever is behind them", () => {
  for (const pathname of ["/app", "/app/", "/sign-in"])
    expect(backStep({ pathname, index: 7, first: 1, tab: 3, parent: null })).toBe("background");
});

it("a page inside a tab goes back to where the person came from", () => {
  const parent = appUrls.providers(GROUP);
  expect(backStep({ pathname: CONTACT, index: 3, first: 1, tab: 2, parent })).toBe("history");
});

it("a page the app started on goes to the page it belongs to, not to the redirect behind it", () => {
  const parent = appUrls.providers(GROUP);
  expect(backStep({ pathname: CONTACT, index: 1, first: 1, tab: 0, parent })).toEqual({ to: parent });
  expect(backStep({ pathname: CONTACT, index: 0, first: 0, tab: 0, parent: null })).toEqual({ to: "/app" });
  expect(backStep({ pathname: "/reset-password", index: 0, first: 0, tab: 0, parent: null })).toBe(
    "background",
  );
});
