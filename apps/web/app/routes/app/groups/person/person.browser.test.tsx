import type { DeviceRoute } from "../../../../../test/device";
import type { Fixture, GroupRole } from "../../../../../test/fixtures";

import { memberContactId, tagId, tagKey } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { createProviderDocument, planMemberContact } from "~/lib/providers/providers.sync";
import { tagRecord } from "~/lib/tags/tags.sync";
import { apiCalls } from "../../../../../test/api";
import { bandNames } from "../../../../../test/bands";
import { openDevice, renderWithDevice } from "../../../../../test/device";
import {
  at,
  contactShare,
  fx,
  hoursAgo,
  providerPlace,
  recipientDocument,
  tag,
  TEST_USER,
  todo,
} from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import {
  directory,
  FORM,
  GROUP,
  MERCY,
  PROVIDER_ROUTES,
  PROVIDERS_URL,
  providerUrl,
} from "../providers/providerWorld";
import * as person from "./route";

// A member's page on the test device: their role and what the group sees of
// them, the contact made for them at the first note or tag, a linked
// contact's page giving way to theirs with all that is linked to it, two
// contacts' notes, and who may edit what.

const ROUTES: DeviceRoute[] = [
  ...PROVIDER_ROUTES,
  { path: "/app/groups/:groupId/people/:userId", module: person },
];
const personUrl = (id: string) => `/app/groups/${GROUP}/people/${id}`;

const JORDAN = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a61", name: "Jordan Ellis" });
const MEMBERSHIP = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b61";
const jordan = (role: GroupRole) =>
  fx.member({ id: MEMBERSHIP, userId: JORDAN.id, role, relationship: "Daughter-in-law" });
const MOBILE = "(555) 010-6101";
const SHARE = contactShare({
  memberId: MEMBERSHIP,
  userId: JORDAN.id,
  phones: [{ label: "Mobile", number: MOBILE }],
});
const TAG = tag("Drives");
const OWN_ID = memberContactId(GROUP, JORDAN.id);
/** A doctor saved before they joined, and a second contact for the same person. */
const doctor = (memberUserId: string | null = JORDAN.id) =>
  fx.provider({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1d61",
    name: "Dr. J. Ellis",
    specialty: "Cardiology",
    memberUserId,
    createdAt: "2026-01-02 09:00:00.000Z",
    phones: [{ label: "Office", number: "(555) 010-6102" }],
  });
const DOCTOR = doctor();
const JORDY = fx.provider({
  type: "relative",
  name: "Jordy",
  memberUserId: JORDAN.id,
  createdAt: "2026-02-02 09:00:00.000Z",
});

type Options = {
  role?: GroupRole;
  theirs?: GroupRole;
  fixtures?: Fixture[];
  api?: Record<string, (input: unknown) => unknown>;
  connected?: boolean;
};
const open = (
  url: string,
  { role = "caretaker", theirs = "caretaker", fixtures = [], api, connected = true }: Options = {},
) =>
  renderWithDevice({
    route: ROUTES,
    url,
    role,
    connected,
    fixtures: [directory(), JORDAN, jordan(theirs), SHARE, ...fixtures],
    api: { "me.contactNotices": () => [], ...api },
  });

const detail = (name: string) =>
  document.querySelector<HTMLElement>(`main [data-detail="${name}"]`)?.innerText.replace(/\s+/g, " ").trim();
const notesOf = (id: string) =>
  document.querySelector<HTMLElement>(`main [data-person-notes="${id}"] .ProseMirror`);
const menuItems = () =>
  [...document.querySelectorAll("[role=menuitem]")].map((item) => item.textContent.trim());
const openMenu = async () => {
  await userEvent.click(page.getByRole("button", { name: "Actions for Jordan Ellis" }));
  await waitUntil(() => menuItems().length > 0, "the menu");
};
const heading = () => page.getByRole("heading", { level: 1, name: "Jordan Ellis" });
const editShown = () =>
  waitUntil(() => !!document.querySelector("main [data-edit-details]"), "the online controls");

