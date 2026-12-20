import type { OfferedNudge, SetupNudgeFacts, SetupNudgeInput } from "./setupNudges";

import { GROUP_ROLE_NAMES } from "@caretook/data/permissions";
import { describe, expect, it } from "vitest";
import {
  memberNudgeOrder,
  nextSetupNudge,
  nudgeStillApplies,
  onSetupPage,
  SETUP_NUDGE_FOLLOW_UP_MS,
  SETUP_NUDGE_INTERVAL_MS,
  SETUP_NUDGE_ORDER,
  wantsConnected,
} from "./setupNudges";
import { SETUP_WINDOW_DAYS } from "./setupWindow";

// Fictional ids and times.
const GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01";
const ME = "2b0c4d6e-1a3f-4c5b-9d7e-000000000001";
const OTHER = "2b0c4d6e-1a3f-4c5b-9d7e-000000000002";
const NOW = Date.UTC(2027, 5, 9, 19, 0);
const DAY = 24 * 60 * 60_000;
const ZONE = "America/Los_Angeles";
const daysAgo = (days: number) => new Date(NOW - days * DAY).toISOString();

const facts = (over: Partial<SetupNudgeFacts> = {}): SetupNudgeFacts => ({
  hasProvider: false,
  hasConditions: false,
  hasMedication: false,
  hasCarePeriod: false,
  earliestMemberId: ME,
  hasOtherMember: false,
  connected: null,
  hasContact: false,
  hasOwnEntry: false,
  ...over,
});
const FLOW_DONE = { hasProvider: true, hasConditions: true, hasMedication: true, hasCarePeriod: true };

/** The creator of a group made yesterday, settings known, the setup pages opened, a new session. */
const input = (over: Partial<SetupNudgeInput> = {}): SetupNudgeInput => ({
  groupId: GROUP,
  userId: ME,
  role: "owner",
  facts: facts(),
  joinedAt: daysAgo(1),
  settingsKnown: true,
  settings: { groupSetup: { [GROUP]: { opened: true } }, setupDismissed: [] },
  lastNudge: null,
  onSetupPage: false,
  leftSetup: false,
  now: NOW,
  timeZone: ZONE,
  lastShownAt: null,
  shownThisSession: false,
  followUpAt: null,
  ...over,
});
const retiring = (...retired: OfferedNudge[]) => ({
  settings: { groupSetup: { [GROUP]: { opened: true as const, retired } }, setupDismissed: [] },
});

