import type { DeviceRoute } from "../../../../../test/device";

import { common } from "@caretook/data/i18n";
import { ERRORS } from "@caretook/data/errors";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as newGroup from "../new/route";
import * as details from "./details/route";
import * as settingsLayout from "./layout/route";
import { DEFAULT_INVITE_OPTIONS, LINK_NOT_LOADED } from "./members/linkRules";
import * as members from "./members/route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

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
  "me.contact": () => null,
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
