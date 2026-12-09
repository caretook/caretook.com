import type { DeviceRoute } from "../../../../../test/device";
import type { GroupRole } from "../../../../../test/fixtures";

import { common } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { OTHER_USER, sessionOf, switchableUser, switchSession } from "../../settings/account/sessionWorld";
import * as assistants from "./assistants/route";
import * as settingsLayout from "./layout/route";
import * as symptoms from "./symptoms/route";
import { connectPage } from "@caretook/data/i18n";
import { askedOn } from "../../../../lib/connectors/connectGuide";
import { apiCalls, refusal } from "../../../../../test/api";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx, symptomType, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";

// Group settings' Assistants and Symptoms when the cookie is someone else's
// and this tab still shows the first person (they signed in from another
// tab): nothing is read, changed or asked as them, and nothing claims it was.
// All names are made up.
// Each action's changes fail through its one `failedSaveFor`, so each change
// shows its own refusal once; whether the tab has learned of them, an
// unanswered session check and a refusal that loads the page again run on one
// change per action (and on each change called in place, whose call is its own).

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  {
    path: BASE,
    module: settingsLayout,
    children: [
      { path: `${BASE}/assistants`, module: assistants },
      { path: `${BASE}/symptoms`, module: symptoms },
    ],
  },
  { path: "/sign-in", module: { default: () => <main data-at="/sign-in" /> } },
];
const ASSISTANTS = `/app/groups/${TEST_GROUP.id}/settings/assistants`;
const SYMPTOMS = `/app/groups/${TEST_GROUP.id}/settings/symptoms`;

const NAUSEA = symptomType("Nausea");
const NAUSEOUS = symptomType("Nauseous");
const DIZZY = symptomType("Dizziness", { archivedAt: at(new Date(Date.now() - 3_600_000)) });
const CONNECTION = {
  id: "g1",
  userId: "user-g1",
  groupId: TEST_GROUP.id,
  memberName: "Ann Lee",
  clientName: "Claude",
  redirectHost: "assistant.example.com",
  scope: "readWrite",
  consentedAt: new Date(Date.now() - 86_400_000).toISOString(),
  lastUsedAt: null,
  readOnlyByOwner: false,
};
const REQUESTED_AT = new Date(Date.now() - 86_400_000).toISOString();

type Api = Record<string, (input: unknown) => unknown>;
const ANSWERS: Api = {
  // The device has its settings already, so no load waits for them (a refused one goes to sign-in).
  "me.get": () => ({ id: TEST_USER.id, avatar: { color: null, icon: null } }),
  "connector.listForGroup": () => [CONNECTION],
  "connector.revoke": () => null,
  "connector.myRequest": () => null,
  "connector.requestEnable": () => ({ id: "req-1", requestedAt: REQUESTED_AT, created: true }),
  "careGroup.update": () => null,
  "timeline.symptomTypes.archive": () => null,
  "timeline.symptomTypes.unarchive": () => null,
  "timeline.symptomTypes.replace": () => ({ moved: 0 }),
};

const card = (id: string) => getByCss(`main [data-section="${id}"]`);
const toggle = () => getByCss("[data-assistants-switch]");
const readOnly = () => getByCss("[data-assistants-read-only-switch]");
const dialog = () => getByCss("dialog[open]");
const row = (id: string) => getByCss(`[data-symptom-row="${id}"]`);
const replaceWith = () => getByCss("dialog[open] [data-symptom-replace-with]");
const disconnect = () => getByCss(`li[data-connection="${CONNECTION.id}"]`).getByRole("button");
const ask = () => page.getByRole("button", { name: connectPage.text.ask.button });
const openDelete = async () => {
  await userEvent.click(getByCss(`[data-symptom-delete="${NAUSEOUS.id}"]`));
  await userEvent.selectOptions(replaceWith(), NAUSEA.id);
};

