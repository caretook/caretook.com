import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../test/fixtures";
import type { GroupRole } from "../../../../../test/fixtures";
import { describe, expect, test, afterEach, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "./layout/route";
import * as members from "./members/route";
import { apiCalls, refusal } from "../../../../../test/api";
import * as details from "./details/route";
import * as groupData from "./data/route";
import * as sharing from "./sharing/route";
import { found } from "../../../../../test/found";
import { forgetCalendarSettings } from "~/lib/calendars/calendarSettings";
import * as calendar from "./calendar/route";
import { DEFAULT_INVITE_OPTIONS, LINK_NOT_LOADED } from "./members/linkRules";
import { common, frame, groupSettings } from "@caretook/data/i18n";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { ERRORS } from "@caretook/data/errors";
import * as newGroup from "../new/route";
import { getByCss } from "../../../../../test/locators";

describe("easy mode members", () => {
  // The easy roles replaced the managers' Easy mode and Locked switches:
  // Members has no switches for anyone, and a
  // member's easy view is their role, chosen in the same menu as any other
  // (the picker's groups and descriptions are groupSettings.browser.test.tsx's).

  const BASE = "/app/groups/:groupId/settings";
  const ROUTES: DeviceRoute[] = [
    { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
  ];
  const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;

  const SAM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a02";
  const SAM = fx.person({ id: SAM_ID, name: "Sam Okafor", role: "caretaker" });
  const ROSA = fx.person({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a04",
    name: "Rosa Lind",
    role: "easy_helper",
  });
  const OLGA = fx.person({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a03", name: "Olga Moreno", role: "owner" });

  const ONLINE = {
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
    "invite.listForGroup": () => [],
    "invite.listLinks": () => [],
    "joinRequest.list": () => [],
    "me.contactNotices": () => [],
  };

  const open = (role: GroupRole, api: Record<string, (input: unknown) => unknown> = {}) =>
    renderWithDevice({
      route: ROUTES,
      url: MEMBERS,
      role,
      fixtures: [SAM, ROSA, OLGA],
      api: { ...ONLINE, ...api },
    });

  const ready = () => expect.poll(() => document.querySelectorAll("main li[data-member]").length).toBe(4);
  const toggles = () => document.querySelectorAll("main li[data-member] input[type=checkbox]");

  describe("Members without easy-mode switches", () => {
    test("an admin sees no Easy mode or Locked switch on any row", async () => {
      await open("admin");
      await ready();
      expect(toggles()).toHaveLength(0);
      expect(document.querySelector("[data-member-switches], [data-easy-mode-badge]")).toBeNull();
    });

    test("an owner sees no Easy mode or Locked switch on any row, and puts a caretaker in the easy view by choosing Easy helper as their role", async () => {
      const calls = apiCalls();
      await open(
        "owner",
        calls.record({ "careGroup.changeRole": () => ({ userId: SAM_ID, role: "easy_helper" }) }),
      );
      await ready();
      expect(toggles()).toHaveLength(0);
      expect(document.querySelector("[data-member-switches], [data-easy-mode-badge]")).toBeNull();
      await userEvent.selectOptions(
        page.getByRole("combobox", { name: "Role for Sam Okafor" }),
        "easy_helper",
      );
      await expect
        .poll(() => calls.of("careGroup.changeRole"))
        .toEqual([{ groupId: TEST_GROUP.id, userId: SAM_ID, role: "easy_helper" }]);
    });

    test("a caretaker sees no Easy mode or Locked switch on any row, and an Easy helper's row reads as their role, with no badge beside it", async () => {
      await open("caretaker");
      await ready();
      expect(toggles()).toHaveLength(0);
      expect(document.querySelector("[data-member-switches], [data-easy-mode-badge]")).toBeNull();
      const rosa = page.getByRole("listitem").filter({ hasText: "Rosa Lind" });
      await expect.element(rosa.getByText("Easy helper", { exact: true })).toBeVisible();
    });
  });
});

describe("easy tiles", () => {
  // Group settings Details' "Easy mode tiles" card:
  // owners and admins choose, online, how easy mode picks its four tiles
  // (learned from use, a fixed set, or four picked), through careGroup.update;
  // everyone else, and anyone offline, reads the choice. The tiles themselves
  // are timeline/timelineEasyTiles.browser.test.tsx's.

  const BASE = "/app/groups/:groupId/settings";
  const ROUTES: DeviceRoute[] = [
    { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/details`, module: details }] },
  ];
  const DETAILS = `/app/groups/${TEST_GROUP.id}/settings/details`;

  const ONLINE = {
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  };

  const open = ({
    role = "owner",
    api,
    easyTiles = null,
  }: {
    role?: GroupRole;
    api?: Record<string, (input: unknown) => unknown>;
    easyTiles?: object | null;
  } = {}) =>
    renderWithDevice({
      route: ROUTES,
      url: DETAILS,
      role,
      fixtures: [
        fx.group({ easyTiles: easyTiles ? JSON.stringify(easyTiles) : null }),
        fx.recipient({ pronouns: "she/her" }),
      ],
      api: api && { ...ONLINE, ...api },
    });

  const card = () => page.getByRole("region", { name: "Easy mode tiles" });
  const tile = (n: number) => card().getByRole("combobox", { name: `Tile ${n}` });
  /** The read-only card's details, as "label: value" lines. */
  const shown = () =>
    [...(card().element().querySelectorAll("dl > div") ?? [])].map(
      (d) => `${d.querySelector("dt")?.textContent}: ${d.querySelector("dd")?.textContent}`,
    );
  const save = () => card().getByRole("button", { name: "Save" });

  describe("the Easy mode tiles card", () => {
    test("an owner, online: learned to start with; picking four sends them, labelled about the recipient", async () => {
      const calls = apiCalls();
      await open({ api: calls.record({ "careGroup.update": () => null }) });
      await expect.element(card().getByRole("radio", { name: "Learned from use" })).toBeChecked();
      expect(card().getByRole("combobox").elements()).toHaveLength(0);

      await userEvent.click(card().getByRole("radio", { name: "Pick four" }));
      // The fixed set to start from, in plain words.
      await expect.element(tile(1)).toHaveValue("symptom");
      await expect.element(tile(1).getByRole("option", { name: "How she feels" })).toBeInTheDocument();
      await userEvent.selectOptions(tile(1), "Blood sugar");
      await userEvent.click(save());
      await expect
        .poll(() => calls.of("careGroup.update"))
        .toEqual([
          {
            groupId: TEST_GROUP.id,
            easyTiles: {
              mode: "custom",
              tiles: [
                { kind: "vital", vitalType: "bloodGlucose" },
                { kind: "vital", vitalType: "bloodPressure" },
                { kind: "dose" },
                { kind: "note" },
              ],
            },
          },
        ]);
      await expect.element(card().getByRole("status")).toBeVisible();
    });

    test("the fixed set is sent as itself; the same tile twice is refused before sending", async () => {
      const calls = apiCalls();
      await open({ role: "admin", api: calls.record({ "careGroup.update": () => null }) });
      await userEvent.click(card().getByRole("radio", { name: "Pick four" }));
      await userEvent.selectOptions(tile(2), "How she feels");
      await userEvent.click(save());
      await expect.element(card().getByRole("alert")).toBeVisible();
      expect(calls.of("careGroup.update")).toEqual([]);

      await userEvent.click(card().getByRole("radio", { name: "A fixed set" }));
      await expect
        .element(card().getByText(/How she feels, Blood pressure, Her medicines, A note about her day/))
        .toBeVisible();
      await userEvent.click(save());
      await expect
        .poll(() => calls.of("careGroup.update"))
        .toEqual([{ groupId: TEST_GROUP.id, easyTiles: { mode: "fixed" } }]);
    });

    test("a caretaker reads the choice, and follows another device's change, and sees no Who sees new files card", async () => {
      const device = await open({ role: "caretaker", api: {} });
      await expect.poll(shown).toEqual(["Tiles: Learned from use"]);
      expect(card().getByRole("radio").elements()).toHaveLength(0);
      expect(page.getByRole("region", { name: "Who sees new files" }).elements()).toHaveLength(0);
      await device.sync(
        fx.group({
          easyTiles: JSON.stringify({
            mode: "custom",
            tiles: [
              { kind: "note" },
              { kind: "dose" },
              { kind: "symptom" },
              { kind: "vital", vitalType: "weight" },
            ],
          }),
        }),
      );
      await expect
        .poll(shown)
        .toEqual(["Tiles: Pick four", "Picked: A note about her day, Her medicines, How she feels, Weight"]);
    });

    test("offline, an owner reads it too", async () => {
      await open({ easyTiles: { mode: "fixed" } });
      await expect
        .poll(shown)
        .toEqual([
          "Tiles: A fixed set",
          "Shown: How she feels, Blood pressure, Her medicines, A note about her day",
        ]);
      expect(card().getByRole("button", { name: "Save" }).elements()).toHaveLength(0);
    });
  });
});

describe("demo locks", () => {
  // The demo build's server refuses invites, invite links, the calendar feed,
  // Google Calendar and connectors, so its group settings offer none of them:
  // no invite controls on Members, no feed or Google card on Calendar, and no
  // AI assistants page in the list. Every other build keeps them all.

  const BASE = "/app/groups/:groupId/settings";
  const ROUTES: DeviceRoute[] = [
    {
      path: BASE,
      module: settingsLayout,
      children: [
        { path: `${BASE}/members`, module: members },
        { path: `${BASE}/calendar`, module: calendar },
      ],
    },
  ];
  const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;

  const API: Record<string, (input: unknown) => unknown> = {
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
    "invite.listForGroup": () => [],
    "invite.listLinks": () => [],
    "invite.options": () => DEFAULT_INVITE_OPTIONS,
    "joinRequest.list": () => [],
    "joinRequest.mine": () => [],
    "me.contactNotices": () => [],
    "calendars.settings.get": () => ({
      groupId: TEST_GROUP.id,
      role: "owner",
      remindersOn: false,
      reminderLeads: ["eveningBefore", 60],
      doseDueOn: false,
      doseUnmarkedOn: false,
      detailsConsent: false,
      detailsConsentAt: null,
      detailsConsentVersion: null,
      detailsConsentStale: false,
      groupAllowsDetails: true,
      shareLevel: "generic",
      feed: { active: false, rotatedAt: null },
    }),
    "calendars.google.status": () => ({ connected: false, configured: true }),
  };

  const open = (page: "members" | "calendar") =>
    renderWithDevice({ route: ROUTES, url: `${SETTINGS}/${page}`, role: "owner", width: 1280, api: API });

  const has = (selector: string) => document.querySelector(`main ${selector}`) !== null;
  const listed = () =>
    [...document.querySelectorAll<HTMLElement>("nav[data-settings-nav] [data-settings-item]")].map(
      (a) => a.dataset.settingsItem,
    );

  afterEach(() => {
    vi.unstubAllEnvs();
    forgetCalendarSettings();
  });

  describe.each([
    { build: "the demo", appEnv: "demo", shown: false },
    { build: "production", appEnv: "production", shown: true },
  ])("on $build", ({ appEnv, shown }) => {
    test(`members settings ${shown ? "offers" : "offers no"} invites or invite links`, async () => {
      vi.stubEnv("APP_ENV", appEnv);
      await open("members");
      await found(() => document.querySelector("main [data-member]"));
      if (shown) await found(() => document.querySelector("main [data-invite-controls]"));
      expect(has("[data-invite-controls]")).toBe(shown);
      expect(has("[data-link-controls]")).toBe(shown);
      expect(has("[data-invite-links]")).toBe(shown);
      expect(has("[data-pending-invites]")).toBe(shown);
    });

    test(`calendar settings ${shown ? "has" : "has no"} feed or Google Calendar card, and the list ${shown ? "has" : "has no"} AI assistants page`, async () => {
      vi.stubEnv("APP_ENV", appEnv);
      await open("calendar");
      await found(() => document.querySelector('main [data-section="details-outside"]'));
      if (shown) await found(() => document.querySelector('main [data-section="google-calendar"]'));
      expect(has('[data-section="reminders"]')).toBe(true);
      expect(has('[data-section="calendar-feed"]')).toBe(shown);
      expect(has('[data-section="google-calendar"]')).toBe(shown);
      expect(listed()).toContain("calendar");
      expect(listed().includes("assistants")).toBe(shown);
    });
  });
});

describe("file audience", () => {
  // Group settings Sharing's "Who sees new files" card: owners and admins, online,
  // pick the audience a new profile document and a new file on a note or event
  // start at, through careGroup.update, with Undo; others see no card, and
  // offline it shows the two levels read-only.

  const BASE = "/app/groups/:groupId/settings";
  const ROUTES: DeviceRoute[] = [
    { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/sharing`, module: sharing }] },
  ];
  const SHARING = `/app/groups/${TEST_GROUP.id}/settings/sharing`;
  const ONLINE = {
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  };
  const saved = frame.text.saved.replace("{{name}}", TEST_GROUP.name);

  const open = ({
    role = "owner",
    api,
  }: {
    role?: GroupRole;
    api?: Record<string, (input: unknown) => unknown>;
  } = {}) =>
    renderWithDevice({
      route: ROUTES,
      url: SHARING,
      role,
      fixtures: [fx.group({ documentAudience: "writers", entryFileAudience: "everyone" }), fx.recipient()],
      api: api && { ...ONLINE, ...api },
    });

  const card = () => page.getByRole("region", { name: "Who sees new files" });
  const profile = (level: string) =>
    card().getByRole("radiogroup", { name: "New profile documents" }).getByRole("radio", { name: level });
  const entries = (level: string) =>
    card()
      .getByRole("radiogroup", { name: groupSettings.text.details.files.entries })
      .getByRole("radio", { name: level });

  afterEach(() => clearRecentActions());

  describe("the Who sees new files card", () => {
    test("offline, an owner sees the two levels read-only", async () => {
      await open();
      await expect.element(card().getByText("Writers and above")).toBeVisible();
      await expect.element(card().getByText("Everyone")).toBeVisible();
      expect(card().element().querySelectorAll("input, button, form")).toHaveLength(0);
    });

    test("an owner changes the profile default; only it is sent, and Undo puts back Writers", async () => {
      const calls = apiCalls();
      await open({ api: calls.record({ "careGroup.update": () => null }) });
      await expect.element(profile("Writers and above")).toBeChecked();
      await expect.element(entries("Everyone")).toBeChecked();

      await userEvent.click(profile("Admins and above"));
      await userEvent.click(card().getByRole("button", { name: "Save" }));
      await expect
        .poll(() => calls.of("careGroup.update"))
        .toEqual([{ groupId: TEST_GROUP.id, documentAudience: "admins" }]);

      const undo = page
        .getByRole("alertdialog", { name: saved })
        .getByRole("button", { name: common.text.kit.undo, exact: true });
      await userEvent.click(undo);
      await expect
        .poll(() => calls.of("careGroup.update"))
        .toEqual([
          { groupId: TEST_GROUP.id, documentAudience: "admins" },
          { groupId: TEST_GROUP.id, documentAudience: "writers" },
        ]);
    });
  });
});

describe("two factor refused", () => {
  // A manager's action refused because two-factor sign-in is required and off
  // (`twoFactor:required`): each screen says the server's words, which tell
  // them what to do. Any other 403 keeps the screen's generic line. (What the
  // server refuses, and when: packages/api's integration tests.)

  const BASE = "/app/groups/:groupId/settings";
  const ROUTES: DeviceRoute[] = [
    {
      path: BASE,
      module: settingsLayout,
      children: [
        { path: `${BASE}/details`, module: details },
        { path: `${BASE}/members`, module: members },
      ],
    },
    { path: "/app/groups/new", module: newGroup },
  ];
  const SETTINGS = `/app/groups/${TEST_GROUP.id}/settings`;

  const DEV = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d41", name: "Dev Caretaker" });
  const FIXTURES = [
    DEV,
    fx.member({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d42", userId: DEV.id, role: "caretaker" }),
  ];
  const LINK = {
    id: "link-1",
    role: "caretaker",
    state: "usable",
    expiresAt: "2027-12-02T20:00:00Z",
    createdAt: "2027-06-01T20:00:00Z",
    maxUses: 10,
    useCount: 1,
    sentBy: { userId: DEV.id, name: "Dev Caretaker" },
  };

  const REQUIRED = "twoFactor:required";
  /** A 403 of another rule, with a code and words of its own that no group screen shows. */
  const OTHER = "ticket:invalid";
  const WORDS = ERRORS[REQUIRED].message;

  type Api = Record<string, (input: unknown) => unknown>;
  const ANSWERS: Api = {
    "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
    "careGroup.memberStatuses": () => [],
    "invite.listForGroup": () => [],
    "invite.listLinks": () => [LINK],
    "invite.options": () => DEFAULT_INVITE_OPTIONS,
    "invite.copyLink": () => ({ token: "fictional-token" }),
    "joinRequest.list": () => [],
    "joinRequest.mine": () => [],
    "me.contactNotices": () => [],
  };

  const sheet = () => page.getByRole("dialog", { name: "New care group", exact: true });
  const nameCard = () => getByCss('main [data-section="group-details"]');
  const memberRow = () => getByCss(`[data-member="${DEV.id}"]`);
  const linkRow = () => getByCss(`[data-invite-link="${LINK.id}"]`);

  /** Each screen: where it is, the call refused, what sends it, where its line shows. */
  const SCREENS: {
    what: string;
    url: string;
    call: string;
    send?: () => Promise<void>;
    says: () => ReturnType<typeof getByCss>;
    /** The line another 403 gets, where it isn't the forms' shared one. */
    generic?: string;
  }[] = [
    {
      what: "New care group",
      url: "/app/groups/new",
      call: "careGroup.create",
      send: async () => {
        await userEvent.fill(sheet().getByRole("textbox", { name: "Their name", exact: true }), "Lou Moreno");
        await userEvent.click(sheet().getByRole("button", { name: "Create care group" }));
      },
      says: sheet,
    },
    {
      what: "a rename on Details",
      url: `${SETTINGS}/details`,
      call: "careGroup.update",
      send: async () => {
        await userEvent.fill(nameCard().getByRole("textbox", { name: "Name" }), "Lou's care");
        await userEvent.click(nameCard().getByRole("button", { name: "Save" }));
      },
      says: nameCard,
    },
    {
      what: "a role change on Members",
      url: `${SETTINGS}/members`,
      call: "careGroup.changeRole",
      send: () =>
        userEvent.selectOptions(page.getByRole("combobox", { name: "Role for Dev Caretaker" }), "viewer"),
      says: memberRow,
    },
    {
      what: "an invite link",
      url: `${SETTINGS}/members`,
      call: "invite.copyLink",
      says: linkRow,
      generic: LINK_NOT_LOADED,
    },
  ];

  describe.each(SCREENS)("$what, refused", ({ url, call, send, says, generic }) => {
    // The screen is opened once and the same action sent again for the second refusal, when it can be sent.
    test("for want of two-factor sign-in, it says the server's words; by any other 403, its generic line", async () => {
      const calls = apiCalls();
      let code: typeof REQUIRED | typeof OTHER = REQUIRED;
      const render = () =>
        renderWithDevice({
          route: ROUTES,
          url,
          role: "owner",
          fixtures: FIXTURES,
          width: 1024,
          api: calls.record({ ...ANSWERS, [call]: () => refusal(code) }),
        });
      const device = await render();
      await send?.();
      await expect.element(says().getByRole("alert")).toHaveTextContent(WORDS);
      expect(calls.of(call)).not.toEqual([]);

      code = OTHER;
      if (send) await send();
      else {
        // Nothing to send: the refusal came with the load, so the screen is opened again.
        await device.screen.unmount();
        await render();
      }
      await expect
        .element(says().getByRole("alert"))
        .toHaveTextContent(generic ?? common.text.errors.forbidden);
    });
  });
});
