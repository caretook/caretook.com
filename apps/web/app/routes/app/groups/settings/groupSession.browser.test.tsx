import type { DeviceRoute } from "../../../../../test/device";

import { common } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OTHER_USER, sessionOf, switchableUser, switchSession } from "../../settings/account/sessionWorld";
import * as newGroup from "../new/route";
import * as details from "./details/route";
import * as settingsLayout from "./layout/route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// Group settings' Details and the New care group sheet when the cookie is
// someone else's and this tab still shows the first person (they signed in
// from another tab): nothing is read, saved, deleted or started as them,
// nothing claims it was, and what was typed stays.
// Details' changes all fail through its action's one `failedSaveFor`, so each
// shows its own refusal once; whether the tab has learned of them, an
// unanswered session check and a refusal that loads the page again run on the
// rename alone (and on the New care group sheet, whose action is its own).

const BASE = "/app/groups/:groupId/settings";
const at = (path: string) => ({ path, module: { default: () => <main data-at={path} /> } });
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: settingsLayout, children: [{ path: `${BASE}/details`, module: details }] },
  { path: "/app/groups/new", module: newGroup },
  { ...at("/app"), id: "home" },
  at("/app/groups/:groupId/timeline"),
  at("/sign-in"),
];
const DETAILS = `/app/groups/${TEST_GROUP.id}/settings/details`;
const NEW = "/app/groups/new";
const NEW_GROUP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b09";
const TYPED = "Typed by the first person";

const card = (id: string) => getByCss(`main [data-section="${id}"]`);
const saveIn = (id: string) => userEvent.click(card(id).getByRole("button", { name: "Save" }));
const name = () => card("group-details").getByRole("textbox", { name: "Name" });
const zone = () => card("care-recipient").getByRole("combobox", { name: "Time zone" });
const fixedSet = () => card("easy-tiles").getByRole("radio", { name: "A fixed set" });
const outside = () => card("details-outside-allowed").getByRole("switch");
const sheet = () => page.getByRole("dialog", { name: "New care group", exact: true });
const theirName = () => sheet().getByRole("textbox", { name: "Their name", exact: true });

type Api = Record<string, (input: unknown) => unknown>;
const ANSWERS: Api = {
  // The device has its settings already, so no load waits for them (a refused one goes to sign-in).
  "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "careGroup.update": () => null,
  "careGroup.updateRecipient": () => null,
  "careGroup.delete": () => ({ groupId: TEST_GROUP.id }),
  "careGroup.create": () => ({ groupId: NEW_GROUP, name: "Lou's care" }),
  "calendars.group.setDetailsAllowed": () => null,
};

/** Each change: the page, the call it makes, what comes before the session switches, what sends it, what stays. */
const CHANGES: {
  what: string;
  url: string;
  call: string;
  prepare?: () => Promise<void>;
  send: () => Promise<void>;
  kept?: () => Promise<void>;
  /** Where the failure's line and, wrongly, "Saved" would be. */
  says: () => ReturnType<typeof getByCss>;
  /** One change per action that runs every way `failedSaveFor` answers. */
  every?: true;
}[] = [
  {
    what: "a rename",
    url: DETAILS,
    every: true,
    call: "careGroup.update",
    prepare: () => userEvent.fill(name(), TYPED),
    send: () => saveIn("group-details"),
    kept: () => expect.element(name()).toHaveValue(TYPED),
    says: () => card("group-details"),
  },
  {
    what: "the time zone",
    url: DETAILS,
    call: "careGroup.updateRecipient",
    prepare: () => userEvent.selectOptions(zone(), "America/New_York"),
    send: () => saveIn("care-recipient"),
    kept: () => expect.element(zone()).toHaveValue("America/New_York"),
    says: () => card("care-recipient"),
  },
  {
    what: "the easy mode tiles",
    url: DETAILS,
    call: "careGroup.update",
    prepare: () => userEvent.click(fixedSet()),
    send: () => saveIn("easy-tiles"),
    kept: () => expect.element(fixedSet()).toBeChecked(),
    says: () => card("easy-tiles"),
  },
  {
    what: "the details switch",
    url: DETAILS,
    call: "calendars.group.setDetailsAllowed",
    send: () => userEvent.click(outside()),
    // Not a thing typed: it shows what's saved.
    kept: () => expect.element(outside()).toBeChecked(),
    says: () => card("details-outside-allowed"),
  },
  {
    what: "the group's deletion",
    url: DETAILS,
    call: "careGroup.delete",
    prepare: async () => {
      await userEvent.click(card("delete-group").getByRole("button", { name: "Delete care group" }).first());
      await userEvent.fill(page.getByRole("textbox", { name: /^Type / }), TEST_GROUP.name);
    },
    send: () => userEvent.click(getByCss("dialog[open]").getByRole("button", { name: "Delete care group" })),
    says: () => card("delete-group"),
  },
  {
    what: "a new group",
    url: NEW,
    every: true,
    call: "careGroup.create",
    prepare: () => userEvent.fill(theirName(), TYPED),
    send: () => userEvent.click(sheet().getByRole("button", { name: "Create care group" })),
    kept: () => expect.element(theirName()).toHaveValue(TYPED),
    says: () => getByCss("[data-new-group-form]"),
  },
];
const ready = (url: string) =>
  url === NEW ? expect.element(theirName()).toBeVisible() : expect.element(name()).toBeVisible();

