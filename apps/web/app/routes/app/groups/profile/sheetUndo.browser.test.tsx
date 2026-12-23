import { common, frame } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { DETAILS, JUNE, NORA_ID, openProfile, PROFILE_URL, rowsFor, SAM, sheetUrl } from "./profileWorld";

// The shared edit Undo (`recordEdit`) on the recipient's online sheets
// (Basics, Note, Daily routine, Contact, Emergency contacts; a plan's is in
// insurance.browser.test.tsx): a save shows "Saved:
// <her name>" with Undo, listed in Recent actions, and Undo sends back only
// the fields that save changed, at their old values, through the sheet's own
// save. A sheet's stored values and what its form sends back differ in shape
// (phones, the list): a save left as it opened must still compare equal,
// or every save would offer a no-op Undo. Every name is made up.

const UNDO = common.text.kit.undo;
const SAVED = frame.text.saved.replace("{{name}}", TEST_RECIPIENT.preferredName);
const toast = () => page.getByRole("alertdialog", { name: SAVED });
const undo = () => toast().getByRole("button", { name: UNDO, exact: true });
const labels = () => recentActions(TEST_GROUP.id).map((a) => a.label);
const sheet = () => document.querySelector("[role=dialog]");
const field = (name: string) => getByCss(`[role=dialog] [name="${name}"]`);

type Device = Awaited<ReturnType<typeof openProfile>>;

/**
 * Save the open sheet and wait for it to close: its toast offers Undo, and
 * Recent actions lists it. Undone after `meanwhile`, what someone else does.
 */
const saveAndUndo = async (device: Device, meanwhile?: () => Promise<unknown>) => {
  await userEvent.click(page.getByRole("button", { name: "Save" }));
  await expect.poll(device.location).toBe(PROFILE_URL);
  await expect.poll(sheet).toBeNull();
  await expect.element(undo()).toBeVisible();
  expect(labels()).toEqual([SAVED]);
  await meanwhile?.();
  const before = device.calls.calls.length;
  await userEvent.click(undo());
  return () => device.calls.calls.slice(before);
};

/** One value from the device's copy: the page shows the Undo once it has synced back. */
const local = async (device: Device, sql: string) =>
  Object.values((await device.query<Record<string, unknown>>(sql))[0] ?? {})[0];

/** Save the sheet as it opened: nothing changed, so nothing is recorded; then open it again from its Edit link. */
const saveUnchangedThenReopen = async (device: Device, link: string, sheetName: string | RegExp) => {
  await userEvent.click(page.getByRole("button", { name: "Save" }));
  await expect.poll(device.location).toBe(PROFILE_URL);
  await expect.poll(sheet).toBeNull();
  await device.settle();
  expect(labels()).toEqual([]);
  await userEvent.click(page.getByRole("link", { name: link }));
  await expect.element(page.getByRole("dialog", { name: sheetName })).toBeVisible();
};

/** Open another sheet from the profile page's Edit link. */
const openSheet = async (link: string, sheetName: string) => {
  await userEvent.click(page.getByRole("link", { name: link }));
  await expect.element(page.getByRole("dialog", { name: sheetName })).toBeVisible();
};

afterEach(() => clearRecentActions());