type Open = { url: string; role?: GroupRole; enabled?: boolean };
/** Each change: the page, the call it makes, what comes before the session switches, what sends it, what stays. */
type Change = Open & {
  what: string;
  call: string;
  prepare?: () => Promise<void>;
  send: () => Promise<void>;
  kept: () => Promise<void>;
  /** Where the failure's line and, wrongly, the change's would be. */
  says: () => ReturnType<typeof getByCss>;
  /** Called in place: no action, so a refusal never loads the page again. */
  inPlace?: boolean;
  /** One change per action, and each called in place, runs every way a refusal is answered. */
  every?: true;
};
const CHANGES: Change[] = [
  {
    what: "turning assistants on",
    url: ASSISTANTS,
    every: true,
    enabled: false,
    call: "careGroup.update",
    send: () => userEvent.click(toggle()),
    kept: () => expect.element(toggle()).not.toBeChecked(),
    says: () => card("assistants-switch"),
  },
  {
    what: "turning assistants off",
    url: ASSISTANTS,
    call: "careGroup.update",
    prepare: () => userEvent.click(toggle()),
    send: () => userEvent.click(dialog().getByRole("button", { name: "Turn off" })),
    kept: () => expect.element(toggle()).toBeChecked(),
    says: () => card("assistants-switch"),
  },
  {
    what: "read only",
    url: ASSISTANTS,
    call: "careGroup.update",
    send: () => userEvent.click(readOnly()),
    kept: () => expect.element(readOnly()).not.toBeChecked(),
    says: () => card("assistants-switch"),
  },
  {
    what: "a disconnect",
    url: ASSISTANTS,
    role: "admin",
    call: "connector.revoke",
    prepare: () => userEvent.click(disconnect()),
    send: () => userEvent.click(dialog().getByRole("button", { name: "Disconnect" })),
    kept: () => expect.element(disconnect()).toBeEnabled(),
    says: () => card("group-connections"),
  },
  {
    what: "asking the owners",
    url: ASSISTANTS,
    every: true,
    role: "caretaker",
    enabled: false,
    call: "connector.requestEnable",
    prepare: () => expect.element(ask()).toBeVisible(),
    send: () => userEvent.click(ask()),
    kept: () => expect.element(ask()).toBeEnabled(),
    says: () => card("connect-guide"),
    inPlace: true,
  },
  {
    what: "archiving a symptom",
    url: SYMPTOMS,
    every: true,
    role: "caretaker",
    call: "timeline.symptomTypes.archive",
    send: () => userEvent.click(getByCss(`[data-symptom-archive="${NAUSEA.id}"]`)),
    kept: () => expect.element(getByCss(`[data-symptom-archive="${NAUSEA.id}"]`)).toBeEnabled(),
    says: () => row(NAUSEA.id),
  },
  {
    what: "unarchiving a symptom",
    url: SYMPTOMS,
    role: "caretaker",
    call: "timeline.symptomTypes.unarchive",
    send: () => userEvent.click(getByCss(`[data-symptom-unarchive="${DIZZY.id}"]`)),
    kept: () => expect.element(getByCss(`[data-symptom-unarchive="${DIZZY.id}"]`)).toBeEnabled(),
    says: () => row(DIZZY.id),
  },
  {
    what: "deleting a symptom",
    url: SYMPTOMS,
    every: true,
    call: "timeline.symptomTypes.replace",
    prepare: openDelete,
    send: () => userEvent.click(dialog().getByRole("button", { name: "Delete symptom" })),
    kept: () => expect.element(replaceWith()).toHaveValue(NAUSEA.id),
    says: () => dialog(),
    inPlace: true,
  },
];

const open = async ({ url, role = "owner", enabled = true }: Open, api: Api = {}) => {
  const calls = apiCalls();
  const { user, learn } = switchableUser();
  const device = await renderWithDevice({
    route: ROUTES,
    url,
    role,
    fixtures: [fx.group({ connectorsEnabled: enabled ? 1 : 0 }), NAUSEA, NAUSEOUS, DIZZY],
    api: calls.record({ ...ANSWERS, ...api }),
    user,
    frame: true,
    width: 1024,
  });
  await expect
    .element(
      getByCss(url === SYMPTOMS ? '[data-symptom-list="active"]' : '[data-section="assistants-switch"]'),
    )
    .toBeVisible();
  return { device, calls, learn };
};
const again = (subpage: string) =>
  userEvent.click(page.getByCss(`nav[data-settings-nav] a[href$='/${subpage}']`));

