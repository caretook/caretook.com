import type { DeviceRoute } from "../../../../../test/device";

import { common, settings } from "@caretook/data/i18n";
import { ORPCError } from "@orpc/client";
import { describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "../layout/route";
import * as accountTabs from "../accountTabs/route";
import * as contact from "./route";
import { sessionOf, switchableUser, switchSession } from "../account/sessionWorld";
import { apiCalls, refusal } from "../../../../../test/api";
import { offered } from "../../../../../test/locators";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { feltBy } from "~/lib/core/savedTap";
import { PHONE_LABELS } from "~/lib/providers/contactActions";

// Account > Contact (profiles-contacts.mjs's steps on the page): its
// own subpage, the privacy line, a refused email shown on its field, what a
// save sends, and offline. The server's rules (the sign-in email never
// returned, what each group sees) are profiles.int.test.ts's;
// what a co-member's device shows is memberSharing.browser.test.tsx.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [
      {
        path: "/app/settings",
        id: "account-tabs",
        module: accountTabs,
        children: [{ path: "/app/settings/contact", module: contact }],
      },
    ],
  },
];
const URL = "/app/settings/contact";

const EMPTY = { phones: [], contactEmail: null, address: null, agreed: false };
const PHONE = "(555) 010-1942";
const ADDRESS = "7 Check Lane";

/** Each answer in turn, the last one again after that. */
const inTurn = (...answers: unknown[]) => {
  let next = 0;
  return () => answers[Math.min(next++, answers.length - 1)];
};

const open = (api?: Record<string, (input: unknown) => unknown>) =>
  renderWithDevice({ route: ROUTES, url: URL, api });

const phoneNumber = () => page.getByRole("textbox", { name: "Phone 1 number" });
const phoneLabel = () => page.getByRole("combobox", { name: "Phone 1 label" });
const emailBox = () => page.getByRole("textbox", { name: "Contact email" });
const addressBox = () => page.getByRole("textbox", { name: "Address" });
const save = () => page.getByRole("button", { name: "Save" });

test("its own subpage, saying the sign-in email stays private (the frame is settingsFrame.browser.test.tsx's)", async () => {
  await open({ "me.contact": () => EMPTY });
  await expect.element(page.getByRole("region", { name: "Contact", exact: true })).toBeVisible();
  await expect.element(page.getByText(TEST_USER.email, { exact: false })).toBeVisible();
  expect((emailBox().element() as HTMLInputElement).getAttribute("aria-describedby")).toBeTruthy();
});

describe("saving", () => {
  test("a phone and an address are sent as typed, and it says Saved", async () => {
    const calls = apiCalls();
    await open(calls.record({ "me.contact": () => EMPTY, "me.updateContact": () => ({}) }));
    await expect.element(phoneNumber()).toBeVisible();
    await userEvent.click(phoneLabel());
    await expect.poll(offered).toEqual(PHONE_LABELS);
    await userEvent.fill(phoneLabel(), "mobile");
    await userEvent.keyboard("{Escape}");
    await userEvent.fill(phoneNumber(), PHONE);
    await userEvent.fill(addressBox(), ADDRESS);
    await userEvent.click(save());
    await expect.element(page.getByRole("status")).toBeVisible();
    expect(calls.of("me.updateContact")).toEqual([
      { phones: [{ label: "Mobile", number: PHONE }], contactEmail: "", address: ADDRESS },
    ]);
  });

  test("a changed save is felt once, though what loads back remounts the form; a refused one isn't", async () => {
    let buzzes = 0;
    feltBy(() => (buzzes += 1));
    onTestFinished(() => feltBy(() => undefined));
    let stored = EMPTY as object;
    let refused = true;
    await open({
      "me.contact": () => stored,
      "me.updateContact": () => {
        if (refused) throw new TypeError("offline");
        stored = { ...EMPTY, address: ADDRESS };
        return {};
      },
    });
    await userEvent.fill(addressBox(), ADDRESS);
    await userEvent.click(save());
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(buzzes).toBe(0);
    refused = false;
    const before = addressBox().element();
    await userEvent.click(save());
    await expect.poll(() => before.isConnected).toBe(false);
    await expect.element(addressBox()).toHaveValue(ADDRESS);
    expect(buzzes).toBe(1);
  });

  test("the saved details fill the form", async () => {
    await open({
      "me.contact": () => ({
        phones: [{ label: "Home", number: PHONE }],
        contactEmail: "alex@example.org",
        address: ADDRESS,
      }),
    });
    await expect.element(phoneNumber()).toHaveValue(PHONE);
    await expect.element(phoneLabel()).toHaveValue("Home");
    await expect.element(emailBox()).toHaveValue("alex@example.org");
    await expect.element(addressBox()).toHaveValue(ADDRESS);
  });

  test("a bad email shows the server's error on its field, and says to check them", async () => {
    await open({
      "me.contact": () => EMPTY,
      "me.updateContact": () => {
        throw new ORPCError("BAD_REQUEST", {
          message: "Check the details",
          data: { issues: [{ path: ["contactEmail"], message: "Enter an email address" }] },
        });
      },
    });
    await expect.element(phoneNumber()).toBeVisible();
    await userEvent.fill(phoneNumber(), PHONE);
    await userEvent.fill(emailBox(), "not-an-email");
    await userEvent.click(save());
    await expect.element(emailBox()).toHaveAttribute("aria-invalid", "true");
    await expect.element(page.getByText("Enter an email address")).toBeVisible();
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(page.getByRole("status").elements()).toHaveLength(0);
  });
});