describe("a member nobody saved", () => {
  test("shows their role, since when, what the group sees and their todos, and no empty bands; the first note makes their contact, once", async () => {
    const device = await open(personUrl(JORDAN.id), {
      fixtures: [todo({ title: "Bring the forms", assigneeId: JORDAN.id })],
    });
    await expect.element(heading()).toBeVisible();
    expect(document.querySelector("main header")?.textContent).toContain("Caretaker · Daughter-in-law");
    expect(detail("role")).toContain("Caretaker");
    expect(detail("since")).toContain("In this group since");
    expect(detail("phone")).toContain(MOBILE);
    expect(detail("savedAs")).toBeUndefined();
    await waitUntil(() => bandNames().length === 4, "the bands");
    expect(bandNames()).toEqual(["(header)", "Details", "Assigned to Jordan", "Notes"]);

    const contacts = () =>
      device.query("SELECT id, name, type FROM provider WHERE member_user_id = ?", [JORDAN.id]);
    expect(await contacts()).toEqual([]);
    await userEvent.click(await found(() => notesOf(OWN_ID)));
    await userEvent.keyboard("Has the spare key");
    await expect.poll(contacts).toEqual([{ id: OWN_ID, name: "Jordan Ellis", type: "person" }]);
    await expect
      .poll(() => device.query("SELECT id, provider_id FROM note_document WHERE id = ?", [OWN_ID]))
      .toEqual([{ id: OWN_ID, provider_id: OWN_ID }]);
    // The same editor, and the contact isn't something the group saved.
    expect(notesOf(OWN_ID)?.textContent).toContain("Has the spare key");
    expect(detail("savedAs")).toBeUndefined();
    await openMenu();
    expect(menuItems()).not.toContain("Edit saved details");
  });

  test("the first tag makes it too, and shows in the header; taking it off leaves none", async () => {
    const device = await open(personUrl(JORDAN.id));
    await expect.element(heading()).toBeVisible();
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
    const sheet = page.getByRole("dialog", { name: "Tags: Jordan Ellis" });
    await userEvent.fill(sheet.getByRole("searchbox"), "Drives");
    await userEvent.keyboard("{Enter}");
    const links = () => device.query("SELECT id FROM record_tag WHERE provider_id = ?", [OWN_ID]);
    await expect.poll(links).toHaveLength(1);
    await expect.poll(() => document.querySelector("main header")?.textContent).toContain("Drives");
    await userEvent.clear(sheet.getByRole("searchbox"));
    await userEvent.click(sheet.getByRole("checkbox", { name: "Drives" }));
    await expect.poll(links).toEqual([]);
  });

  test("a first note or tag that can't be written leaves no contact behind", async () => {
    const { db, query } = await openDevice({ fixtures: [directory(), JORDAN, jordan("caretaker"), TAG] });
    const refuseWrites = (table: string) =>
      db.powersync.execute(
        `CREATE TEMP TRIGGER refuse_${table} INSTEAD OF INSERT ON ${table} BEGIN SELECT RAISE(FAIL, 'full'); END`,
      );
    const plan = async () => {
      const owner = await planMemberContact(db, { groupId: GROUP, userId: JORDAN.id });
      if (!owner.ok) throw new Error(owner.error);
      return owner;
    };
    const contacts = () => query("SELECT id FROM provider WHERE id = ?", [OWN_ID]);
    await refuseWrites("note_document");
    await expect(createProviderDocument(db, OWN_ID, await plan())).rejects.toThrow();
    expect(await contacts()).toEqual([]);
    await refuseWrites("record_tag");
    await expect(
      tagRecord(db, tagId(GROUP, tagKey("Drives")), "provider", OWN_ID, await plan()),
    ).rejects.toThrow();
    expect(await contacts()).toEqual([]);
  });

  test("a contact of theirs deleted while they were away comes back at the next note", async () => {
    const device = await open(personUrl(JORDAN.id), {
      fixtures: [
        fx.provider({ id: OWN_ID, type: "person", name: "", memberUserId: JORDAN.id, deletedAt: at() }),
      ],
    });
    await userEvent.click(await found(() => notesOf(OWN_ID)));
    await userEvent.keyboard("Back again");
    await expect
      .poll(() => device.query("SELECT name, deleted_at FROM provider WHERE id = ?", [OWN_ID]))
      .toEqual([{ name: "Jordan Ellis", deleted_at: null }]);
  });

  test("a viewer reads it, with no controls", async () => {
    await open(personUrl(JORDAN.id), { role: "viewer" });
    await expect.element(heading()).toBeVisible();
    await expect.poll(() => notesOf(OWN_ID)?.getAttribute("contenteditable")).toBe("false");
    expect(document.querySelector("main [data-person-actions], main [data-edit-details]")).toBeNull();
  });

  test("someone who isn't a member has no page, only the way to the list", async () => {
    await open(personUrl("7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a99"));
    await expect.element(page.getByText("They aren't a member of this group.")).toBeVisible();
    expect(document.querySelector(`main a[href="${PROVIDERS_URL}"]`)).not.toBeNull();
    expect(document.querySelector("main .ProseMirror")).toBeNull();
  });
});