describe("nextSetupNudge", () => {
  it("offers help first, then entry, invite, connect and contact", () => {
    expect(SETUP_NUDGE_ORDER.map((n) => n.id)).toEqual(["help", "entry", "invite", "connect", "contact"]);
    expect(nextSetupNudge(input())).toEqual({ nudge: "help" });
    expect(nextSetupNudge(input(retiring("help")))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(input(retiring("help", "entry")))).toEqual({ nudge: "invite" });
    const last = { ...retiring("help", "entry", "invite"), facts: facts({ connected: false }) };
    expect(nextSetupNudge(input(last))).toEqual({ nudge: "connect" });
    expect(nextSetupNudge(input(retiring("help", "entry", "invite", "connect")))).toEqual({
      nudge: "contact",
    });
  });

  it("shows connect only while it's known that no assistant is connected, until Don't ask again", () => {
    const none = { nudge: null, checkAt: null };
    const last = input(retiring("help", "entry", "invite", "contact"));
    expect(nextSetupNudge({ ...last, facts: facts({ connected: null }) })).toEqual(none);
    expect(nextSetupNudge({ ...last, facts: facts({ connected: true }) })).toEqual(none);
    const retired = retiring("help", "entry", "invite", "connect", "contact");
    expect(nextSetupNudge(input({ ...retired, facts: facts({ connected: false }) }))).toEqual(none);
  });

  it("ends invite once another member is in the group, or with Don't ask again", () => {
    const none = { nudge: null, checkAt: null };
    const alone = input(retiring("help", "entry", "contact"));
    expect(nextSetupNudge({ ...alone, facts: facts({ hasOtherMember: true }) })).toEqual(none);
    expect(nextSetupNudge(input(retiring("help", "entry", "invite", "contact")))).toEqual(none);
  });

  it("shows the session's first nudge at once, whenever the device last showed one", () => {
    expect(nextSetupNudge(input({ lastShownAt: NOW - 60_000 }))).toEqual({ nudge: "help" });
  });

  it("after the session's first, one an hour from the last", () => {
    const shown = { shownThisSession: true, lastShownAt: NOW - 10 * 60_000 };
    expect(nextSetupNudge(input(shown))).toEqual({
      nudge: null,
      checkAt: NOW - 10 * 60_000 + SETUP_NUDGE_INTERVAL_MS,
    });
    expect(nextSetupNudge(input({ ...shown, now: shown.lastShownAt + SETUP_NUDGE_INTERVAL_MS }))).toEqual({
      nudge: "help",
    });
    expect(nextSetupNudge(input({ shownThisSession: true, lastShownAt: null }))).toEqual({ nudge: "help" });
  });

  it("after Don't ask again, the next follows 30 s later, ahead of the hourly slot", () => {
    const followUpAt = NOW + SETUP_NUDGE_FOLLOW_UP_MS;
    const after = { ...retiring("help"), shownThisSession: true, lastShownAt: NOW, followUpAt };
    expect(nextSetupNudge(input(after))).toEqual({ nudge: null, checkAt: followUpAt });
    expect(nextSetupNudge(input({ ...after, now: followUpAt }))).toEqual({ nudge: "entry" });
  });

  it("skips a nudge whose work is done", () => {
    expect(nextSetupNudge(input({ facts: facts(FLOW_DONE) }))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(input({ facts: facts({ hasOwnEntry: true }) }))).toEqual({ nudge: "help" });
    expect(nextSetupNudge(input({ facts: facts({ ...FLOW_DONE, hasOwnEntry: true }) }))).toEqual({
      nudge: "invite",
    });
    const all = facts({ ...FLOW_DONE, hasOwnEntry: true, hasOtherMember: true, hasContact: true });
    expect(nextSetupNudge(input({ facts: all }))).toEqual({
      nudge: null,
      checkAt: null,
    });
  });

  it("on leaving the setup pages, help shows whatever the slot; any other nudge waits for its own", () => {
    const left = { leftSetup: true, shownThisSession: true, lastShownAt: NOW };
    const waits = { nudge: null, checkAt: NOW + SETUP_NUDGE_INTERVAL_MS };
    expect(nextSetupNudge(input(left))).toEqual({ nudge: "help" });
    // Whoever's turn it is: after help, entry's.
    expect(nextSetupNudge(input({ ...left, lastNudge: "help" }))).toEqual({ nudge: "help" });
    expect(nextSetupNudge(input({ ...left, onSetupPage: true }))).toEqual({ nudge: null, checkAt: null });
    expect(nextSetupNudge(input({ ...left, leftSetup: false }))).toEqual(waits);
    expect(nextSetupNudge(input({ ...left, ...retiring("help") }))).toEqual(waits);
    expect(nextSetupNudge(input({ ...left, facts: facts(FLOW_DONE) }))).toEqual(waits);
  });

  it("shows nothing before the setup pages were opened, but the old card's dismissal counts", () => {
    const none = { nudge: null, checkAt: null };
    expect(nextSetupNudge(input({ settings: { groupSetup: {}, setupDismissed: [] } }))).toEqual(none);
    expect(
      nextSetupNudge(input({ settings: { groupSetup: { [OTHER]: { opened: true } }, setupDismissed: [] } })),
    ).toEqual(none);
    expect(nextSetupNudge(input({ settings: { groupSetup: {}, setupDismissed: [GROUP] } }))).toEqual({
      nudge: "help",
    });
  });

  it("shows nothing on a setup page, with unknown settings, or before the facts", () => {
    const none = { nudge: null, checkAt: null };
    expect(nextSetupNudge(input({ onSetupPage: true }))).toEqual(none);
    expect(nextSetupNudge(input({ settingsKnown: false }))).toEqual(none);
    expect(nextSetupNudge(input({ facts: null }))).toEqual(none);
  });
});