const open = async (url: string, api: Api = {}) => {
  const calls = apiCalls();
  const { user, learn } = switchableUser();
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    api: calls.record({ ...ANSWERS, ...api }),
    user,
    frame: true,
    width: 1024,
  });
  await ready(url);
  return { device, calls, learn };
};

/** The person the frame shows: its loader's, so a load again shows who it found. */
const userMenu = () => document.querySelector('[data-region="user"]')?.innerHTML ?? "";
const alertIn = ({ says }: (typeof CHANGES)[number]) => says().getByRole("alert");

describe.each(CHANGES)("$what, the session someone else's", (change) => {
  const { url, call, prepare, send, kept, says } = change;
  const start = async (api?: Api) => {
    const opened = await open(url, api);
    await prepare?.();
    return { ...opened, shown: userMenu() };
  };
  const expectRefused = async ({ device, calls, shown }: Awaited<ReturnType<typeof start>>) => {
    await expect.element(alertIn(change)).toHaveTextContent(common.text.errors.signedOut);
    await device.settle();
    await kept?.();
    expect(calls.of(call)).toEqual([]);
    expect(device.location()).toBe(url);
    expect(says().element().textContent).not.toMatch(/saved\./i);
    // Nothing loaded again, so nothing of theirs is shown.
    expect(userMenu()).toBe(shown);
  };

  // This tab may have learned of them (a background check) or not.
  test.each(change.every ? [false, true] : [false])(
    "is never made as them (this tab has learned of them: %s)",
    async (learned) => {
      const opened = await start();
      const { refused } = switchSession();
      if (learned) opened.learn();
      await send();
      await expectRefused(opened);
      expect(refused).toContain(call);
    },
  );

  if (change.every)
    test("with no answer about whose it is, nothing loads again either", async () => {
      const opened = await start();
      switchSession({ answered: 0 });
      opened.learn();
      await send();
      await expectRefused(opened);
    });

  if (change.every)
    test.each([
      ["nobody's", () => null],
      ["theirs still", () => sessionOf(TEST_USER)],
    ])("refused with the session %s, the page loads again as after any refusal", async (_, session) => {
      const { learn, shown } = await start({
        [call]: () => refusal("permissions:unauthenticated"),
        "/api/auth/get-session": session,
      });
      learn();
      await send();
      // Whoever the load finds: on a real device, sign-in.
      await expect.poll(userMenu).not.toBe(shown);
    });
});

test("Details' read isn't made as them: the load goes to sign-in", async () => {
  const { device, calls } = await open(DETAILS);
  const before = calls.of("careGroup.recipient").length;
  const { refused } = switchSession();
  await userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/details']"));
  await expect.poll(device.location).toMatch(/^\/sign-in/);
  expect(refused).toContain("careGroup.recipient");
  expect(calls.of("careGroup.recipient")).toHaveLength(before);
});

test("once a load of Details learns of them, what was typed before isn't in their form", async () => {
  const { learn } = await open(DETAILS);
  await userEvent.fill(name(), TYPED);
  learn();
  await userEvent.click(page.getByCss("nav[data-settings-nav] a[href$='/details']"));
  await expect.element(name()).not.toHaveValue(TYPED);
  await expect.element(card("group-details").getByCss('input[name="forUser"]')).toHaveValue(OTHER_USER.id);
});

describe("the wait after the server's yes is for the form's user, whoever's copy is open", () => {
  test("a deletion waits for their membership to go", async () => {
    const { device, calls } = await open(DETAILS);
    const [mine] = await device.query<{ id: string }>("SELECT id FROM care_group_member WHERE user_id = ?", [
      TEST_USER.id,
    ]);
    await CHANGES[4]?.prepare?.();
    Object.assign(device.db, { userId: OTHER_USER.id });
    await CHANGES[4]?.send();
    await expect.poll(() => calls.of("careGroup.delete")).toHaveLength(1);
    await device.settle();
    expect(device.location()).toBe(DETAILS);
    await device.unsync([{ table: "care_group_member", id: mine?.id ?? "" }]);
    await expect.poll(device.location).toBe("/app");
  });

  test("a new group waits for theirs to come", async () => {
    const { device, calls } = await open(NEW);
    await CHANGES[5]?.prepare?.();
    Object.assign(device.db, { userId: OTHER_USER.id });
    await CHANGES[5]?.send();
    await expect.poll(() => calls.of("careGroup.create")).toHaveLength(1);
    await device.settle();
    // The wait has begun; the new group's own load reads the copy as it was.
    Object.assign(device.db, { userId: TEST_USER.id });
    await device.sync([
      fx.group({ id: NEW_GROUP, name: "Lou's care" }),
      fx.member({ userId: TEST_USER.id, groupId: NEW_GROUP, role: "admin" }), // An owner would be sent to setup.
    ]);
    await expect.poll(device.location).toContain(NEW_GROUP);
  });
});