describe("what the device remembers", () => {
  const KEY = `caretook:settings:${TEST_USER.id}`;
  const PENDING = `caretook:settings-pending:${TEST_USER.id}`;
  const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "{}") as { hasContactDetails?: boolean };

  test.each([
    // Every kind at once: none of them may reach the device's storage.
    [
      "a phone, an email and an address",
      false,
      true,
      { phones: [{ label: "Mobile", number: PHONE }], contactEmail: "alex@example.org", address: ADDRESS },
    ],
    ["nothing", true, false, EMPTY],
  ])("a save leaving %s sets only whether you have any (from %s to %s)", async (_, before, after, saved) => {
    localStorage.setItem(KEY, JSON.stringify({ hasContactDetails: before }));
    await open({
      "me.contact": () => EMPTY,
      "me.updateContact": () => ({ ...saved, hasContactDetails: after }),
    });
    await userEvent.click(save());
    await expect.poll(() => stored().hasContactDetails).toBe(after);
    expect(localStorage.getItem(PENDING)).toBeNull();
    for (const value of [PHONE, "alex@example.org", ADDRESS])
      expect(JSON.stringify(localStorage)).not.toContain(value);
  });

  test("an older server's answer, which doesn't say, changes nothing", async () => {
    localStorage.setItem(KEY, JSON.stringify({ hasContactDetails: false }));
    await open({ "me.contact": () => EMPTY, "me.updateContact": () => EMPTY });
    await userEvent.click(save());
    await expect.element(page.getByRole("status")).toBeVisible();
    expect(stored().hasContactDetails).toBe(false);
  });

  test("a refused save changes nothing", async () => {
    localStorage.setItem(KEY, JSON.stringify({ hasContactDetails: false }));
    await open({
      "me.contact": () => EMPTY,
      "me.updateContact": () => {
        throw new ORPCError("BAD_REQUEST", { message: "Check the details" });
      },
    });
    await userEvent.click(save());
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(stored().hasContactDetails).toBe(false);
  });
});