describe("the rotation", () => {
  const next = (lastNudge: string | null, over: Partial<SetupNudgeInput> = {}) =>
    nextSetupNudge(input({ facts: facts({ connected: false }), lastNudge, ...over }));

  it("shows the next one left after the last shown, wrapping", () => {
    const refused = retiring("help");
    expect(next("entry", refused)).toEqual({ nudge: "invite" });
    expect(next("invite", refused)).toEqual({ nudge: "connect" });
    expect(next("connect", refused)).toEqual({ nudge: "contact" });
    expect(next("contact", refused)).toEqual({ nudge: "entry" });
  });

  it("repeats the only one left", () => {
    const only = retiring("help", "entry", "connect", "contact");
    expect(next("invite", only)).toEqual({ nudge: "invite" });
  });

  it("starts over after one this person isn't offered", () => {
    expect(next("gone", retiring("help"))).toEqual({ nudge: "entry" });
    expect(next(null, retiring("help"))).toEqual({ nudge: "entry" });
  });

  it("goes on from its place once the last shown is done or retired, skipping others that are", () => {
    expect(next("help", retiring("help"))).toEqual({ nudge: "entry" });
    const refused = retiring("help");
    expect(next("invite", { ...refused, facts: facts({ connected: false, hasOtherMember: true }) })).toEqual({
      nudge: "connect",
    });
    expect(next("invite", retiring("help", "invite", "connect"))).toEqual({ nudge: "contact" });
    const two = facts({ connected: false, hasOtherMember: true, hasContact: true });
    expect(next("connect", { ...refused, facts: two })).toEqual({ nudge: "entry" });
  });

  it.each([null, "help", "entry", "invite", "connect", "contact"])(
    "with a setup step left, help and entry take turns, after %s too, the others waiting for help",
    (last) => {
      const nudge = last === "help" ? "entry" : "help";
      expect(next(last)).toEqual({ nudge });
      const { hasCarePeriod: _, ...allButOne } = FLOW_DONE;
      expect(next(last, { facts: facts({ ...allButOne, connected: false }) })).toEqual({ nudge });
      expect(next(last, { joinedAt: daysAgo(SETUP_WINDOW_DAYS) })).toEqual({ nudge });
      // On the day of joining, or with an entry of their own, help alone.
      expect(next(last, { joinedAt: daysAgo(0) })).toEqual({ nudge: "help" });
      expect(next(last, { facts: facts({ connected: false, hasOwnEntry: true }) })).toEqual({
        nudge: "help",
      });
    },
  );

  const OTHERS = ["entry", "invite", "connect", "contact", "entry"];
  it.each<[string, Partial<SetupNudgeInput>, string[]?]>([
    ["every step done", { facts: facts({ ...FLOW_DONE, connected: false }) }],
    ["help retired", retiring("help")],
    ["the setup window over, a step left", { joinedAt: daysAgo(SETUP_WINDOW_DAYS + 1) }],
    ["no known join time, a step left", { joinedAt: null }, ["invite", "connect", "contact", "invite"]],
  ])("%s: help is gone, and the others take turns", (_, over, turns = OTHERS) => {
    const shown = ["help"];
    for (let i = 0; i < turns.length; i++)
      shown.push(
        nextSetupNudge(
          input({ facts: facts({ connected: false }), lastNudge: shown.at(-1) ?? null, ...over }),
        ).nudge ?? "none",
      );
    expect(shown.slice(1)).toEqual(turns);
    expect(nudgeStillApplies("help", input(over))).toBe(false);
  });

  it("holds connect's slot while its answer is read, and passes it on when unknown or connected", () => {
    const after = (connected: SetupNudgeFacts["connected"], over: Partial<SetupNudgeInput> = {}) =>
      next("invite", { ...retiring("help"), facts: facts({ connected }), ...over });
    expect(after("reading")).toEqual({ nudge: null, checkAt: null });
    expect(after(null)).toEqual({ nudge: "contact" });
    expect(after(true)).toEqual({ nudge: "contact" });
    expect(after(false)).toEqual({ nudge: "connect" });
    // Not next: what's being read holds nothing.
    expect(after("reading", { lastNudge: "connect" })).toEqual({ nudge: "contact" });
  });
});

