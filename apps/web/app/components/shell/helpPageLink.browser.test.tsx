import type { DeviceRoute } from "../../../test/device";

import { frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { resetAppOffer } from "~/lib/app-shell/appOffer";
import { HELP_PAGES, HELP_SITE } from "~/lib/app-shell/helpSite";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { found } from "../../../test/found";
import { MEDICATION_ROUTES, PASSES, SCHEDULE } from "../../routes/app/groups/medications/medicationWorld";
import * as booklet from "../../routes/app/groups/booklet/route";
import * as periods from "../../routes/app/groups/periods/route";
import * as details from "../../routes/app/groups/settings/details/route";
import * as settingsLayout from "../../routes/app/groups/settings/layout/route";
import * as members from "../../routes/app/groups/settings/members/route";
import * as recent from "../../routes/app/groups/settings/recent/route";
import * as roles from "../../routes/app/groups/settings/roles/route";
import * as tags from "../../routes/app/groups/settings/tags/route";
import * as setupApp from "../../routes/app/groups/setup/app/route";
import * as setupLayout from "../../routes/app/groups/setup/layout/route";
import * as providers from "../../routes/app/groups/setup/providers/route";
import * as userSettingsLayout from "../../routes/app/settings/layout/route";
import * as notSaved from "../../routes/app/settings/not-saved/route";

const SETTINGS = "/app/groups/:groupId/settings";
const SETUP = "/app/groups/:groupId/setup";
const ROUTES: DeviceRoute[] = [
  {
    path: SETTINGS,
    module: settingsLayout,
    children: [
      { path: `${SETTINGS}/members`, module: members },
      { path: `${SETTINGS}/details`, module: details },
      { path: `${SETTINGS}/roles`, module: roles },
      { path: `${SETTINGS}/tags`, module: tags },
      { path: `${SETTINGS}/recent`, module: recent },
    ],
  },
  {
    path: SETUP,
    module: setupLayout,
    children: [
      { path: `${SETUP}/contacts`, module: providers },
      { path: `${SETUP}/app`, module: setupApp },
    ],
  },
];
const PERIODS: DeviceRoute[] = [{ path: "/app/groups/:groupId/periods", module: periods }];
const BOOKLET: DeviceRoute[] = [{ path: "/app/groups/:groupId/booklet", module: booklet }];
const NOT_SAVED = "/app/settings/not-saved";
const USER_SETTINGS: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: userSettingsLayout,
    children: [{ path: NOT_SAVED, module: notSaved }],
  },
];
const BASE = `/app/groups/${TEST_GROUP.id}`;

/** The Members page's reads answer, so it's online: only then does it offer the role guide. */
const ONLINE = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "joinRequest.list": () => [],
  "me.contact": () => null,
};

const link = (page: string) => document.querySelector<HTMLAnchorElement>(`a[data-help-page="${page}"]`);

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("the help page links", () => {
  test("the role guide's opens the invite page in a new tab; offline it opens nothing, closes the guide and says why", async () => {
    await renderWithDevice({ route: ROUTES, url: `${BASE}/settings/members`, role: "owner", api: ONLINE });
    const guide = () => document.querySelector<HTMLDialogElement>("[data-role-guide]");
    const openGuide = async () => {
      await userEvent.click(await found(() => document.querySelector("[data-role-help]")));
      await expect.poll(() => guide()?.open).toBe(true);
    };
    await openGuide();
    const invite = await found(() => link("invite"));
    expect(invite.href).toBe(`${HELP_SITE}${HELP_PAGES.invite}`);
    expect(invite.target).toBe("_blank");

    // Whether each press would open, noted after the link's own handler; no tab opens in the test.
    const opens: boolean[] = [];
    const note = (event: MouseEvent) => {
      opens.push(!event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener("click", note);
    try {
      vi.spyOn(Navigator.prototype, "onLine", "get").mockReturnValue(false);
      await userEvent.click(invite);
    } finally {
      window.removeEventListener("click", note);
    }
    expect(opens).toEqual([false]);
    await expect.poll(() => guide()?.open).toBe(false);
    await expect.poll(() => document.body.textContent).toContain(textOf(frame)("helpOffline"));
  });

  const openSetup = (step: string) =>
    renderWithDevice({
      route: ROUTES,
      url: `${BASE}/setup/${step}`,
      role: null,
      noSetupRecord: true,
      fixtures: [fx.member({ userId: TEST_USER.id, role: "owner" })],
    });

  test("a setup step links to the setup page", async () => {
    await openSetup("contacts");
    const setup = await found(() => link("setup"));
    expect(setup.href).toBe(`${HELP_SITE}${HELP_PAGES.setup}`);
  });

  // With nothing on the screen and a role that only reads: the link is there all the same.
  test.each([
    ["the medication Schedule tab", "givingMedications", MEDICATION_ROUTES, SCHEDULE],
    ["the Med times tab", "medTimes", MEDICATION_ROUTES, PASSES],
    ["Changes not saved", "messages", USER_SETTINGS, NOT_SAVED],
    ["the Easy mode tiles card", "easyMode", ROUTES, `${BASE}/settings/details`],
    ["the Care periods page", "carePeriods", PERIODS, `${BASE}/periods`],
    ["Group settings' Roles", "eventRoles", ROUTES, `${BASE}/settings/roles`],
    ["Group settings' Tags", "tags", ROUTES, `${BASE}/settings/tags`],
    ["the Print care booklet page", "booklet", BOOKLET, `${BASE}/booklet`],
    ["Recent actions, with nothing in it", "undo", ROUTES, `${BASE}/settings/recent`],
  ] as const)("%s links to its page", async (_, name, route, url) => {
    await renderWithDevice({ route, url, role: "viewer", api: ONLINE });
    const shown = await found(() => link(name));
    expect(shown.href).toBe(`${HELP_SITE}${HELP_PAGES[name]}`);
  });

  test("the page that offers the app has no setup link", async () => {
    onTestFinished(() => resetAppOffer());
    resetAppOffer({ appleId: null, play: true });
    await openSetup("app");
    await found(() => document.querySelector("[data-app-push]"));
    expect(link("setup")).toBeNull();
  });
});