describe("what each group sees", () => {
  const OTHER = fx.group({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02", name: "Zelda's group" });
  const MINE = "2b0c4d6e-1a3f-4c5b-9d7e-00000000c0de";
  const THERE = "2b0c4d6e-1a3f-4c5b-9d7e-00000000c0df";
  const mine = (sharedFields: string[]) =>
    fx.member({ id: MINE, userId: TEST_USER.id, role: "viewer", sharedFields: JSON.stringify(sharedFields) });
  const there = fx.member({ id: THERE, userId: TEST_USER.id, role: "viewer", groupId: OTHER.id });
  const inGroup = (groupId: string) => page.getByCss(`[data-group-sharing="${groupId}"]`);
  const tick = (name: string, groupId: string = TEST_GROUP.id) =>
    inGroup(groupId).getByRole("checkbox", { name });
  const SAVED = { ...EMPTY, phones: [{ label: "Home", number: PHONE }], address: ADDRESS };
  const openTicks = (api?: Record<string, (input: unknown) => unknown>) =>
    renderWithDevice({
      route: ROUTES,
      url: URL,
      api,
      role: null,
      fixtures: [OTHER, mine(["address"]), there],
    });

  test("each tick is saved as it's made, the whole choice for that group alone, in the order made", async () => {
    const calls = apiCalls();
    const device = await openTicks(
      calls.record({ "me.contact": () => SAVED, "careGroup.setSharedDetails": () => ({}) }),
    );
    await expect.element(tick("Address")).toBeChecked();
    await expect.element(tick("Address", OTHER.id)).not.toBeChecked();
    await userEvent.click(tick("Phone numbers"));
    await userEvent.click(tick("Address"));
    await expect
      .poll(() => calls.of("careGroup.setSharedDetails"))
      .toEqual([
        { groupId: TEST_GROUP.id, fields: ["phones", "address"] },
        { groupId: TEST_GROUP.id, fields: ["phones"] },
      ]);
    await expect.element(inGroup(TEST_GROUP.id).getByRole("status")).toBeVisible();
    await device.sync(mine(["phones"]));
    await device.settle();
    await expect.element(tick("Phone numbers")).toBeChecked();
    await expect.element(tick("Address")).not.toBeChecked();
    await expect.element(tick("Phone numbers", OTHER.id)).not.toBeChecked();
    // A change on another device shows here.
    await device.sync(mine([]));
    await expect.element(tick("Phone numbers")).not.toBeChecked();
  });

  test("a detail the account lacks says so, and can be ticked", async () => {
    await openTicks({ "me.contact": () => SAVED, "careGroup.setSharedDetails": () => ({}) });
    await expect
      .element(tick("Contact email"))
      .toHaveAccessibleDescription(settings.text.contact.groups.none);
    await userEvent.click(tick("Contact email"));
    await expect.element(tick("Contact email")).toBeChecked();
  });

  test("a tick that isn't saved goes back, and says why", async () => {
    await openTicks({
      "me.contact": () => SAVED,
      "careGroup.setSharedDetails": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await userEvent.click(tick("Phone numbers"));
    await expect.element(inGroup(TEST_GROUP.id).getByRole("alert")).toBeVisible();
    await expect.element(tick("Phone numbers")).not.toBeChecked();
  });

  test("offline they read and can't be changed", async () => {
    await openTicks();
    await expect.element(tick("Address")).toBeChecked();
    await expect.element(tick("Phone numbers")).toBeDisabled();
  });
});

describe("offline", () => {
  test("it says it needs a connection, and offers no form", async () => {
    await open();
    await expect.element(page.getByCss("[data-needs-connection]")).toBeVisible();
    expect(document.querySelector("[data-contact-form]")).toBeNull();
  });

  test("a save that loses the connection says so", async () => {
    let online = true;
    await open({
      "me.contact": () => EMPTY,
      "me.updateContact": () => {
        online = false;
        throw new TypeError("Failed to fetch");
      },
    });
    await expect.element(phoneNumber()).toBeVisible();
    await userEvent.fill(phoneNumber(), PHONE);
    await userEvent.click(save());
    await expect.element(page.getByRole("alert").filter({ hasText: "connection" })).toBeVisible();
    expect(online).toBe(false);
  });
});

describe("the session gone, or someone else's", () => {
  const SIGN_IN: DeviceRoute = { path: "/sign-in", module: { default: () => <p>Sign in</p> } };
  const signedOut = () => refusal("permissions:unauthenticated");

  /** The page on a wide screen, in its frame, with a user a later load may find changed. */
  const openWide = async (api: Record<string, (input: unknown) => unknown>) => {
    const calls = apiCalls();
    const { user, learn } = switchableUser();
    const device = await renderWithDevice({
      route: [...ROUTES, SIGN_IN],
      url: URL,
      api: calls.record(api),
      user,
      width: 1024,
      frame: true,
    });
    await expect.element(phoneNumber()).toBeVisible();
    return { device, calls, learn };
  };
  const openAgain = () => userEvent.click(page.getByCss("main a[href$='/contact']"));
  const THEIRS = { phones: [], contactEmail: "kemi@example.org", address: "9 Other Street" };

  // Their session is there in the cookie; this tab may have learned of it (a background check) or not.
  test.each([false, true])(
    "a save is never made as them, and what was typed stays (this tab has learned of them: %s)",
    async (learned) => {
      const { device, calls, learn } = await openWide({
        "me.contact": inTurn(EMPTY, THEIRS),
        "me.updateContact": () => ({}),
      });
      await userEvent.fill(phoneNumber(), PHONE);
      await userEvent.fill(addressBox(), ADDRESS);
      const { refused } = switchSession();
      if (learned) learn();
      await userEvent.click(save());
      await expect.element(page.getByRole("alert")).toHaveTextContent(common.text.errors.signedOut);
      expect(refused).toContain("me.updateContact");
      expect(calls.of("me.updateContact")).toEqual([]);
      expect(page.getByRole("status").filter({ hasText: settings.text.saved.done }).elements()).toEqual([]);
      await device.settle();
      await expect.element(phoneNumber()).toHaveValue(PHONE);
      await expect.element(addressBox()).toHaveValue(ADDRESS);
      await expect.element(emailBox()).toHaveValue("");
      expect(calls.of("me.contact")).toHaveLength(1);
      expect(device.location()).toBe(URL);
    },
  );

  test("their details aren't read: the load goes to sign-in, which asks who's signed in", async () => {
    const { device, calls } = await openWide({ "me.contact": inTurn(EMPTY, THEIRS) });
    const { refused } = switchSession();
    await openAgain();
    await expect.poll(() => device.location()).toContain("/sign-in");
    expect(refused).toContain("me.contact");
    expect(calls.of("me.contact")).toHaveLength(1);
  });

  test("once a load learns of them, what was typed before isn't in their form", async () => {
    const { calls, learn } = await openWide({ "me.contact": () => EMPTY });
    await userEvent.fill(addressBox(), ADDRESS);
    switchSession();
    learn();
    await openAgain();
    await expect.poll(() => calls.of("me.contact").length).toBe(2);
    await expect.element(addressBox()).toHaveValue("");
  });

  test.each([
    ["nobody's", () => null],
    ["theirs still", () => sessionOf(TEST_USER)],
  ])("a save refused with the session %s loads again, and goes to sign-in", async (_whose, session) => {
    let ended = false;
    const { device } = await openWide({
      "me.contact": () => (ended ? signedOut() : EMPTY),
      "me.updateContact": signedOut,
      "/api/auth/get-session": session,
    });
    ended = true;
    await userEvent.click(save());
    await expect.poll(() => device.location()).toContain("/sign-in");
  });
});