describe("on the demo", () => {
  const CARETAKER = { role: "caretaker", facts: facts({ earliestMemberId: OTHER }) };

  it.each<[string, Partial<SetupNudgeInput>]>([
    ["a visitor", CARETAKER],
    ["the setter, every step left", { facts: facts({ connected: false }) }],
    [
      "the setter, who is never sent to the setup pages",
      { settings: { groupSetup: {}, setupDismissed: [] } },
    ],
    ["an admin", { ...CARETAKER, role: "admin" }],
  ])("%s gets entry as they join, and no other after it", (_, over) => {
    const now = { ...over, demo: true, joinedAt: daysAgo(0) };
    expect(nextSetupNudge(input(now))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(input({ ...now, lastNudge: "entry" }))).toEqual({ nudge: "entry" });
    const logged = input({ ...now, facts: { ...facts(over.facts ?? {}), hasOwnEntry: true } });
    expect(nextSetupNudge(logged)).toEqual({ nudge: null, checkAt: null });
    expect(nextSetupNudge({ ...logged, leftSetup: true })).toEqual({ nudge: null, checkAt: null });
    expect(wantsConnected({ ...logged, lastNudge: "invite" })).toBe(false);
  });

  it("never offers entry to a role that doesn't log", () => {
    const viewer = { ...CARETAKER, role: "viewer", demo: true };
    expect(nextSetupNudge(input(viewer))).toEqual({ nudge: null, checkAt: null });
  });
});

describe("entry, from the day after joining", () => {
  /** The setter with only entry left, and an Easy helper, who gets no other. */
  const SETTER = retiring("help", "invite", "connect", "contact");
  const HELPER = { role: "easy_helper", facts: facts({ earliestMemberId: OTHER }) };

  it.each<[string, Partial<SetupNudgeInput>]>([
    ["the setter", SETTER],
    ["an Easy helper", HELPER],
  ])("%s: not at 23:59 on the day of joining, and at 00:00 the next", (_, who) => {
    const joinedAt = "2027-06-09T16:00:00.000Z"; // 09:00 in the zone
    const midnight = Date.parse("2027-06-10T07:00:00.000Z");
    const at = (now: number) => input({ ...who, joinedAt, now });
    expect(nextSetupNudge(at(midnight - 60_000))).toEqual({ nudge: null, checkAt: midnight });
    expect(nudgeStillApplies("entry", at(midnight - 60_000))).toBe(false);
    expect(nextSetupNudge(at(midnight))).toEqual({ nudge: "entry" });
    // The same instants in a zone already on the next day.
    expect(nextSetupNudge({ ...at(midnight - 60_000), timeZone: "America/New_York" })).toEqual({
      nudge: "entry",
    });
  });

  it("the day after a 25-hour day starts by the calendar", () => {
    // Joined at 00:30 as the clocks go back; 24 hours on it's still that day.
    const day = { ...HELPER, joinedAt: "2027-11-07T07:30:00.000Z" };
    const midnight = Date.parse("2027-11-08T08:00:00.000Z");
    expect(nextSetupNudge(input({ ...day, now: midnight - 30 * 60_000 }))).toEqual({
      nudge: null,
      checkAt: midnight,
    });
  });

  it("with another nudge left on the day of joining, that one shows", () => {
    const today = { joinedAt: daysAgo(0) };
    expect(nextSetupNudge(input({ ...today, ...retiring("help") }))).toEqual({ nudge: "invite" });
    const member = { ...today, facts: HELPER.facts };
    expect(nextSetupNudge(input({ ...member, role: "caretaker" }))).toEqual({ nudge: "contact" });
    expect(nextSetupNudge(input({ ...member, role: "viewer" }))).toEqual({ nudge: "contact" });
  });

  it("waits for no day once it's retired or done, over a setup page, or while the join isn't known", () => {
    const none = { nudge: null, checkAt: null };
    const today = { ...SETTER, joinedAt: daysAgo(0) };
    expect(nextSetupNudge(input({ ...today, facts: facts({ hasOwnEntry: true }) }))).toEqual(none);
    const refused = retiring("help", "entry", "invite", "connect", "contact");
    expect(nextSetupNudge(input({ ...today, ...refused }))).toEqual(none);
    expect(nextSetupNudge(input({ ...today, onSetupPage: true }))).toEqual(none);
    expect(nextSetupNudge(input({ ...SETTER, joinedAt: null }))).toEqual(none);
  });
});

