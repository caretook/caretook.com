import type { DeviceRoute } from "../../../../../test/device";

import { settings } from "@caretook/data/i18n";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { UserAvatar } from "~/components/ui";
import { forgetMyAvatar, saveMyAvatar } from "~/lib/app-shell/myAvatar";
import * as groupSettingsLayout from "../../groups/settings/layout/route";
import * as members from "../../groups/settings/members/route";
import * as settingsLayout from "../layout/route";
import * as account from "./route";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderInRouter, renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// The Avatar card: a live preview, saving and clearing through `me.setAvatar`,
// the header showing the choice, or with none the color your group gives you; and `UserAvatar`'s four looks.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings/account", module: account }],
  },
];

const server = (start: { color: string | null; icon: string | null }) => {
  let avatar = start;
  const calls = apiCalls();
  const api = calls.record({
    "me.get": () => ({ id: TEST_USER.id, avatar }),
    "account.deleteBlockers": () => [],
    "me.setAvatar": (input) => {
      avatar = input as typeof avatar;
      return { avatar };
    },
  });
  return { calls, api, stored: () => avatar };
};

const preview = () => getByCss("[data-avatar-preview]");
const radio = (group: string, name: string) =>
  page.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true });
// The radio is visually hidden and its swatch sits over it: a tap lands on the swatch.
const choose = (group: string, name: string) => userEvent.click(radio(group, name), { force: true });
const card = () => page.getByRole("region", { name: "Avatar" });
const save = () => userEvent.click(card().getByRole("button", { name: "Save" }));

/** The API's answer once the session is gone. */
const signedOut = () => refusal("permissions:unauthenticated");

beforeEach(() => forgetMyAvatar());

describe("the Avatar card", () => {
  test("previews a choice before saving, then saves both ids", async () => {
    const { calls, api, stored } = server({ color: null, icon: null });
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, connected: true });
    await choose("Color", "Jade");
    await choose("Icon", "Bird");
    await expect.element(preview()).toHaveAttribute("data-avatar-color", "jade");
    await expect.element(preview()).toHaveAttribute("data-avatar-icon", "bird");
    expect(calls.of("me.setAvatar")).toEqual([]);

    await save();
    await expect.element(card().getByRole("status")).toBeVisible();
    expect(calls.of("me.setAvatar")).toEqual([{ color: "jade", icon: "bird" }]);
    expect(stored()).toEqual({ color: "jade", icon: "bird" });
  });

  test("the shared swatches (tags-3): a Default and one radio per color, one checked, picked by a tap; the header shows the saved choice; clears back to the default with null", async () => {
    const { calls, api } = server({ color: "sky", icon: "cat" });
    await renderWithDevice({
      route: ROUTES,
      url: "/app/settings/account",
      api,
      connected: true,
      frame: true,
      fixtures: fx.user({ id: TEST_USER.id, name: TEST_USER.name, avatarColor: "sky", avatarIcon: "cat" }),
    });
    const avatar = getByCss('[data-region="user"] [data-avatar-color]');
    await expect.element(avatar).toHaveAttribute("data-avatar-color", "sky");
    await expect.element(avatar).toHaveAttribute("data-avatar-icon", "cat");
    await expect.element(radio("Color", "Sky")).toBeChecked();
    const colors = page.getByRole("radiogroup", { name: "Color" }).getByRole("radio");
    expect(colors.elements()).toHaveLength(11);
    await choose("Color", "Coral");
    await expect.element(radio("Color", "Coral")).toBeChecked();
    await expect.element(radio("Color", "Sky")).not.toBeChecked();
    await expect.element(preview()).toHaveAttribute("data-avatar-color", "coral");

    await choose("Color", "Default");
    await choose("Icon", "Default");
    await save();
    await expect.element(card().getByRole("status")).toBeVisible();
    expect(calls.of("me.setAvatar")).toEqual([{ color: null, icon: null }]);
    expect(preview().element().hasAttribute("data-avatar-color")).toBe(false);
  });

  test("a line says where your color comes from, only while none is chosen", async () => {
    await renderWithDevice({
      route: ROUTES,
      url: "/app/settings/account",
      api: server({ color: null, icon: null }).api,
    });
    const line = getByCss("[data-avatar-group-color]");
    await expect.element(line).toBeVisible();
    await choose("Color", "Jade");
    await expect.element(line).not.toBeInTheDocument();
  });

  test("a refused save says so and keeps the choice on screen", async () => {
    const { api } = server({ color: null, icon: null });
    api["me.setAvatar"] = () => refusal("permissions:unauthorized");
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, connected: true });
    await choose("Color", "Rose");
    await save();
    await expect.element(card().getByRole("alert")).toBeVisible();
    await expect.element(preview()).toHaveAttribute("data-avatar-color", "rose");
  });
});

