import type { ConnectGroup, ConnectPage } from "~/.server/connectors";

import { common, connectPage } from "@caretook/data/i18n";
import { serverText } from "@caretook/data/i18n/server";
import { CONNECTOR_CONSENT_TEXT, CONNECTOR_READ_ONLY_BY_OWNER_LABEL } from "@caretook/data/schema";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { CONNECT_RETURN_DELAY_MS } from "~/lib/connectors/connectSuccess";
import { askedOn } from "~/lib/connectors/connectGuide";
import { formatDate, localTimeZone } from "~/lib/core/format";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { apiCalls } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { found, TEST_NOW } from "../../../../test/found";
import { TEST_USER } from "../../../../test/fixtures";
import { getByCss } from "../../../../test/locators";
import { OTHER_USER, switchSession } from "../../app/settings/account/sessionWorld";
import { connectReturn, ConnectSuccess } from "./ConnectConsent";
import * as connect from "./route";

// /connect, on loader data: the client and where it returns
// to, a tick per group (a lone group comes ticked), each ticked group's scope
// by role (a viewer reads only), Connect disabled until a group and the
// consent are ticked, Cancel, the dead ends, and the success step: the
// groups, three examples, Return and the auto-return. Leaving the page is `connectReturn.go`, stood in for here. Which
// groups are eligible, the signed query, the grant and the code are the
// server's: packages/api/src/connectors/oauth.int.test.ts and
// packages/data/src/services/connectorGrant.int.test.ts.

const SEARCH =
  "?response_type=code&client_id=abc&redirect_uri=https%3A%2F%2Fclaude.ai%2Fcb&scope=group%3Aread&sig=s";

const DEV_FAMILY: ConnectGroup = {
  id: "g-1",
  name: "Edie's Family",
  recipientName: "Grandma Edie",
  role: "caretaker",
  scopes: ["read", "readWrite"],
  readOnlyByOwner: false,
};

const consent: ConnectPage = {
  state: "consent",
  userId: TEST_USER.id,
  client: { name: "Claude", redirectHost: "claude.ai" },
  groups: [
    DEV_FAMILY,
    {
      id: "g-2",
      name: "Lee household",
      recipientName: "Uncle Lee",
      role: "viewer",
      scopes: ["read"],
      readOnlyByOwner: false,
    },
  ],
  offGroups: [],
};

const open = async (
  loaderData: ConnectPage | (() => ConnectPage),
  answer: (form: FormData) => unknown = () => ({ error: "" }),
  api?: Record<string, (input: unknown) => unknown>,
) => {
  // Each post's fields; `groupId` repeats, so it is the list of ticked groups.
  const posts: Record<string, string | string[]>[] = [];
  const device = await renderWithDevice({
    route: {
      path: "/connect",
      module: connect,
      loaderData,
      actionResult: (form: FormData) => {
        const fields = Object.fromEntries(
          [...form.entries()].map(([k, v]) => [k, typeof v === "string" ? v : v.name]),
        );
        posts.push(form.has("groupId") ? { ...fields, groupId: form.getAll("groupId").map(String) } : fields);
        return answer(form);
      },
    },
    url: `/connect${SEARCH}`,
    role: null,
    api,
  });
  return { device, posts };
};

/** /connect's own words, in English. */
const words = () => textOf(connectPage);
const ASK_OWNERS = connectPage.text.ask.button;
const ASKED_NOTE = connectPage.text.ask.note;
const connectedTitle = (group: string) => words()("success.title", { group });
const returningNote = (client: string) =>
  words()("success.returningIn", { client, count: CONNECT_RETURN_DELAY_MS / 1000 });

const CONNECTED = {
  groupName: "Edie's Family",
  clientName: "Claude",
  redirect: "https://claude.ai/cb?code=fictional-code&state=s",
};

const LEE_HOUSEHOLD = consent.groups[1]!;
const oneGroup: ConnectPage = { ...consent, groups: [DEV_FAMILY] };

const connectButton = () => page.getByRole("button", { name: "Connect", exact: true });
const consentBox = () => page.getByRole("checkbox", { name: CONNECTOR_CONSENT_TEXT, exact: true });
const groupTick = (name: string) => page.getByRole("checkbox", { name, exact: true });
/** A group's row: its tick and, once ticked, its scope choice. */
const groupRow = (id: string) => getByCss(`[data-connect-group="${id}"]`);
const radio = (name: string, within = groupRow(DEV_FAMILY.id)) =>
  within.getByRole("radio", { name, exact: true });
