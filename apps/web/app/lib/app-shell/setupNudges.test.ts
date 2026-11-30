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

// Fictional ids and times.
const GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b01";
const ME = "2b0c4d6e-1a3f-4c5b-9d7e-000000000001";
const OTHER = "2b0c4d6e-1a3f-4c5b-9d7e-000000000002";
const NOW = Date.UTC(2027, 5, 9, 19, 0);

const facts = (over: Partial<SetupNudgeFacts> = {}): SetupNudgeFacts => ({
  hasProvider: false,
  hasProfileBasics: false,
  hasMedication: false,
  hasCarePeriod: false,
  earliestMemberId: ME,
  hasEntry: false,
  hasOtherMember: false,
  connected: null,
  hasContact: false,
  hasOwnEntry: false,
  ...over,
});
const FLOW_DONE = { hasProvider: true, hasProfileBasics: true, hasMedication: true, hasCarePeriod: true };

/** The creator, settings known, the setup pages opened, a new session. */
const input = (over: Partial<SetupNudgeInput> = {}): SetupNudgeInput => ({
  groupId: GROUP,
  userId: ME,
  role: "owner",
  facts: facts(),
  settingsKnown: true,
  settings: { groupSetup: { [GROUP]: { opened: true } }, setupDismissed: [] },
  onSetupPage: false,
  now: NOW,
  lastShownAt: null,
  shownThisSession: false,
  followUpAt: null,
  ...over,
});
const retiring = (...retired: OfferedNudge[]) => ({
  settings: { groupSetup: { [GROUP]: { opened: true as const, retired } }, setupDismissed: [] },
});