/** The person the frame shows: its loader's, so a load again shows who it found. */
const userMenu = () => document.querySelector('[data-region="user"]')?.innerHTML ?? "";
const statusIn = ({ says }: Change) =>
  [...says().element().querySelectorAll('[role="status"]')].map((el) => el.textContent.trim()).join("");

describe.each(CHANGES)("$what, the session someone else's", (change) => {
  const { call, prepare, send, kept, says } = change;
  const start = async (api?: Api) => {
    const opened = await open(change, api);
    await prepare?.();
    return { ...opened, shown: userMenu() };
  };
  const expectRefused = async ({ device, calls, shown }: Awaited<ReturnType<typeof start>>) => {
    await expect.element(says().getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
    await device.settle();
    await kept();
    expect(calls.of(call)).toEqual([]);
    expect(device.location()).toBe(change.url);
    expect(statusIn(change)).toBe("");
    // Nothing loaded again, so nothing of theirs is shown.
    expect(userMenu()).toBe(shown);
  };

  test("the first person's own reaches the server", async () => {
    const { calls } = await start();
    await send();
    await expect.poll(() => calls.of(call)).toHaveLength(1);
  });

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

  if (change.every && !change.inPlace)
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

test("the connections aren't read as them: the load goes to sign-in", async () => {
  const { device, calls } = await open({ url: ASSISTANTS });
  const before = calls.of("connector.listForGroup").length;
  const { refused } = switchSession();
  await again("assistants");
  await expect.poll(device.location).toMatch(/^\/sign-in/);
  expect(refused).toContain("connector.listForGroup");
  expect(calls.of("connector.listForGroup")).toHaveLength(before);
});

test("their last request to the owners isn't read either", async () => {
  const theirs = { id: "req-2", groupId: TEST_GROUP.id, requestedAt: REQUESTED_AT };
  const { device, calls } = await open(
    { url: ASSISTANTS, role: "caretaker" },
    { "connector.myRequest": () => theirs },
  );
  const { refused } = switchSession();
  // The question is first asked when the switch goes off.
  await device.sync(fx.group({ connectorsEnabled: 0 }));
  await expect.element(ask()).toBeVisible();
  expect(refused).toContain("connector.myRequest");
  expect(calls.of("connector.myRequest")).toEqual([]);
  expect(card("connect-guide").element().textContent).not.toContain(askedOn(REQUESTED_AT));
});

describe("once a load learns of them, nothing the first person had open is left for them", () => {
  test.each([
    ["turning assistants off", CHANGES[1]],
    ["a disconnect", CHANGES[3]],
    ["deleting a symptom", CHANGES[7]],
  ])("%s", async (_, change) => {
    if (!change) throw new Error("No such change.");
    const { learn } = await open(change);
    await change.prepare?.();
    await expect.element(dialog()).toBeVisible();
    const shown = userMenu();
    learn();
    // Its own click: the open dialog covers the page's links.
    const link = page.getByCss(`nav[data-settings-nav] a[href='${change.url}']`);
    (link.element() as HTMLElement).click();
    await expect.poll(userMenu).not.toBe(shown);
    await expect.element(page.getByCss("dialog[open]")).not.toBeInTheDocument();
  });

  test("and what's done then is done as them", async () => {
    const { device, learn } = await open({ url: ASSISTANTS });
    const shown = userMenu();
    learn();
    await again("assistants");
    await expect.poll(userMenu).not.toBe(shown);
    const named: (string | null)[] = [];
    const answer = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const request = input instanceof Request ? input : new Request(input, init);
      if (request.url.includes("careGroup/update")) named.push(request.headers.get("x-caretook-user"));
      return answer(input, init);
    };
    await userEvent.click(readOnly());
    await expect.poll(() => named).toEqual([OTHER_USER.id]);
    await device.settle();
  });
});