describe("an invited member's nudges", () => {
  const NONE = { nudge: null, checkAt: null };
  const NOTHING = { groupSetup: {}, setupDismissed: [] };
  const theirs = (over: Partial<SetupNudgeFacts> = {}) => facts({ earliestMemberId: OTHER, ...over });
  /** A caretaker who has dismissed nothing. */
  const member = (over: Partial<SetupNudgeInput> = {}) =>
    input({ role: "caretaker", facts: theirs(), settings: NOTHING, ...over });
  const retired = (...ids: OfferedNudge[]) => ({
    settings: { groupSetup: { [GROUP]: { retired: ids } }, setupDismissed: [] },
  });
  const ORDERS = {
    owner: ["entry", "invite", "contact"],
    admin: ["entry", "invite", "contact"],
    caretaker: ["entry", "contact"],
    viewer: ["contact"],
    easy_helper: ["entry"],
    easy_viewer: [],
  } as const satisfies Record<(typeof GROUP_ROLE_NAMES)[number], readonly OfferedNudge[]>;

  it.each(GROUP_ROLE_NAMES)("%s: its own order, each until retired or done", (role) => {
    const order: readonly OfferedNudge[] = ORDERS[role];
    expect(memberNudgeOrder(role).map((n) => n.id)).toEqual(order);
    order.forEach((nudge, i) =>
      expect(nextSetupNudge(member({ role, ...retired(...order.slice(0, i)) }))).toEqual({ nudge }),
    );
    expect(nextSetupNudge(member({ role, ...retired(...order) }))).toEqual(NONE);
    const done = theirs({ hasContact: true, hasOwnEntry: true });
    // Inviting is never done by the group's facts: only retiring ends it.
    expect(nextSetupNudge(member({ role, facts: done }))).toEqual(
      order.includes("invite") ? { nudge: "invite" } : NONE,
    );
  });

  it("none for no role or one this build doesn't know", () => {
    for (const role of [null, undefined, "helper"]) {
      expect(memberNudgeOrder(role)).toEqual([]);
      expect(nextSetupNudge(member({ role }))).toEqual(NONE);
    }
  });

  it("the earliest member, no longer an owner, gets the member's order", () => {
    expect(nextSetupNudge(member({ facts: facts() }))).toEqual({ nudge: "entry" });
  });

  it("whatever was dismissed or opened, while the setter waits for opened", () => {
    const settings: SetupNudgeInput["settings"][] = [
      { groupSetup: {}, setupDismissed: [] },
      { groupSetup: {}, setupDismissed: [OTHER] },
      { groupSetup: { [GROUP]: { opened: true } }, setupDismissed: [] },
    ];
    for (const s of settings) expect(nextSetupNudge(member({ settings: s }))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(input({ settings: NOTHING }))).toEqual(NONE);
  });

  it("rotate, the setup steps holding nothing", () => {
    expect(nextSetupNudge(member({ lastNudge: "entry" }))).toEqual({ nudge: "contact" });
    expect(nextSetupNudge(member({ lastNudge: "contact" }))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(member({ role: "viewer", lastNudge: "contact" }))).toEqual({ nudge: "contact" });
    // The setter's last, from before they handed the group on.
    expect(nextSetupNudge(member({ lastNudge: "invite" }))).toEqual({ nudge: "entry" });
  });

  it("known settings, the setup pages, the hourly slot and the follow-up apply as for the setter", () => {
    expect(nextSetupNudge(member({ settingsKnown: false }))).toEqual(NONE);
    expect(nextSetupNudge(member({ onSetupPage: true }))).toEqual(NONE);
    const shown = { shownThisSession: true, lastShownAt: NOW };
    const hour = NOW + SETUP_NUDGE_INTERVAL_MS;
    expect(nextSetupNudge(member(shown))).toEqual({ nudge: null, checkAt: hour });
    expect(nextSetupNudge(member({ ...shown, now: hour }))).toEqual({ nudge: "entry" });
    const followUpAt = NOW + SETUP_NUDGE_FOLLOW_UP_MS;
    const after = { ...shown, ...retired("entry"), followUpAt };
    expect(nextSetupNudge(member(after))).toEqual({ nudge: null, checkAt: followUpAt });
    expect(nextSetupNudge(member({ ...after, now: followUpAt }))).toEqual({ nudge: "contact" });
  });

  it.each(GROUP_ROLE_NAMES)("%s: never asks whether an assistant is connected", (role) => {
    const done = theirs({
      ...FLOW_DONE,
      hasOtherMember: true,
      hasContact: true,
      hasOwnEntry: true,
    });
    expect(wantsConnected(member({ role, facts: done }))).toBe(false);
    expect(wantsConnected(member({ role, ...retired("help", "entry", "invite", "contact") }))).toBe(false);
  });
});