describe("Undo after a profile sheet's save", () => {
  test("a save that changes nothing records nothing, and Undo puts back only what the save changed: Basics' fields; the note; the routine; Contact's old email, leaving the phones; Emergency contacts' order and primary contact", async () => {
    const device = await openProfile({ url: sheetUrl("basics") });
    await saveUnchangedThenReopen(device, "Edit profile", "Edit profile");
    await userEvent.fill(page.getByRole("textbox", { name: "Pronouns" }), "they/them");
    await userEvent.fill(page.getByRole("textbox", { name: "Primary language" }), "Spanish");
    const undone = await saveAndUndo(device);

    await expect
      .poll(() => undone().map((c) => c.input))
      .toEqual([{ groupId: TEST_GROUP.id, pronouns: JUNE.pronouns, primaryLanguage: JUNE.primaryLanguage }]);
    await expect.poll(() => device.server.recipient).toMatchObject(JUNE);
    await expect.poll(() => local(device, "SELECT pronouns FROM care_recipient")).toBe(JUNE.pronouns);
    expect(labels()).toEqual([]);

    // The note and the daily routine, each from its own sheet.
    for (const [link, name, box, stored, column] of [
      ["Edit note for helpers", "Note for helpers", "Note for helpers", { notes: JUNE.notes }, "notes"],
      ["Edit daily routine", "Daily routine", "Likes", { likes: null }, "likes"],
    ] as const) {
      await openSheet(link, name);
      await saveUnchangedThenReopen(device, link, name);
      await userEvent.fill(page.getByRole("textbox", { name: box, exact: true }), "Peppermint tea.");
      const undone = await saveAndUndo(device);
      await expect.poll(() => undone().map((c) => c.input)).toEqual([{ groupId: TEST_GROUP.id, ...stored }]);
      await expect
        .poll(() => local(device, `SELECT ${column} FROM care_recipient`))
        .toBe(Object.values(stored)[0]);
    }

    // Contact.
    {
      await openSheet("Edit contact", "Edit contact");
      await saveUnchangedThenReopen(device, "Edit contact", "Edit contact");
      await userEvent.fill(field("email"), "june.m@example.com");
      const undone = await saveAndUndo(device);

      await expect
        .poll(() => undone().map((c) => c.input))
        .toEqual([{ groupId: TEST_GROUP.id, email: DETAILS.email }]);
      await expect.poll(() => device.server.details.email).toBe(DETAILS.email);
      await expect.poll(() => local(device, "SELECT email FROM care_recipient_details")).toBe(DETAILS.email);
    }
    // Emergency contacts.
    {
      await openSheet("Edit emergency contacts", "Emergency contacts");
      await saveUnchangedThenReopen(device, "Edit emergency contacts", "Emergency contacts");
      (await getByCss(`[role=dialog] button[aria-label="Move ${SAM.name} up"]`).findElement()).focus();
      await userEvent.keyboard("{Enter}");
      await userEvent.click(page.getByRole("radio", { name: SAM.name }));
      const undone = await saveAndUndo(device);

      await expect
        .poll(() => undone())
        .toEqual([
          {
            path: "careGroup.saveEmergencyList",
            input: {
              groupId: TEST_GROUP.id,
              people: [
                { kind: "member", userId: TEST_USER.id },
                { kind: "member", userId: SAM.id },
                { kind: "contact", contactId: NORA_ID },
              ],
              primaryUserId: TEST_USER.id,
            },
          },
        ]);
      await expect
        .poll(() => device.server.members.map((m) => [m.userId, m.rank, m.primary]))
        .toEqual([
          [TEST_USER.id, 1, true],
          [SAM.id, 2, false],
          [expect.any(String), null, false],
        ]);
      await expect
        .poll(() => local(device, `SELECT user_id FROM care_group_member WHERE is_primary_contact = 1`))
        .toBe(TEST_USER.id);
    }
  });

  test("Emergency contacts: Undo of a new primary contact alone keeps someone added to the list since", async () => {
    const device = await openProfile();
    const nora = device.server.contacts[0]!;
    nora.rank = null;
    await device.sync(rowsFor(device.server, "owner"));
    await openSheet("Edit emergency contacts", "Emergency contacts");
    await userEvent.click(page.getByRole("radio", { name: SAM.name }));
    const undone = await saveAndUndo(device, async () => {
      nora.rank = 9;
      await device.sync(rowsFor(device.server, "owner"));
    });
    await expect
      .poll(() => undone().map((c) => c.input))
      .toEqual([
        {
          groupId: TEST_GROUP.id,
          people: expect.arrayContaining([{ kind: "contact", contactId: NORA_ID }]) as unknown,
          primaryUserId: TEST_USER.id,
        },
      ]);
  });

  test("Emergency contacts: saved as it opened, a primary contact off the list stays as stored; Undo of a change puts back who was on it and who was primary", async () => {
    const device = await openProfile();
    // As stored: Nora not on the list; Sam off the list but still the primary contact.
    device.server.contacts[0]!.rank = null;
    const [me, sam] = device.server.members;
    Object.assign(me!, { primary: false });
    Object.assign(sam!, { rank: null, primary: true });
    await device.sync(rowsFor(device.server, "owner"));
    await device.settle();
    const stored = () => ({
      members: device.server.members.map((m) => [m.userId, m.rank, m.primary]),
      contacts: device.server.contacts.map((c) => [c.id, c.rank]),
    });
    const before = stored();

    await userEvent.click(page.getByRole("link", { name: "Edit emergency contacts" }));
    await expect.element(page.getByRole("dialog", { name: "Emergency contacts" })).toBeVisible();
    await saveUnchangedThenReopen(device, "Edit emergency contacts", "Emergency contacts");
    expect(device.calls.calls).toEqual([]);
    expect(stored()).toEqual(before);

    // Nora added and a primary picked: Undo takes her off the list and makes Sam primary again.
    await userEvent.click(getByCss("[role=dialog] [data-add-emergency]"));
    await userEvent.fill(page.getByRole("dialog").getByRole("combobox"), "Nora");
    await userEvent.click(page.getByRole("option", { name: /Nora Example/ }).first());
    await userEvent.click(page.getByRole("radio", { name: TEST_USER.name }));
    const undone = await saveAndUndo(device);

    await expect
      .poll(() => undone().map((c) => c.input))
      .toEqual([
        {
          groupId: TEST_GROUP.id,
          people: [{ kind: "member", userId: TEST_USER.id }],
          primaryUserId: SAM.id,
        },
      ]);
    await expect.poll(stored).toEqual(before);
    await expect
      .poll(() => local(device, `SELECT user_id FROM care_group_member WHERE is_primary_contact = 1`))
      .toBe(SAM.id);
  });
});
