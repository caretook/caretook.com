import type { Shown } from "./backButton";

import { describe, expect, it } from "vitest";
import { appUrls } from "../app-shell/appUrls";
import { backStep, isBounce } from "./backButton";

const GROUP = "0b7e4a52-0000-4000-8000-000000000001";
const TIMELINE = appUrls.timeline(GROUP);
const PLANNER = appUrls.planner(GROUP);
const CONTACTS = appUrls.providers(GROUP);
const CONTACT = `${CONTACTS}/0b7e4a52-0000-4000-8000-000000000002`;

const at = (pathname: string, more: Partial<Shown> = {}): Shown => ({
  pathname,
  search: "",
  byTab: false,
  ...more,
});

describe("Android's Back with nothing open", () => {
  it("leaves the app from a page its tab opened, whatever is behind it", () => {
    for (const tab of [TIMELINE, PLANNER, appUrls.medicationSchedule(GROUP), CONTACTS])
      expect(backStep(at(tab, { byTab: true }), at(CONTACT), null)).toBe("background");
  });

  it("goes back to the page with the link that opened a tab's page", () => {
    expect(backStep(at(PLANNER), at(TIMELINE, { byTab: true }), null)).toBe("history");
  });

  it("leaves the app from the groups list and sign-in", () => {
    for (const door of ["/app", "/app/", "/sign-in"])
      expect(backStep(at(door), at(TIMELINE), null)).toBe("background");
  });

  it("never goes back to a page that would send the person on again", () => {
    for (const behind of [
      "/sign-in",
      "/passkey-offer",
      "/app",
      "/app/groups/new",
      `/app/groups/${GROUP}/setup`,
    ])
      expect(backStep(at(TIMELINE), at(behind), null)).toBe("background");
    expect(backStep(at(CONTACT), at("/app"), CONTACTS)).toEqual({ to: CONTACTS });
  });

  it("goes back through a new group's setup, and to it from a page opened there", () => {
    const step = `/app/groups/${GROUP}/setup/contacts`;
    expect(backStep(at(`/app/groups/${GROUP}/setup/medications`), at(step), null)).toBe("history");
    expect(backStep(at(CONTACT), at(step), CONTACTS)).toBe("history");
  });

  it("goes back to a groups list that was asked for: it stays open", () => {
    expect(backStep(at(TIMELINE), at("/app", { search: "?groups=1" }), null)).toBe("history");
  });

  it("goes to the page a page belongs to when the app started on it", () => {
    expect(backStep(at(CONTACT), undefined, CONTACTS)).toEqual({ to: CONTACTS });
    expect(backStep(at(CONTACT), undefined, null)).toEqual({ to: "/app" });
    // Easy mode's Planner is no tab: it has a way back of its own.
    expect(backStep(at(PLANNER), undefined, TIMELINE)).toEqual({ to: TIMELINE });
  });

  it("goes back among the signed-out pages, and leaves from the first", () => {
    expect(backStep(at("/reset-password"), at("/sign-in"), null)).toBe("history");
    expect(backStep(at("/reset-password"), undefined, null)).toBe("background");
  });

  it("knows a step back that was sent on to where it began from one to the same page before a filter", () => {
    expect(isBounce(at("/agree"), at("/sign-in"), at("/agree"))).toBe(true);
    const filtered = at(TIMELINE, { search: "?kind=note" });
    expect(isBounce(filtered, at(TIMELINE), at(TIMELINE))).toBe(false);
    expect(isBounce(at(PLANNER), at(TIMELINE), at(TIMELINE))).toBe(false);
  });
});