const scopeRadios = (id: string) => document.querySelectorAll(`input[name="scope:${id}"]`);

// Never leave the test page, even when a success step's timer outlives its test.
const go = vi.fn<(url: string) => void>();
beforeAll(() => {
  vi.spyOn(connectReturn, "go").mockImplementation(go);
});
beforeEach(() => go.mockClear());

describe("/connect", () => {
  test("names the assistant and where it returns, and lists each group given with a tick, none ticked", async () => {
    await open(consent);
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Connect Claude");
    expect(document.querySelector("[data-redirect-host]")?.textContent).toBe("claude.ai");
    const picker = page.getByRole("group", { name: "Care groups" });
    await expect
      .element(picker.getByRole("checkbox", { name: "Edie's Family (Grandma Edie)" }))
      .not.toBeChecked();
    await expect
      .element(picker.getByRole("checkbox", { name: "Lee household (Uncle Lee)" }))
      .not.toBeChecked();
    expect(picker.element().querySelectorAll("input[type=checkbox][name=groupId]")).toHaveLength(2);
    // No scope choice until a group is ticked.
    expect(document.querySelectorAll("input[type=radio]")).toHaveLength(0);
    await expect.element(page.getByText(CONNECTOR_CONSENT_TEXT)).toBeVisible();
  });

  // The server records CONNECTOR_CONSENT_VERSION on the grant
  // (connectorGrant.int.test.ts); the page shows the words that version means.
  test("shows the consent that names tags and the ticked groups, on the tickbox", async () => {
    await open(consent);
    await expect.element(consentBox()).toHaveAccessibleName(/\btags\b/);
    await expect.element(consentBox()).toHaveAccessibleName(/the care groups I tick/);
    await expect.element(consentBox()).not.toBeChecked();
  });

  test("ticking a group shows its scope choice: read and write for a caretaker, read only for a viewer", async () => {
    await open(consent);
    await userEvent.click(groupTick("Edie's Family (Grandma Edie)"));
    await expect.element(radio("Read only")).toBeChecked();
    await expect.element(radio("Read and add entries")).toBeVisible();
    // A caretaker may write, so no read-only line.
    expect(document.querySelector("[data-read-only]")).toBeNull();
    expect(scopeRadios(LEE_HOUSEHOLD.id)).toHaveLength(0);

    await userEvent.click(groupTick("Lee household (Uncle Lee)"));
    await expect.element(radio("Read only", groupRow(LEE_HOUSEHOLD.id))).toBeChecked();
    expect(scopeRadios(LEE_HOUSEHOLD.id)).toHaveLength(1);
    // The read-only line says why, in the viewer's group.
    await expect.element(getByCss("[data-read-only]", { within: groupRow(LEE_HOUSEHOLD.id) })).toBeVisible();
    expect(scopeRadios(DEV_FAMILY.id)).toHaveLength(2);

    // Unticking takes the choice away.
    await userEvent.click(groupTick("Edie's Family (Grandma Edie)"));
    await expect.poll(() => scopeRadios(DEV_FAMILY.id)).toHaveLength(0);
  });

  test("keeps Connect disabled with no group or no consent ticked, then posts both groups and their scopes", async () => {
    const { posts } = await open(consent);
    await expect.element(connectButton()).toBeDisabled();
    await userEvent.click(consentBox());
    // Consent alone isn't enough: no group is ticked.
    await expect.element(connectButton()).toBeDisabled();
    await userEvent.click(groupTick("Edie's Family (Grandma Edie)"));
    await expect.element(connectButton()).toBeEnabled();
    await userEvent.click(consentBox());
    await expect.element(connectButton()).toBeDisabled();
    await userEvent.click(consentBox());

    await userEvent.click(radio("Read and add entries"));
    await userEvent.click(groupTick("Lee household (Uncle Lee)"));
    await userEvent.click(connectButton());
    await expect
      .poll(() => posts)
      .toEqual([
        {
          groupId: [DEV_FAMILY.id, LEE_HOUSEHOLD.id],
          [`scope:${DEV_FAMILY.id}`]: "readWrite",
          [`scope:${LEE_HOUSEHOLD.id}`]: "read",
          forUser: TEST_USER.id,
          consent: "on",
          intent: "connect",
        },
      ]);
  });

  test("a lone group comes ticked: Connect needs only the consent, and posts its scope", async () => {
    const { posts } = await open(oneGroup);
    await expect.element(groupTick("Edie's Family (Grandma Edie)")).toBeChecked();
    await expect.element(connectButton()).toBeDisabled();
    await userEvent.click(radio("Read and add entries"));
    await userEvent.click(consentBox());
    await expect.element(connectButton()).toBeEnabled();
    await userEvent.click(connectButton());
    await expect
      .poll(() => posts)
      .toEqual([
        {
          groupId: [DEV_FAMILY.id],
          [`scope:${DEV_FAMILY.id}`]: "readWrite",
          forUser: TEST_USER.id,
          consent: "on",
          intent: "connect",
        },
      ]);
  });

  test("shows the server's refusal", async () => {
    await open(oneGroup, () => ({ error: "This care group doesn't allow assistants." }));
    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("This care group doesn't allow assistants.");
  });

  test("refused as another person's page, it shows the next person's groups, nothing ticked or agreed", async () => {
    const refused = words()("refused.otherUser", { name: "Kemi Okafor" });
    let shown: ConnectPage = oneGroup;
    const { posts } = await open(
      () => shown,
      (form) => {
        if (form.get("forUser") === OTHER_USER.id) return { connected: CONNECTED };
        shown = { ...oneGroup, userId: OTHER_USER.id };
        return { refused: "otherUser", name: "Kemi Okafor" };
      },
    );
    await userEvent.click(radio("Read and add entries"));
    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await expect.element(page.getByRole("alert")).toHaveTextContent(refused);
    // The same group, as the next person's: their own choice and consent.
    await expect.element(consentBox()).not.toBeChecked();
    await expect.element(radio("Read only")).toBeChecked();
    await expect.element(connectButton()).toBeDisabled();
    expect(go).not.toHaveBeenCalled();

    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await found(() => document.querySelector("[data-connect-success]"));
    expect(posts.map((p) => p.forUser)).toEqual([TEST_USER.id, OTHER_USER.id]);
    expect(posts.map((p) => p[`scope:${DEV_FAMILY.id}`])).toEqual(["readWrite", "read"]);
  });

  test("refused as another person's page, it says so when the next person has no group to connect", async () => {
    const refused = words()("refused.otherUser", { name: "Kemi Okafor" });
    let shown: ConnectPage = oneGroup;
    await open(
      () => shown,
      () => {
        shown = { ...consent, userId: OTHER_USER.id, groups: [] };
        return { refused: "otherUser", name: "Kemi Okafor" };
      },
    );
    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await found(() => document.querySelector("[data-no-groups]"));
    await expect.element(page.getByRole("alert")).toHaveTextContent(refused);
  });

  test("a read-only group says the owner set it; another ticked group keeps its choices", async () => {
    await open({
      ...consent,
      groups: [
        {
          id: "g-3",
          name: "Kim family",
          recipientName: null,
          role: "caretaker",
          scopes: ["read"],
          readOnlyByOwner: true,
        },
        DEV_FAMILY,
      ],
    });
    await userEvent.click(groupTick("Kim family"));
    await expect.element(page.getByText(CONNECTOR_READ_ONLY_BY_OWNER_LABEL)).toBeVisible();
    expect(scopeRadios("g-3")).toHaveLength(1);

    await userEvent.click(groupTick("Edie's Family (Grandma Edie)"));
    await expect.element(radio("Read and add entries")).toBeVisible();
    expect(groupRow(DEV_FAMILY.id).element().querySelector("[data-read-only]")).toBeNull();
  });

  test("a Connect refused because the group went read only shows why and connects nothing", async () => {
    const refused = `${CONNECTOR_READ_ONLY_BY_OWNER_LABEL}. An assistant can connect to this care group to read only.`;
    const { posts } = await open(oneGroup, () => ({ error: refused }));
    await userEvent.click(radio("Read and add entries"));
    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await expect.element(page.getByRole("alert")).toHaveTextContent(refused);
    expect(posts).toHaveLength(1);
    expect(document.querySelector("[data-connect-success]")).toBeNull();
    expect(go).not.toHaveBeenCalled();
  });

  test("Cancel posts a cancel, with no consent needed", async () => {
    const { posts } = await open(consent);
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => posts.map((p) => p.intent)).toEqual(["cancel"]);
    expect(posts[0]?.consent).toBeUndefined();
  });

  test("with no group that allows assistants, says who can change that, and only Cancel", async () => {
    const { posts } = await open({ ...consent, groups: [] });
    await found(() => document.querySelector("[data-no-groups]"));
    expect(document.querySelector("[data-connect-form]")).toBeNull();
    expect(document.querySelector("input[type=checkbox]")).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    await expect.poll(() => posts.map((p) => p.intent)).toEqual(["cancel"]);
  });

  test("an expired or tampered request says to start again", async () => {
    await open({ state: "invalid" });
    await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(document.querySelector("form")).toBeNull();
  });

  test("after Connect, names every group connected", async () => {
    // The server joins the names (connect.ts's joinedNames); the page shows what it gets.
    const both = { ...CONNECTED, groupName: "Edie's Family and Lee household" };
    await open(consent, () => ({ connected: both }));
    await userEvent.click(groupTick("Edie's Family (Grandma Edie)"));
    await userEvent.click(groupTick("Lee household (Uncle Lee)"));
    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await expect
      .element(page.getByRole("heading", { level: 1 }))
      .toHaveTextContent(connectedTitle(both.groupName));
  });

  test("after Connect, shows what was connected and three examples; Return goes back at once", async () => {
    await open(oneGroup, () => ({ connected: CONNECTED }));
    await userEvent.click(consentBox());
    await userEvent.click(connectButton());
    await expect
      .element(page.getByRole("heading", { level: 1 }))
      .toHaveTextContent(connectedTitle(CONNECTED.groupName));
    const examples = [...document.querySelectorAll("[data-connect-examples] li")].map((li) => li.textContent);
    expect(examples).toEqual(Object.values(connectPage.text.success.examples));
    expect(document.querySelector("[data-connect-form]")).toBeNull();
    await expect.element(page.getByRole("status")).toHaveTextContent(returningNote(CONNECTED.clientName));
    expect(go).not.toHaveBeenCalled();

    await userEvent.click(page.getByRole("button", { name: "Return to Claude" }));
    expect(go.mock.calls).toEqual([[CONNECTED.redirect]]);
    // The countdown gives way to a returning note.
    await expect
      .poll(() => page.getByRole("status").element().textContent)
      .not.toBe(returningNote(CONNECTED.clientName));
    await expect.element(page.getByRole("button", { name: "Return to Claude" })).toBeDisabled();
  });
});