describe("a member the group saved", () => {
  test("a contact's address opens the member's page, with both contacts' notes, to-dos and entries, each once", async () => {
    const EVENT = fx.event({ title: "Echo results", occurredAt: hoursAgo(24) });
    const device = await open(providerUrl(JORDY.id), {
      fixtures: [
        DOCTOR,
        JORDY,
        providerPlace(DOCTOR.id, MERCY.id),
        EVENT,
        fx.link(EVENT.id, DOCTOR.id),
        fx.link(EVENT.id, JORDY.id),
        todo({ title: "Bring the forms", assigneeId: JORDAN.id }),
        todo({ title: "Read the echo", contactId: DOCTOR.id }),
        todo({ title: "Thank the office", providerId: JORDY.id }),
        fx.document({ ownerId: DOCTOR.id, subject: "provider", text: "Portal messages only." }),
        fx.document({ ownerId: JORDY.id, subject: "provider", text: "Has the spare key." }),
      ],
    });
    await expect.element(heading()).toBeVisible();
    expect(device.location()).toBe(personUrl(JORDAN.id));
    expect(detail("savedAs")).toContain("Dr. J. Ellis, Jordy");
    expect(detail("specialty")).toContain("Cardiology");
    await expect.poll(() => detail("places")).toContain("Mercy General Hospital");
    // What the group sees, not what the contact holds.
    expect(detail("phone")).not.toContain("6102");
    await waitUntil(() => bandNames().length === 7, "the bands");
    expect(bandNames()).toEqual([
      "(header)",
      "Details",
      "Assigned to Jordan",
      "Notes",
      "Notes on Jordy",
      "Todos",
      "Linked entries",
    ]);
    expect(notesOf(DOCTOR.id)?.textContent).toContain("Portal messages only.");
    expect(notesOf(JORDY.id)?.textContent).toContain("Has the spare key.");
    const textIn = (selector: string) => document.querySelector(`main ${selector}`)?.textContent ?? "";
    expect(textIn("[data-assigned-todos]")).toContain("Read the echo");
    expect(textIn("[data-assigned-todos]")).toContain("Bring the forms");
    expect(textIn("[data-linked-todos]")).toContain("Thank the office");
    expect(textIn("[data-linked-entries]").split("Echo results")).toHaveLength(2);
  });

  test("a second contact with a file and no notes shows it; one with neither shows nothing", async () => {
    const PLAIN = fx.provider({
      type: "friend",
      name: "J. from choir",
      memberUserId: JORDAN.id,
      createdAt: "2026-03-02 09:00:00.000Z",
    });
    await open(personUrl(JORDAN.id), {
      fixtures: [
        DOCTOR,
        JORDY,
        PLAIN,
        recipientDocument({ providerId: JORDY.id, kind: "other", name: "Key receipt" }),
      ],
    });
    await expect.element(heading()).toBeVisible();
    await waitUntil(() => bandNames().includes("Notes on Jordy"), "the file's band");
    expect(document.querySelector(`main [data-person-notes="${JORDY.id}"]`)?.textContent).toContain("Files");
    expect(bandNames()).not.toContain("Notes on J. from choir");
  });

  const RECEIPT = {
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c61",
    providerId: JORDY.id,
    kind: "other",
    name: "Key receipt",
  } as const;
  const jordyBand = () => document.querySelector(`main [data-person-notes="${JORDY.id}"]`)?.textContent ?? "";

  test("a second contact's only file, removed, is still there for an owner to bring back", async () => {
    const removed = recipientDocument({ ...RECEIPT, deletedAt: hoursAgo(1) });
    await open(personUrl(JORDAN.id), { role: "owner", fixtures: [DOCTOR, JORDY, removed] });
    await waitUntil(() => jordyBand().includes("Removed files"), "the removed file");
  });

  test("a note begun on a second contact stays when its only file goes", async () => {
    const device = await open(personUrl(JORDAN.id), {
      fixtures: [DOCTOR, JORDY, recipientDocument(RECEIPT)],
    });
    await userEvent.click(await found(() => notesOf(JORDY.id)));
    await userEvent.keyboard("Has the spare key");
    await expect
      .poll(() => device.query("SELECT id FROM note_document WHERE id = ?", [JORDY.id]))
      .toHaveLength(1);
    await device.sync(recipientDocument({ ...RECEIPT, deletedAt: hoursAgo(0) }));
    await expect
      .poll(() => device.query("SELECT id FROM recipient_document WHERE deleted_at IS NULL"))
      .toEqual([]);
    await device.settle();
    expect(notesOf(JORDY.id)?.textContent).toContain("Has the spare key");
  });

  test("their specialty is changed in a form without how to reach them, which stays as saved", async () => {
    const device = await open(personUrl(JORDAN.id), { fixtures: [DOCTOR] });
    await expect.element(heading()).toBeVisible();
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Edit saved details" }));
    await waitUntil(() => !!FORM(), "the form");
    const sheet = page.getByRole("dialog");
    for (const name of [/^Phone/, "Email", "Address"])
      expect(sheet.getByRole("textbox", { name }).elements()).toEqual([]);
    expect(sheet.getByRole("button", { name: "Delete" }).elements()).toEqual([]);
    await userEvent.fill(sheet.getByLabelText("Specialty"), "Electrophysiology");
    await userEvent.click(sheet.getByRole("button", { name: "Save", exact: true }));
    await expect.poll(() => detail("specialty")).toContain("Electrophysiology");
    expect(device.location()).toBe(personUrl(JORDAN.id));
    const rows = await device.query("SELECT phones FROM provider WHERE id = ?", [DOCTOR.id]);
    expect(JSON.stringify(rows)).toContain("(555) 010-6102");
  });

  test("a contact's page open while it's linked gives way to the member's", async () => {
    const device = await open(providerUrl(DOCTOR.id), { fixtures: [doctor(null)] });
    await expect.element(page.getByRole("heading", { level: 1, name: "Dr. J. Ellis" })).toBeVisible();
    await device.sync(DOCTOR);
    await expect.poll(() => device.location()).toBe(personUrl(JORDAN.id));
    await expect.element(heading()).toBeVisible();
  });
});