describe("the header's avatar", () => {
  const BASE = "/app/groups/:groupId/settings";
  const IN_GROUP: DeviceRoute[] = [
    ...ROUTES,
    {
      path: BASE,
      module: groupSettingsLayout,
      children: [{ path: `${BASE}/members`, module: members }],
    },
  ];
  const inHeader = () => getByCss('[data-region="user"] [data-avatar-color]');
  const colorOf = (selector: string) =>
    document.querySelector(`${selector} [data-avatar-color]`)?.getAttribute("data-avatar-color");

  test("in a group, it has the color the group gives you, as your row on Members does; a chosen one shows on both at once", async () => {
    await renderWithDevice({
      route: IN_GROUP,
      url: `/app/groups/${TEST_GROUP.id}/settings/members`,
      frame: true,
    });
    await expect.element(inHeader()).toHaveAttribute("data-avatar-default");
    const row = `[data-member="${TEST_USER.id}"]`;
    const given = colorOf(row);
    expect(given).toBeTruthy();
    expect(colorOf('[data-region="user"]')).toBe(given);
    const other = given === "jade" ? "rose" : "jade";
    await saveMyAvatar(TEST_USER.id, { color: other, icon: null });
    await expect.poll(() => [colorOf(row), colorOf('[data-region="user"]')]).toEqual([other, other]);
  });

  test("in no group, it's your own choice, with no color given", async () => {
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", frame: true, role: null });
    await expect.element(getByCss('[data-region="user"] [data-menu-trigger]')).toBeVisible();
    expect(inHeader().query()).toBeNull();
    await saveMyAvatar(TEST_USER.id, { color: "jade", icon: null });
    await expect.element(inHeader()).toHaveAttribute("data-avatar-color", "jade");
  });
});

describe("choosing offline", () => {
  const FRAMED = { route: ROUTES, url: "/app/settings/account", frame: true };
  const header = () => getByCss('[data-region="user"] [data-avatar-color]');

  test("shows in the picker and header, and survives a reload", async () => {
    const first = await renderWithDevice(FRAMED);
    await choose("Color", "Jade");
    await choose("Icon", "Bird");
    await save();
    await expect
      .element(
        card()
          .getByRole("status")
          .filter({ hasText: /on this device/ }),
      )
      .toBeVisible();
    await expect.element(preview()).toHaveAttribute("data-avatar-color", "jade");
    await expect.element(header()).toHaveAttribute("data-avatar-icon", "bird");

    // What a reload keeps: only this device's storage, read again by a new screen.
    expect(localStorage.getItem(`caretook:avatar-pending:${TEST_USER.id}`)).toContain("jade");
    await first.screen.unmount();
    await renderWithDevice(FRAMED);
    await expect.element(radio("Color", "Jade")).toBeChecked();
    await expect.element(header()).toHaveAttribute("data-avatar-color", "jade");
    await expect.element(header()).toHaveAttribute("data-avatar-icon", "bird");
  });
});

describe("the session gone", () => {
  test("the choice is kept, and the line is true signed out too", async () => {
    const { api } = server({ color: null, icon: null });
    api["me.setAvatar"] = signedOut;
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, connected: true });
    await choose("Color", "Jade");
    await save();
    await expect
      .element(card().getByRole("status").filter({ hasText: settings.text.saved.pending }))
      .toBeVisible();
    expect(card().getByRole("alert").elements()).toHaveLength(0);
    expect(localStorage.getItem(`caretook:avatar-pending:${TEST_USER.id}`)).toContain("jade");
  });
});

describe("back online", () => {
  test("the queued choice is sent on reconnect", async () => {
    const { calls, api, stored } = server({ color: null, icon: null });
    const setAvatar = api["me.setAvatar"];
    delete api["me.setAvatar"];
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, frame: true });
    await choose("Color", "Rose");
    await save();
    await expect
      .element(
        card()
          .getByRole("status")
          .filter({ hasText: /on this device/ }),
      )
      .toBeVisible();

    if (setAvatar) api["me.setAvatar"] = setAvatar;
    window.dispatchEvent(new Event("online"));
    await expect.poll(stored).toEqual({ color: "rose", icon: null });
    expect(calls.of("me.setAvatar")).toEqual([{ color: "rose", icon: null }]);
    await expect.element(preview()).toHaveAttribute("data-avatar-color", "rose");
  });
});

