import { GROUP_ROLE_NAMES } from "@caretook/data/permissions";
import { describe, expect, it } from "vitest";
import { timelineWelcome, welcomeRedirect } from "./gettingStarted";
import { SETUP_WINDOW_DAYS } from "./setupWindow";

const text = (role: string) => timelineWelcome({ role, setsUp: false }) ?? "";

describe("timelineWelcome", () => {
  it.each(GROUP_ROLE_NAMES)("has a welcome for %s", (role) => {
    expect(text(role).length).toBeGreaterThan(20);
  });

  it.each(GROUP_ROLE_NAMES)("gives the setter none, as %s", (role) => {
    expect(timelineWelcome({ role, setsUp: true })).toBeNull();
  });

  it("offers each welcome only what the role can do", () => {
    expect(text("easy_helper")).toContain("log");
    expect(text("caretaker")).not.toMatch(/member|settings/i);
    expect(text("viewer")).not.toMatch(/\blog\b|\badd\b/i);
    expect(text("easy_viewer")).not.toMatch(/\blog\b|\badd\b|medication|provider/i);
    for (const role of ["viewer", "easy_helper", "easy_viewer"])
      expect(text(role)).toContain("todos assigned to you");
  });

  it("gives nothing to an unknown role or none", () => {
    expect(timelineWelcome({ role: "someone_new", setsUp: false })).toBeNull();
    expect(timelineWelcome({ role: "constructor", setsUp: false })).toBeNull();
    expect(timelineWelcome({ role: null, setsUp: false })).toBeNull();
  });
});

describe("welcomeRedirect", () => {
  const GROUP = "5d3e2f1a-7b6c-4d8e-9f0a-000000000061";
  const joinedAt = "2027-06-01T12:00:00.000Z";
  const now = Date.parse(joinedAt) + 60_000;
  const due = (over: Partial<Parameters<typeof welcomeRedirect>[0]> = {}) =>
    welcomeRedirect({
      groupId: GROUP,
      role: "caretaker",
      setsUp: false,
      joinedAt,
      now,
      settingsKnown: true,
      settings: { groupSetup: {}, setupDismissed: [] },
      ...over,
    });

  it.each(GROUP_ROLE_NAMES)("is due for %s", (role) => {
    expect(due({ role })).toBe(true);
  });

  it.each([
    ["the setter", { setsUp: true }],
    ["no role", { role: null }],
    ["an unknown role", { role: "someone_new" }],
    ["a member past the window", { now: now + SETUP_WINDOW_DAYS * 24 * 60 * 60 * 1000 }],
    ["a join not on the device", { joinedAt: null }],
    ["unknown settings", { settingsKnown: false }],
    ["one opened", { settings: { groupSetup: { [GROUP]: { opened: true } }, setupDismissed: [] } }],
    ["one dismissed", { settings: { groupSetup: {}, setupDismissed: [GROUP] } }],
  ] satisfies [string, Partial<Parameters<typeof welcomeRedirect>[0]>][])("isn't for %s", (_, over) => {
    expect(due(over)).toBe(false);
  });

  it("is due when only another group was opened and dismissed", () => {
    const other = "5d3e2f1a-7b6c-4d8e-9f0a-000000000062";
    const settings = { groupSetup: { [other]: { opened: true as const } }, setupDismissed: [other] };
    expect(due({ settings })).toBe(true);
  });
});