describe("wantsConnected", () => {
  const last = retiring("help", "entry", "invite");
  const all = facts({ ...FLOW_DONE, hasOwnEntry: true, hasOtherMember: true });

  it("reads once every earlier nudge is done or retired", () => {
    expect(wantsConnected(input(last))).toBe(true);
    expect(wantsConnected(input({ facts: all }))).toBe(true);
    expect(
      wantsConnected(input({ ...retiring("invite"), facts: facts({ ...FLOW_DONE, hasOwnEntry: true }) })),
    ).toBe(true);
    for (const waiting of ["help", "entry", "invite"] as const) {
      const others = (["help", "entry", "invite"] as const).filter((n) => n !== waiting);
      expect(wantsConnected(input(retiring(...others)))).toBe(false);
    }
  });

  it("reads only while connect would be next in the rotation", () => {
    const left = retiring("help");
    expect(wantsConnected(input({ ...left, lastNudge: "invite" }))).toBe(true);
    for (const lastNudge of [null, "entry", "connect", "contact"])
      expect(wantsConnected(input({ ...left, lastNudge }))).toBe(false);
    const two = retiring("help", "entry", "invite");
    expect(wantsConnected(input({ ...two, lastNudge: "contact" }))).toBe(true);
    expect(wantsConnected(input({ ...two, lastNudge: "connect" }))).toBe(false);
    const one = retiring("help", "entry", "invite", "contact");
    expect(wantsConnected(input({ ...one, lastNudge: "connect" }))).toBe(true);
  });

  it("goes on reading whatever the answer, until connect is retired", () => {
    for (const connected of [null, "reading", true, false] as const)
      expect(wantsConnected(input({ ...last, facts: facts({ connected }) }))).toBe(true);
    expect(wantsConnected(input(retiring("help", "entry", "invite", "connect")))).toBe(false);
  });

  it("reads only for the setter, with known settings, once opened or dismissed, with the facts", () => {
    expect(wantsConnected(input({ ...last, role: "admin" }))).toBe(false);
    expect(wantsConnected(input({ ...last, facts: facts({ earliestMemberId: OTHER }) }))).toBe(false);
    expect(wantsConnected(input({ ...last, settingsKnown: false }))).toBe(false);
    expect(wantsConnected(input({ ...last, facts: null }))).toBe(false);
    const unopened = { groupSetup: {}, setupDismissed: [] };
    expect(wantsConnected(input({ facts: all, settings: unopened }))).toBe(false);
    expect(wantsConnected(input({ facts: all, settings: { ...unopened, setupDismissed: [GROUP] } }))).toBe(
      true,
    );
  });
});