// The empty state's groups: each group with the
// switch off, where a member who isn't an owner asks its owners.
const ASKED_AT = new Date(TEST_NOW - 86_400_000).toISOString();
const REQUESTED_AT = new Date(TEST_NOW).toISOString();
const offPage: ConnectPage = {
  ...consent,
  groups: [],
  offGroups: [
    { id: "g-1", name: "Edie's Family", recipientName: "Grandma Edie", role: "caretaker", askedAt: null },
    { id: "g-2", name: "Lee household", recipientName: "Uncle Lee", role: "viewer", askedAt: ASKED_AT },
    { id: "g-3", name: "Kim family", recipientName: null, role: "owner", askedAt: null },
  ],
};
const offRow = (id: string) => document.querySelector<HTMLElement>(`[data-off-group="${id}"]`);

describe("/connect with no group that allows assistants", () => {
  test("lists each group with the switch off: Ask for a member, Asked on after asking, a link for an owner", async () => {
    const calls = apiCalls();
    const api = calls.record({
      "connector.requestEnable": (input) => ({
        id: "req-1",
        groupId: (input as { groupId: string }).groupId,
        requestedAt: REQUESTED_AT,
        created: true,
      }),
    });
    const { posts } = await open(offPage, undefined, api);
    await expect
      .poll(() => offRow("g-1")?.querySelector("p")?.textContent)
      .toBe("Edie's Family (Grandma Edie)");
    const [viewerRow, ownerRow] = [await found(() => offRow("g-2")), await found(() => offRow("g-3"))];
    expect(ownerRow.querySelector("p")?.textContent).toBe("Kim family");

    // A viewer who asked yesterday: Asked on, no button.
    expect(viewerRow.querySelector("[data-asked-on]")?.textContent).toBe(askedOn(ASKED_AT));
    expect(viewerRow.querySelector("button")).toBeNull();
    // An owner: no button, a link to turn it on.
    expect(ownerRow.querySelector("button")).toBeNull();
    expect(ownerRow.querySelector("a")?.getAttribute("href")).toBe("/app/groups/g-3/settings/assistants");

    // Only one ask button, the caretaker's.
    const ask = page.getByRole("button", { name: ASK_OWNERS });
    expect(ask.elements()).toHaveLength(1);
    await userEvent.click(ask);
    await expect.poll(() => calls.of("connector.requestEnable")).toEqual([{ groupId: "g-1" }]);
    await expect
      .poll(() => offRow("g-1")?.querySelector("[data-asked-on]")?.textContent)
      .toBe(askedOn(REQUESTED_AT));
    expect(offRow("g-1")?.textContent).toContain(ASKED_NOTE);
    expect(page.getByRole("button", { name: ASK_OWNERS }).elements()).toHaveLength(0);
    // Cancel is still there, and nothing was posted.
    await expect.element(page.getByRole("button", { name: "Cancel" })).toBeVisible();
    expect(posts).toEqual([]);
  });
});