describe("nextSetupNudge", () => {
  it("offers help first, then entry, invite and connect", () => {
    expect(SETUP_NUDGE_ORDER.map((n) => n.id)).toEqual(["help", "entry", "invite", "connect"]);
    expect(nextSetupNudge(input())).toEqual({ nudge: "help" });
    expect(nextSetupNudge(input(retiring("help")))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(input(retiring("help", "entry")))).toEqual({ nudge: "invite" });
    const last = { ...retiring("help", "entry", "invite"), facts: facts({ connected: false }) };
    expect(nextSetupNudge(input(last))).toEqual({ nudge: "connect" });
  });

  it("shows connect only while it's known that no assistant is connected, until Don't ask again", () => {
    const none = { nudge: null, checkAt: null };
    const last = input(retiring("help", "entry", "invite"));
    expect(nextSetupNudge({ ...last, facts: facts({ connected: null }) })).toEqual(none);
    expect(nextSetupNudge({ ...last, facts: facts({ connected: true }) })).toEqual(none);
    const retired = retiring("help", "entry", "invite", "connect");
    expect(nextSetupNudge(input({ ...retired, facts: facts({ connected: false }) }))).toEqual(none);
  });

  it("ends invite once another member is in the group, or with Don't ask again", () => {
    const none = { nudge: null, checkAt: null };
    const alone = input(retiring("help", "entry"));
    expect(nextSetupNudge({ ...alone, facts: facts({ hasOtherMember: true }) })).toEqual(none);
    expect(nextSetupNudge(input(retiring("help", "entry", "invite")))).toEqual(none);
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

  it("skips a nudge whose work is done, by anyone: another member logged an entry", () => {
    expect(nextSetupNudge(input({ facts: facts(FLOW_DONE) }))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(input({ facts: facts({ hasEntry: true }) }))).toEqual({ nudge: "help" });
    expect(nextSetupNudge(input({ facts: facts({ ...FLOW_DONE, hasEntry: true }) }))).toEqual({
      nudge: "invite",
    });
    const all = facts({ ...FLOW_DONE, hasEntry: true, hasOtherMember: true });
    expect(nextSetupNudge(input({ facts: all }))).toEqual({
      nudge: null,
      checkAt: null,
    });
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

describe("an invited member's nudges", () => {
  const NONE = { nudge: null, checkAt: null };
  const DISMISSED = { groupSetup: {}, setupDismissed: [GROUP] };
  const theirs = (over: Partial<SetupNudgeFacts> = {}) => facts({ earliestMemberId: OTHER, ...over });
  /** A caretaker who dismissed the welcome. */
  const member = (over: Partial<SetupNudgeInput> = {}) =>
    input({ role: "caretaker", facts: theirs(), settings: DISMISSED, ...over });
  const retired = (...ids: OfferedNudge[]) => ({
    settings: { groupSetup: { [GROUP]: { retired: ids } }, setupDismissed: [GROUP] },
  });
  const ORDERS = {
    owner: ["contact", "entry"],
    admin: ["contact", "entry"],
    caretaker: ["contact", "entry"],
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
    expect(nextSetupNudge(member({ role, facts: done }))).toEqual(NONE);
  });

  it("none for no role or one this build doesn't know", () => {
    for (const role of [null, undefined, "helper"]) {
      expect(memberNudgeOrder(role)).toEqual([]);
      expect(nextSetupNudge(member({ role }))).toEqual(NONE);
    }
  });

  it("the earliest member, no longer an owner, gets the member's order", () => {
    expect(nextSetupNudge(member({ facts: facts() }))).toEqual({ nudge: "contact" });
  });

  it("none before the welcome is dismissed, for this group, even with setup pages opened", () => {
    const settings: SetupNudgeInput["settings"][] = [
      { groupSetup: {}, setupDismissed: [] },
      { groupSetup: {}, setupDismissed: [OTHER] },
      { groupSetup: { [GROUP]: { opened: true } }, setupDismissed: [] },
    ];
    for (const s of settings) expect(nextSetupNudge(member({ settings: s }))).toEqual(NONE);
  });

  it("someone else's entry doesn't end the member's, their own does", () => {
    const known = { hasContact: true, hasEntry: true };
    expect(nextSetupNudge(member({ facts: theirs(known) }))).toEqual({ nudge: "entry" });
    expect(nextSetupNudge(member({ facts: theirs({ ...known, hasOwnEntry: true }) }))).toEqual(NONE);
  });

  it("known settings, the setup pages, the hourly slot and the follow-up apply as for the setter", () => {
    expect(nextSetupNudge(member({ settingsKnown: false }))).toEqual(NONE);
    expect(nextSetupNudge(member({ onSetupPage: true }))).toEqual(NONE);
    const shown = { shownThisSession: true, lastShownAt: NOW };
    const hour = NOW + SETUP_NUDGE_INTERVAL_MS;
    expect(nextSetupNudge(member(shown))).toEqual({ nudge: null, checkAt: hour });
    expect(nextSetupNudge(member({ ...shown, now: hour }))).toEqual({ nudge: "contact" });
    const followUpAt = NOW + SETUP_NUDGE_FOLLOW_UP_MS;
    const after = { ...shown, ...retired("contact"), followUpAt };
    expect(nextSetupNudge(member(after))).toEqual({ nudge: null, checkAt: followUpAt });
    expect(nextSetupNudge(member({ ...after, now: followUpAt }))).toEqual({ nudge: "entry" });
  });

  it.each(GROUP_ROLE_NAMES)("%s: never asks whether an assistant is connected", (role) => {
    const done = theirs({
      ...FLOW_DONE,
      hasEntry: true,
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
  const all = facts({ ...FLOW_DONE, hasEntry: true, hasOtherMember: true });

  it("reads once every earlier nudge is done or retired", () => {
    expect(wantsConnected(input(last))).toBe(true);
    expect(wantsConnected(input({ facts: all }))).toBe(true);
    expect(
      wantsConnected(input({ ...retiring("invite"), facts: facts({ ...FLOW_DONE, hasEntry: true }) })),
    ).toBe(true);
    for (const waiting of ["help", "entry", "invite"] as const) {
      const others = (["help", "entry", "invite"] as const).filter((n) => n !== waiting);
      expect(wantsConnected(input(retiring(...others)))).toBe(false);
    }
  });

  it("goes on reading whatever the answer, until connect is retired", () => {
    for (const connected of [null, true, false])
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
    ["entry", { hasEntry: true }],
    ["invite", { hasOtherMember: true }],
    ["connect", { connected: true }],
  ])("%s applies until its step is done, whatever comes before it", (nudge, done) => {
    expect(nudgeStillApplies(nudge, input())).toBe(true);
    expect(nudgeStillApplies(nudge, input({ facts: facts(done) }))).toBe(false);
  });

  it("doesn't end while the connection, the facts or the settings are unknown", () => {
    expect(nudgeStillApplies("connect", input({ facts: facts({ connected: null }) }))).toBe(true);
    expect(nudgeStillApplies("help", input({ facts: null }))).toBe(true);
    expect(nudgeStillApplies("help", input({ ...retiring("help"), settingsKnown: false }))).toBe(true);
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
  it("matches the group's setup pages only", () => {
    expect(onSetupPage(`/app/groups/${GROUP}/setup/providers`, GROUP)).toBe(true);
    expect(onSetupPage(`/app/groups/${GROUP}/setup`, GROUP)).toBe(true);
    expect(onSetupPage(`/app/groups/${GROUP}/timeline`, GROUP)).toBe(false);
    expect(onSetupPage(`/app/groups/${GROUP}/setupx`, GROUP)).toBe(false);
    expect(onSetupPage(`/app/groups/${OTHER}/setup/providers`, GROUP)).toBe(false);
  });
});