describe("nudgeStillApplies", () => {
  it.each<[OfferedNudge, Partial<SetupNudgeFacts>]>([
    ["help", FLOW_DONE],
    ["entry", { hasOwnEntry: true }],
    ["invite", { hasOtherMember: true }],
    ["connect", { connected: true }],
    ["contact", { hasContact: true }],
  ])("%s applies until its step is done, whatever comes before it", (nudge, done) => {
    // Most of the others wait while help is offered: here it's refused.
    const now = nudge === "help" ? {} : retiring("help");
    expect(nudgeStillApplies(nudge, input(now))).toBe(true);
    expect(nudgeStillApplies(nudge, input({ ...now, facts: facts(done) }))).toBe(false);
  });

  it("doesn't end while the connection, the facts or the settings are unknown", () => {
    for (const connected of [null, "reading"] as const)
      expect(nudgeStillApplies("connect", input({ ...retiring("help"), facts: facts({ connected }) }))).toBe(
        true,
      );
    expect(nudgeStillApplies("help", input({ facts: null }))).toBe(true);
    expect(nudgeStillApplies("help", input({ ...retiring("help"), settingsKnown: false }))).toBe(true);
  });

  it("contact ends once the settings say you have contact details, for a member too; unknown ends nothing", () => {
    const { settings } = input(retiring("help"));
    const member = { role: "viewer", facts: facts({ earliestMemberId: OTHER }) };
    for (const who of [{}, member])
      for (const has of [true, false, undefined]) {
        const now = input({ ...who, settings: { ...settings, hasContactDetails: has } });
        expect(nudgeStillApplies("contact", now)).toBe(!has);
      }
  });

  it("ends once retired, or when the role no longer gets it", () => {
    expect(nudgeStillApplies("help", input(retiring("help")))).toBe(false);
    const member = {
      facts: facts({ earliestMemberId: OTHER }),
      settings: { groupSetup: {}, setupDismissed: [GROUP] },
    };
    expect(nudgeStillApplies("entry", input({ ...member, role: "caretaker" }))).toBe(true);
    expect(nudgeStillApplies("entry", input({ ...member, role: "viewer" }))).toBe(false);
  });
});

describe("onSetupPage", () => {
  it("matches the group's setup and welcome pages only", () => {
    expect(onSetupPage(`/app/groups/${GROUP}/setup/providers`, GROUP)).toBe(true);
    expect(onSetupPage(`/app/groups/${GROUP}/setup`, GROUP)).toBe(true);
    expect(onSetupPage(`/app/groups/${GROUP}/welcome`, GROUP)).toBe(true);
    expect(onSetupPage(`/app/groups/${GROUP}/welcome/jot`, GROUP)).toBe(true);
    expect(onSetupPage(`/app/groups/${GROUP}/welcomes`, GROUP)).toBe(false);
    expect(onSetupPage(`/app/groups/${OTHER}/welcome`, GROUP)).toBe(false);
    expect(onSetupPage(`/app/groups/${GROUP}/timeline`, GROUP)).toBe(false);
    expect(onSetupPage(`/app/groups/${GROUP}/setupx`, GROUP)).toBe(false);
    expect(onSetupPage(`/app/groups/${OTHER}/setup/providers`, GROUP)).toBe(false);
  });
});