describe("/connect's ask, once someone else is signed in", () => {
  test("asks no owner as the next person, and doesn't say it did", async () => {
    const calls = apiCalls();
    await open(
      offPage,
      undefined,
      calls.record({
        "connector.requestEnable": () => ({ id: "req-1", requestedAt: REQUESTED_AT, created: true }),
      }),
    );
    const { refused } = switchSession();
    await userEvent.click(page.getByRole("button", { name: ASK_OWNERS }));
    await expect
      .element(getByCss(`[data-off-group="g-1"] [role="alert"]`))
      .toHaveTextContent(textOf(common)("errors.signedOut"));
    expect(refused).toEqual(["connector.requestEnable"]);
    expect(calls.of("connector.requestEnable")).toEqual([]);
    expect(offRow("g-1")?.querySelector("[data-asked-on]")).toBeNull();
  });
});

describe("ConnectSuccess's auto-return", () => {
  test("goes back to the assistant on its own after the delay, once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await render(<ConnectSuccess connected={CONNECTED} />);
      vi.advanceTimersByTime(CONNECT_RETURN_DELAY_MS - 1);
      expect(go).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(go.mock.calls).toEqual([[CONNECTED.redirect]]);
      vi.advanceTimersByTime(CONNECT_RETURN_DELAY_MS * 2);
      expect(go).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("/connect in Spanish", () => {
  // Only the public text, as /connect loads it: words from the app's would stay English.
  beforeEach(() => applyLanguage("es", ["public"]));
  afterEach(() => applyLanguage("en"));

  test("shows the Spanish consent and posts what English posts; a group that's off offers the ask in Spanish", async () => {
    const es = serverText("es");
    const consentEs = es.getFixedT("es", "consents");
    const pageEs = es.getFixedT("es", "connectPage");
    let shown: ConnectPage = oneGroup;
    const { posts } = await open(
      () => shown,
      () => {
        // The group was turned off meanwhile: the page comes back with it among the groups that are off.
        shown = { ...offPage, offGroups: offPage.offGroups.slice(0, 2) };
        return { error: "" };
      },
    );
    await expect.element(page.getByRole("heading", { level: 1 })).toHaveTextContent("Conectar Claude");
    expect(consentEs("connector")).not.toBe(CONNECTOR_CONSENT_TEXT);
    await userEvent.click(page.getByRole("checkbox", { name: consentEs("connector"), exact: true }));
    await userEvent.click(radio("Lectura y agregar registros"));
    await userEvent.click(page.getByRole("button", { name: "Conectar", exact: true }));
    await expect
      .poll(() => posts)
      .toEqual([
        {
          forUser: TEST_USER.id,
          groupId: [DEV_FAMILY.id],
          [`scope:${DEV_FAMILY.id}`]: "readWrite",
          consent: "on",
          intent: "connect",
        },
      ]);

    await expect.element(page.getByRole("button", { name: pageEs("ask.button"), exact: true })).toBeVisible();
    const asked = await found(() => offRow("g-2"));
    const day = formatDate(ASKED_AT, "longMonthDay", localTimeZone(), "es");
    expect(asked.querySelector("[data-asked-on]")?.textContent).toBe(pageEs("ask.asked", { date: day }));
    expect(asked.textContent).toContain(pageEs("ask.note"));
  });

  test("words the server's refusal in Spanish, the signed-in person's name in it", async () => {
    const es = serverText("es");
    const refused = es.getFixedT("es", "connectPage")("refused.otherUser", { name: "Kemi Okafor" });
    expect(refused).not.toBe(
      serverText("en").getFixedT("en", "connectPage")("refused.otherUser", { name: "Kemi Okafor" }),
    );
    await open(oneGroup, () => ({ refused: "otherUser", name: "Kemi Okafor" }));
    const consentEs = es.getFixedT("es", "consents")("connector");
    await userEvent.click(page.getByRole("checkbox", { name: consentEs, exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Conectar", exact: true }));
    await expect.element(page.getByRole("alert")).toHaveTextContent(refused);
  });
});