describe("who edits a member", () => {
  test("a caretaker edits a viewer's details", async () => {
    await open(personUrl(JORDAN.id), { theirs: "viewer" });
    await editShown();
    await openMenu();
    expect(menuItems()).toEqual(["Edit", "Manage tags"]);
    await userEvent.click(page.getByRole("menuitem", { name: "Edit", exact: true }));
    await expect.element(page.getByRole("dialog", { name: "Jordan Ellis's details" })).toBeVisible();
  });

  test("offline, nothing is changed of them but their notes and tags", async () => {
    await open(personUrl(JORDAN.id), { role: "owner", connected: false });
    await expect.element(heading()).toBeVisible();
    await openMenu();
    expect(menuItems()).toEqual(["Manage tags"]);
    expect(document.querySelector("main [data-edit-details]")).toBeNull();
  });

  test("a caretaker has no Edit on an admin", async () => {
    await open(personUrl(JORDAN.id), { theirs: "admin" });
    await expect.element(heading()).toBeVisible();
    await openMenu();
    expect(menuItems()).toEqual(["Manage tags"]);
    expect(document.querySelector("main [data-edit-details]")).toBeNull();
  });

  test("an owner removes them, and lands on the list", async () => {
    const calls = apiCalls();
    const push: { gone?: () => Promise<void> } = {};
    const device = await open(personUrl(JORDAN.id), {
      role: "owner",
      api: calls.record({
        "careGroup.removeMember": async () => {
          await push.gone?.();
          return {};
        },
      }),
    });
    push.gone = async () => {
      await device.unsync([{ table: "care_group_member", id: MEMBERSHIP }]);
    };
    await editShown();
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Remove", exact: true }));
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }));
    await expect.poll(() => device.location()).toBe(PROVIDERS_URL);
    expect(calls.of("careGroup.removeMember")).toEqual([{ groupId: GROUP, userId: JORDAN.id }]);
  });

  test("your own opens while what differs from your account is still asked", async () => {
    const asked = apiCalls();
    await open(personUrl(TEST_USER.id), {
      api: asked.record({ "me.contactNotices": () => new Promise<never>(() => {}) }),
    });
    await expect.poll(() => asked.of("me.contactNotices").length).toBe(1);
    await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("your own says where your account differs, under the detail, and leads to what this group sees", async () => {
    const account = [{ label: "Mobile", number: "(555) 010-3000" }];
    const group = [{ label: "Mobile", number: MOBILE }];
    await open(personUrl(TEST_USER.id), {
      fixtures: [
        contactShare({
          memberId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b62",
          userId: TEST_USER.id,
          phones: group,
        }),
      ],
      api: { "me.contactNotices": () => [{ field: "phones", group, account }] },
    });
    await expect.poll(() => detail("phone")).toContain("Your account has (555) 010-3000");
    await expect
      .element(page.getByRole("link", { name: "Choose what this group sees" }))
      .toHaveAttribute("href", "/app/settings/contact");
  });
});
