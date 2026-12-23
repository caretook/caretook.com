import type { DeviceRoute } from "../../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../../test/fixtures";

import { ORPCError } from "@orpc/client";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as contactSettings from "../../../settings/contact/route";
import * as settingsLayout from "../../../settings/layout/route";
import * as groupSettingsLayout from "../layout/route";
import { chooseFor, memberSheet as sheet, saveMember as save } from "./memberMenu";
import * as members from "./route";
import { apiCalls, refusal } from "../../../../../../test/api";
import { renderWithDevice } from "../../../../../../test/device";
import { contactShare, fx, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";

// Members' contact details on the Members page: who may edit a member's for
// this group and what a save sends, the notice on your own card, and what the
// group sees showing as call and text links, never a sign-in email. The
// co-member's device is the test device here, with the share rows arriving by
// `sync` and leaving by `unsync`; the stream's own rule (a member who leaves
// takes their share off the group's devices) is app-shell.mjs's.

const BASE = "/app/groups/:groupId/settings";
const ROUTES: DeviceRoute[] = [
  { path: BASE, module: groupSettingsLayout, children: [{ path: `${BASE}/members`, module: members }] },
  {
    path: "/app/settings",
    module: settingsLayout,
    children: [{ path: "/app/settings/contact", module: contactSettings }],
  },
];
const MEMBERS = `/app/groups/${TEST_GROUP.id}/settings/members`;

const CT = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a21", name: "Dev Caretaker" });
const CT_MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b21";
const ctMember = (v: Partial<Parameters<typeof fx.member>[0]> = {}) =>
  fx.member({ id: CT_MEMBERSHIP, userId: CT.id, role: "caretaker", ...v });
const PHONE = "(555) 010-1942";
const PHONE_2 = "(555) 010-1842";
const ADDRESS = "7 Check Lane";
const RELATIONSHIP = "Aide, Sunrise";

const ONLINE = {
  "careGroup.recipient": () => ({ id: "r", name: "June Moreno", preferredName: "Grandma June" }),
  "invite.listForGroup": () => [],
  "invite.listLinks": () => [],
  "joinRequest.list": () => [],
  "me.contactNotices": () => [],
};

/** The device, with the co-member in the group (`shared`: and what they share). */
const open = (
  api?: Record<string, (input: unknown) => unknown>,
  shared?: Fixture[],
  role: GroupRole = "caretaker",
) =>
  renderWithDevice({
    route: ROUTES,
    url: MEMBERS,
    role,
    fixtures: [CT, shared ?? ctMember()],
    api: api && { ...ONLINE, ...api },
  });

const rowOf = (userId: string) => document.querySelector<HTMLElement>(`main li[data-member="${userId}"]`);
const text = (userId: string) => rowOf(userId)?.textContent ?? "";
const ready = () => expect.poll(() => document.querySelectorAll("main li[data-member]").length).toBe(2);
const menuIn = (userId: string) => rowOf(userId)?.querySelector("[data-member-menu]") ?? null;
const relationship = () => sheet().getByRole("textbox", { name: /^How / });
/** The co-member shares their phone, and says how they're related. */
const sharedPhone = [
  ctMember({ relationship: RELATIONSHIP }),
  contactShare({
    memberId: CT_MEMBERSHIP,
    userId: CT.id,
    phones: [{ label: "Mobile", number: PHONE }],
  }),
];

describe("editing a member's details for the group", () => {
  test("an owner edits another member's: the group's own values fill it, and only what changed is sent; the card shows it, and the sheet closes", async () => {
    const calls = apiCalls();
    const push: { sync?: (...rows: Fixture[]) => Promise<void> } = {};
    const own = { contactPhones: JSON.stringify([{ label: "Mobile", number: PHONE }]) };
    const device = await open(
      calls.record({
        "careGroup.updateMemberDetails": async () => {
          const phones = [{ label: "Mobile", number: PHONE_2 }];
          await push.sync?.(
            ctMember({ relationship: RELATIONSHIP, contactPhones: JSON.stringify(phones) }),
            contactShare({ memberId: CT_MEMBERSHIP, userId: CT.id, phones }),
          );
          const seen = { phones, email: null, address: null };
          return { userId: CT.id, relationship: RELATIONSHIP, ...seen, share: seen };
        },
      }),
      [
        ctMember({ relationship: RELATIONSHIP, ...own }),
        // The group sees the account's address too: it isn't the group's, so it isn't in the form.
        contactShare({
          memberId: CT_MEMBERSHIP,
          userId: CT.id,
          phones: [{ label: "Mobile", number: PHONE }],
          address: ADDRESS,
        }),
      ],
      "owner",
    );
    push.sync = (...rows) => device.sync(rows);
    await ready();
    // The name opens their page.
    expect(rowOf(CT.id)?.querySelector("[data-member-link]")?.getAttribute("href")).toBe(
      `/app/groups/${TEST_GROUP.id}/people/${CT.id}`,
    );
    await chooseFor("Dev Caretaker", "Edit");
    await expect.element(relationship()).toHaveValue(RELATIONSHIP);
    const number = sheet().getByRole("textbox", { name: "Phone 1 number" });
    await expect.element(number).toHaveValue(PHONE);
    await expect.element(sheet().getByRole("textbox", { name: "Address" })).toHaveValue("");
    await userEvent.fill(number, PHONE_2);
    await save();
    await expect.element(sheet()).not.toBeInTheDocument();
    expect(calls.of("careGroup.updateMemberDetails")).toEqual([
      { groupId: TEST_GROUP.id, userId: CT.id, phones: [{ label: "Mobile", number: PHONE_2 }] },
    ]);
    await expect.poll(() => text(CT.id)).toContain(PHONE_2);
  });

  test("a phone that comes from the saved contact fills the sheet, and clearing it saves as none", async () => {
    const calls = apiCalls();
    const contact = (phones: { label: string; number: string }[]) =>
      fx.provider({
        id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c21",
        type: "friend",
        name: "Dee W.",
        phones,
        memberUserId: CT.id,
      });
    const push: { cleared?: () => Promise<void> } = {};
    const saved = [{ label: "Mobile", number: PHONE }];
    const device = await open(
      calls.record({
        "careGroup.updateMemberDetails": async () => {
          await push.cleared?.();
          return { userId: CT.id, relationship: null, phones: null, email: null, address: null, share: null };
        },
      }),
      [ctMember(), contact(saved), contactShare({ memberId: CT_MEMBERSHIP, userId: CT.id, phones: saved })],
      "owner",
    );
    push.cleared = async () => {
      await device.sync([contact([])]);
      await device.unsync([{ table: "member_contact_share", id: CT_MEMBERSHIP }]);
    };
    await ready();
    await chooseFor("Dev Caretaker", "Edit");
    const number = sheet().getByRole("textbox", { name: "Phone 1 number" });
    await expect.element(number).toHaveValue(PHONE);
    await sheet().getByRole("button", { name: "Remove phone 1" }).click();
    await save();
    await expect.element(sheet()).not.toBeInTheDocument();
    expect(calls.of("careGroup.updateMemberDetails")).toEqual([
      { groupId: TEST_GROUP.id, userId: CT.id, phones: [] },
    ]);
  });

  test("a viewer edits only their own", async () => {
    const calls = apiCalls();
    await open(
      calls.record({
        "careGroup.updateMemberDetails": () => refusal("memberSharingService:notAllowed"),
      }),
      undefined,
      "viewer",
    );
    await ready();
    await expect.poll(() => menuIn(TEST_USER.id)).not.toBeNull();
    expect(menuIn(CT.id)).toBeNull();
    await chooseFor(TEST_USER.name, "Edit");
    await userEvent.fill(relationship(), "Daughter");
    await save();
    // A refusal says so in the sheet, with what was typed kept.
    await expect.element(sheet().getByRole("alert")).toBeVisible();
    await expect.element(relationship()).toHaveValue("Daughter");
    expect(calls.of("careGroup.updateMemberDetails")).toEqual([
      { groupId: TEST_GROUP.id, userId: TEST_USER.id, relationship: "Daughter" },
    ]);
  });

  test("a refused number is marked on its own row", async () => {
    await open({
      "careGroup.updateMemberDetails": () => {
        throw new ORPCError("BAD_REQUEST", {
          message: "Check the details",
          data: { issues: [{ path: ["phones", 0, "number"], message: "Enter a phone number" }] },
        });
      },
    });
    await ready();
    await chooseFor(TEST_USER.name, "Edit");
    const number = sheet().getByRole("textbox", { name: "Phone 1 number" });
    await userEvent.fill(number, "call me");
    await save();
    await expect.element(number).toHaveAttribute("aria-invalid", "true");
  });
});

describe("a detail someone else set that differs from your account's", () => {
  const PHONES = [{ label: "Mobile", number: PHONE }];
  const DIFFERENCES = [
    { field: "phones", group: PHONES, account: [{ label: "Mobile", number: PHONE_2 }] },
    { field: "address", group: ADDRESS, account: "9 Other Street" },
  ];

  test.each([
    ["Use my account's here", "account"],
    ["Copy to my account", "copy"],
    ["Leave it", "leave"],
  ])("%s answers for that detail, with the group's value, and its line goes", async (name, choice) => {
    const calls = apiCalls();
    let left = DIFFERENCES;
    await open(
      calls.record({
        "me.contactNotices": () => left,
        "me.answerContactNotice": () => {
          left = left.slice(1);
          return { answered: true, notices: left };
        },
      }),
    );
    const phones = page.getByCss('[data-contact-notice="phones"]');
    await expect.element(phones.filter({ hasText: PHONE_2 })).toBeVisible();
    expect(rowOf(TEST_USER.id)?.querySelectorAll("[data-contact-notice]")).toHaveLength(2);
    expect(rowOf(CT.id)?.querySelector("[data-contact-notice]")).toBeNull();
    await userEvent.click(phones.getByRole("button"));
    await userEvent.click(page.getByRole("menuitem", { name }));
    await expect.element(phones).not.toBeInTheDocument();
    await expect.element(page.getByCss('[data-contact-notice="address"]')).toBeVisible();
    expect(calls.of("me.answerContactNotice")).toEqual([
      { groupId: TEST_GROUP.id, field: "phones", choice, groupValue: PHONES },
    ]);
  });

  test("an answer to a value that changed meanwhile is refused, and the new value shows", async () => {
    let now = PHONE_2;
    await open({
      "me.contactNotices": () => [{ ...DIFFERENCES[0], account: [{ label: "", number: now }] }],
      "me.answerContactNotice": () => {
        now = "(555) 010-1777";
        return { answered: false, notices: [] };
      },
    });
    const phones = page.getByCss('[data-contact-notice="phones"]');
    await userEvent.click(phones.getByRole("button"));
    await userEvent.click(page.getByRole("menuitem", { name: "Leave it" }));
    await expect.element(page.getByRole("alert")).toBeVisible();
    await expect.element(phones.filter({ hasText: "(555) 010-1777" })).toBeVisible();
  });

  test("the page is whole when they can't be read", async () => {
    await open({ "me.contactNotices": () => refusal("permissions:unauthorized") });
    await ready();
    expect(document.querySelector("[data-contact-notice]")).toBeNull();
  });
});

describe("what the group sees of a co-member", () => {
  test("their phone (call and text) and relationship; never what the group doesn't see, nor anyone's sign-in email; a changed number follows the sync, without a reload", async () => {
    const device = await open({}, sharedPhone);
    await ready();
    const row = rowOf(CT.id)!;
    expect(row.querySelector("[data-member-relationship]")?.textContent?.trim()).toBe(RELATIONSHIP);
    const call = row.querySelector<HTMLAnchorElement>('a[data-action="call"]')!;
    expect(call.getAttribute("href")).toBe("tel:5550101942");
    expect(call.textContent).toContain("Call Dev Caretaker, mobile:");
    const textLink = row.querySelector('a[data-action="text"]')!;
    expect(textLink.getAttribute("href")).toBe("sms:5550101942");
    expect(textLink.getAttribute("aria-label")).toBe("Text Dev Caretaker, mobile");
    expect([...row.querySelectorAll<HTMLElement>("[data-shared]")].map((li) => li.dataset.shared)).toEqual([
      "phones",
    ]);
    expect(text(CT.id)).not.toContain(ADDRESS);
    expect((await found(() => document.querySelector("main"))).textContent).not.toMatch(/@example\.com/);

    await expect.poll(() => text(CT.id)).toContain(PHONE);
    await device.sync(
      contactShare({
        memberId: CT_MEMBERSHIP,
        userId: CT.id,
        phones: [{ label: "Mobile", number: PHONE_2 }],
      }),
    );
    await device.settle();
    expect(text(CT.id)).toContain(PHONE_2);
    expect(text(CT.id)).not.toContain(PHONE);
  });

  test("offline they still read, with nothing to edit", async () => {
    await open(undefined, sharedPhone);
    await ready();
    expect(text(CT.id)).toContain(PHONE);
    expect(text(CT.id)).toContain(RELATIONSHIP);
    expect(document.querySelector("[data-member-menu]")).toBeNull();
    expect(document.querySelector("[data-needs-connection]")).not.toBeNull();
  });

  test("a phone the group no longer sees leaves the row after sync; the relationship stays", async () => {
    const device = await open({}, sharedPhone);
    await ready();
    await expect.poll(() => text(CT.id)).toContain(PHONE);
    await device.sync([
      ctMember({ relationship: RELATIONSHIP }),
      contactShare({ memberId: CT_MEMBERSHIP, userId: CT.id, phones: [] }),
    ]);
    await device.settle();
    expect((await found(() => rowOf(CT.id))).querySelector("[data-member-contact]")).toBeNull();
    expect(text(CT.id)).toContain(RELATIONSHIP);
  });

  test("when they leave, the member and their shared details leave the device", async () => {
    const device = await open({}, sharedPhone);
    await ready();
    await expect.poll(() => text(CT.id)).toContain(PHONE);
    await device.unsync([
      { table: "member_contact_share", id: CT_MEMBERSHIP },
      { table: "care_group_member", id: CT_MEMBERSHIP },
    ]);
    await device.settle();
    expect(rowOf(CT.id)).toBeNull();
    expect(await device.query("SELECT 1 FROM member_contact_share WHERE user_id = ?", [CT.id])).toHaveLength(
      0,
    );
  });
});