describe("the cookie someone else's now, in a tab that hasn't checked", () => {
  const OTHER_USER = "00000000-0000-4000-8000-0000000000b2";
  const PENDING = `caretook:avatar-pending:${TEST_USER.id}`;
  const CACHE = `caretook:avatar:${TEST_USER.id}`;

  // Read as it is: a Request made from another takes its body.
  const requestOf = (input: RequestInfo | URL, init?: RequestInit) =>
    input instanceof Request ? input : new Request(input, init);

  /** Someone else signs in, in another tab: a call that names this one's user is refused as the API does. */
  const switchSession = () => {
    const answer = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const user = requestOf(input, init).headers.get("x-caretook-user");
      return user !== null && user !== OTHER_USER ? Promise.resolve(signedOut()) : answer(input, init);
    };
  };

  /** Opened offline, so nothing is read or sent until the session has switched. */
  const openOffline = async () => {
    const { calls, api, stored } = server({ color: "sky", icon: "cat" });
    const online = { ...api };
    delete api["me.get"];
    delete api["me.setAvatar"];
    await renderWithDevice({ route: ROUTES, url: "/app/settings/account", api, frame: true, width: 1024 });
    const asked = vi.fn();
    const reconnect = () => {
      Object.assign(api, online);
      switchSession();
      const answer = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const { pathname } = new URL(requestOf(input, init).url);
        return answer(input, init).finally(() => {
          if (pathname.startsWith("/rpc/me/")) asked(pathname);
        });
      };
    };
    return { calls, stored, reconnect, asked };
  };

  const RETRIES: [string, () => Promise<void>][] = [
    [
      "a reconnect",
      () => {
        window.dispatchEvent(new Event("online"));
        return Promise.resolve();
      },
    ],
    [
      "returning to the tab",
      () => {
        document.dispatchEvent(new Event("visibilitychange"));
        return Promise.resolve();
      },
    ],
  ];

  test.each(RETRIES)("%s sends them nothing: the choice stays queued", async (_name, retry) => {
    const { stored, reconnect, asked } = await openOffline();
    await choose("Color", "Rose");
    await save();
    await expect.element(card().getByRole("status")).toBeVisible();
    reconnect();
    await retry();
    await expect.poll(() => asked.mock.calls).toContainEqual(["/rpc/me/setAvatar"]);
    await expect.element(preview()).toHaveAttribute("data-avatar-color", "rose");
    expect(stored()).toEqual({ color: "sky", icon: "cat" });
    expect(localStorage.getItem(PENDING)).toContain("rose");
  });

  test.each(RETRIES)("%s with nothing queued keeps nothing of theirs", async (_name, retry) => {
    const { calls, reconnect, asked } = await openOffline();
    reconnect();
    await retry();
    await expect.poll(() => asked.mock.calls).toContainEqual(["/rpc/me/get"]);
    expect(calls.of("me.get")).toEqual([]);
    expect(localStorage.getItem(CACHE)).toBeNull();
  });
});

describe("UserAvatar's looks", () => {
  test("initials or the icon, on the chosen color or the primary one; an unknown id reads as unset", async () => {
    const LOOKS = {
      neither: undefined,
      color: { color: "jade" },
      icon: { icon: "bird" },
      both: { color: "violet", icon: "moon" },
      unknown: { color: "ultraviolet", icon: "unicorn" },
    };
    await renderInRouter(
      <>
        {Object.entries(LOOKS).map(([id, look]) => (
          <UserAvatar key={id} data-testid={id} name="Rosa Delgado" look={look} />
        ))}
      </>,
    );
    const shown = (id: keyof typeof LOOKS) => page.getByTestId(id).element();
    const seen = (id: keyof typeof LOOKS) => {
      const el = shown(id) as HTMLElement;
      return [
        el.textContent,
        el.querySelector("svg") !== null,
        /bg-(primary|avatar-\w+)/.exec(el.className)?.[0],
      ];
    };
    expect(seen("neither")).toEqual(["RD", false, "bg-primary"]);
    expect(seen("color")).toEqual(["RD", false, "bg-avatar-jade"]);
    expect(seen("icon")).toEqual(["", true, "bg-primary"]);
    expect(seen("both")).toEqual(["", true, "bg-avatar-violet"]);
    expect(seen("unknown")).toEqual(["RD", false, "bg-primary"]);
  });
});
