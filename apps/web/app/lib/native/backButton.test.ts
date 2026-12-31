import { expect, it } from "vitest";
import { appUrls } from "../app-shell/appUrls";
import { backStep, isTopPage } from "./backButton";

const GROUP = "0b7e4a52-0000-4000-8000-000000000001";

it("each tab's own page, the groups list and sign-in leave the app, however many tabs were visited", () => {
  const tops = [
    appUrls.timeline(GROUP),
    appUrls.planner(GROUP),
    appUrls.medicationSchedule(GROUP),
    appUrls.providers(GROUP),
    "/app",
    "/sign-in",
  ];
  for (const pathname of tops) expect(backStep({ pathname, index: 7, parent: null })).toBe("background");
});

it("a page inside a tab goes back to where the person came from", () => {
  const pathname = `${appUrls.providers(GROUP)}/0b7e4a52-0000-4000-8000-000000000002`;
  expect(isTopPage(pathname)).toBe(false);
  expect(backStep({ pathname, index: 3, parent: appUrls.providers(GROUP) })).toBe("history");
});

it("a page a notification opened goes to the page it belongs to, not out of the app", () => {
  const pathname = `/app/groups/${GROUP}/reminders`;
  const parent = appUrls.timeline(GROUP);
  expect(backStep({ pathname, index: 0, parent })).toEqual({ to: parent });
  expect(backStep({ pathname, index: 0, parent: null })).toEqual({ to: "/app" });
});

it("outside the app's pages, with nothing behind, it leaves", () => {
  expect(backStep({ pathname: "/reset-password", index: 0, parent: null })).toBe("background");
});
