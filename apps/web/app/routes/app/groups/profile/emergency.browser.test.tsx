import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "~/routes/app/groups/settings/layout/route";
import * as members from "~/routes/app/groups/settings/members/route";
import { TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { refusal } from "../../../../../test/api";
import { getByCss } from "../../../../../test/locators";
import {
  emergencyNames,
  NORA_ID,
  openProfile,
  RITA,
  rowsFor,
  SAM,
  sheetUrl,
  THEO,
  type ProfileServer,
} from "./profileWorld";

// The emergency list: the section for each role, the owner's sheet (members,
// saved people and new ones, moves by keyboard, Undo of a removal, the primary
// contact, one save of the whole list), a member who stopped sharing their
// phone, and the Members page's badges. The order rules are unit-tested
// (lib/profiles/emergencyList.test.ts); what the server enforces is in
// packages/data/src/services/profiles.int.test.ts and
// packages/api/src/profiles/profiles.int.test.ts.

const ME = TEST_USER.name;
const SEEDED = [`${ME}*`, SAM.name, "Nora Example"];
const NAMES = [ME, SAM.name, "Nora Example"];

const FORM = "[role=dialog] [data-emergency-form]";
const card = () => document.querySelector("main [data-section=emergency]");
const form = () => document.querySelector(FORM);
const status = () => form()?.querySelector("[data-emergency-status]")?.textContent?.trim() ?? "";
const draft = () =>
  [...(form()?.querySelectorAll("li[data-draft-entry] [data-draft-name]") ?? [])].map((n) =>
    n.textContent?.trim(),
  );
/** The member whose phone number is being added, if any. */
const phoneFor = () =>
  form()?.querySelector<HTMLElement>("[data-without-phone]")?.dataset.withoutPhone ?? null;
const addButton = () => getByCss(`${FORM} [data-add-emergency]`);
const box = () => page.getByRole("dialog").getByRole("combobox");
/** Pick someone in the add box, by typing their name. */
const pick = async (name: string, option: string | RegExp = new RegExp(name)) => {
  await userEvent.click(addButton());
  await userEvent.fill(box(), name);
  await userEvent.click(page.getByRole("option", { name: option }).first());
};
/** A row's field, the last row's unless `key` names one. */
const fieldOf = (field: "phone" | "relationship", row = "li[data-draft-entry]:last-child") =>
  getByCss(`${FORM} ${row} [data-draft-field="${field}"]`);
const save = () => userEvent.click(page.getByRole("button", { name: "Save", exact: true }));
const saved = async (device: Awaited<ReturnType<typeof openProfile>>) => {
  await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
  await expect.element(getByCss("[role=dialog]")).not.toBeInTheDocument();
  await device.settle();
};
const button = (label: string) => getByCss(`${FORM} button[aria-label="${label}"]`);
const focusedName = () =>
  document.activeElement?.getAttribute("aria-label") ??
  (document.activeElement as HTMLElement | null)?.dataset.draftField ??
  "";

describe("the card", () => {
  /** A member who stopped sharing their phone leaves the list; only managers get a note saying why. */
  const stopSharing = async (
    device: Awaited<ReturnType<typeof openProfile>>,
    role: "owner" | "caretaker",
  ) => {
    // What the server's sharing change syncs down: Sam's share and place gone.
    const sam = device.server.members.find((m) => m.userId === SAM.id)!;
    Object.assign(sam, { phone: null, rank: null, droppedAt: "2026-11-20 08:00:00" });
    await device.unsync([{ table: "member_contact_share", id: sam.membershipId }]);
    await device.sync(rowsFor(device.server, role));
    await device.settle();
    expect(emergencyNames()).toEqual([`${ME}*`, "Nora Example"]);
    const notes = [...card()!.querySelectorAll("[data-emergency-dropped]")].map((n) => n.textContent?.trim());
    expect(notes).toEqual(
      role === "owner"
        ? [`${SAM.name} no longer has a phone number in this group, so they're no longer on the list.`]
        : [],
    );
  };

  test("an owner: the list in order, the primary contact marked, a call each, Edit, and no note; a member who stopped sharing their phone leaves the list, with a note saying why", async () => {
    const device = await openProfile();
    await expect.poll(emergencyNames).toEqual(SEEDED);
    const calls = [...card()!.querySelectorAll("li[data-emergency-entry]")].map(
      (li) => li.querySelector('a[data-action="call"]')?.getAttribute("href") ?? null,
    );
    expect(calls).toEqual(["tel:5550107001", "tel:5550107002", "tel:5550107044"]);
    await expect
      .poll(() => card()?.querySelector('[data-badge="primary"]')?.textContent?.trim())
      .toBe("Primary contact");
    await expect
      .poll(() => card()?.querySelector('a[data-edit-sheet="emergency"]')?.getAttribute("href"))
      .toBe(sheetUrl("emergency"));
    await expect.poll(() => card()?.querySelector("[data-emergency-dropped]")).toBeNull();
    await stopSharing(device, "owner");
  });

  test("a caretaker: the list in order, with no Edit; a member who stopped sharing their phone leaves the list, with no note", async () => {
    const device = await openProfile({ role: "caretaker" });
    await expect.poll(emergencyNames).toEqual(SEEDED);
    await expect.poll(() => card()?.querySelector("[data-edit-sheet]")).toBeNull();
    await stopSharing(device, "caretaker");
  });
});

test("a viewer: the list with its numbers to call, and no controls", async () => {
  await openProfile({ role: "viewer" });
  await expect.poll(emergencyNames).toEqual(SEEDED);
  expect(card()?.querySelectorAll('a[data-action="call"]').length).toBe(3);
  expect(card()?.textContent).toContain("Across the street");
  expect(card()?.querySelector("button, [data-edit-sheet]")).toBeNull();
});

describe("the owner's sheet", () => {
  test("builds the list: someone removed and put back with Undo, moved up by keyboard, a new person refused without a phone then saved, a new primary; one save of it all", async () => {
    const device = await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual(NAMES);

    // Remove yourself, the primary contact: Undo brings back both, in place.
    await userEvent.click(button(`Remove ${ME} from the list`));
    await expect.poll(draft).toEqual([SAM.name, "Nora Example"]);
    await expect.element(page.getByRole("radio", { name: "None" })).toBeChecked();
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(draft).toEqual(NAMES);
    await expect.element(page.getByRole("radio", { name: ME })).toBeChecked();

    // Move up by keyboard: announced, focus kept; at the top it moves to Move down.
    (await button(`Move Nora Example up`).findElement()).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(status).toBe("Nora Example moved to 2 of 3.");
    expect(focusedName()).toBe("Move Nora Example up");
    await userEvent.keyboard("{Enter}");
    await expect.poll(status).toBe("Nora Example moved to 1 of 3.");
    await expect.poll(focusedName).toBe("Move Nora Example down");
    await expect.element(button("Move Nora Example up")).toBeDisabled();
    expect(draft()).toEqual(["Nora Example", ME, SAM.name]);

    // Someone new, by a typed name: asked for a phone, and refused without one, nothing sent.
    await pick("Noor Example");
    await expect.poll(status).toBe("Noor Example added, 4 of 4.");
    await expect.poll(focusedName).toBe("phone");
    await userEvent.fill(fieldOf("relationship"), "Niece");
    await save();
    await expect.element(fieldOf("phone")).toHaveAttribute("aria-invalid", "true");
    await expect.poll(focusedName).toBe("phone");
    expect(device.calls.calls).toEqual([]);
    // The refusal stays on the row it is about.
    await userEvent.click(button("Move Noor Example up"));
    const noor = "li[data-draft-entry]:nth-child(3)";
    await expect.element(fieldOf("phone", noor)).toHaveAttribute("aria-invalid", "true");
    await userEvent.fill(fieldOf("phone", noor), "(555) 010-7099");

    await userEvent.click(page.getByRole("radio", { name: SAM.name }));
    await save();
    await saved(device);
    expect(emergencyNames()).toEqual(["Nora Example", ME, "Noor Example", `${SAM.name}*`]);
    expect(card()?.textContent).toContain("Niece");
    expect(device.calls.calls).toEqual([
      {
        path: "careGroup.saveEmergencyList",
        input: {
          groupId: TEST_GROUP.id,
          people: [
            { kind: "contact", contactId: NORA_ID },
            { kind: "member", userId: TEST_USER.id },
            {
              kind: "new",
              id: expect.any(String) as string,
              name: "Noor Example",
              relationship: "Niece",
              phone: "(555) 010-7099",
            },
            { kind: "member", userId: SAM.id },
          ],
          primaryUserId: SAM.id,
        },
      },
    ]);
  });

  test("a saved person is picked by name, asked for the phone they lack, and saved with it; no one on the list is offered again", async () => {
    const device = await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual(NAMES);
    await userEvent.click(addButton());
    await userEvent.fill(box(), "Example");
    await expect.element(page.getByRole("option", { name: /Theo Example/ })).toBeVisible();
    await expect.element(page.getByRole("option", { name: /Nora Example/ })).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("option", { name: /Theo Example/ }));
    await expect.poll(focusedName).toBe("phone");
    expect(form()?.querySelectorAll("[data-draft-field]").length).toBe(1);
    await userEvent.fill(fieldOf("phone"), "(555) 010-7088");
    await save();
    await saved(device);
    expect(emergencyNames()).toEqual([...SEEDED, "Theo Example"]);
    expect(device.server.contacts.find((c) => c.id === THEO.id)?.phone).toBe("(555) 010-7088");
  });

  test("opened from someone's page, they are on the list already, asked for a phone", async () => {
    await openProfile({ url: `${sheetUrl("emergency")}?add=${THEO.id}` });
    await expect.poll(draft).toEqual([...NAMES, "Theo Example"]);
    await expect.poll(focusedName).toBe("phone");
  });

  test("a member without a phone gets a number first, which puts them on the list, and the order in hand stays", async () => {
    const device = await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual(NAMES);
    await userEvent.click(button(`Move ${SAM.name} up`));
    await expect.poll(draft).toEqual([SAM.name, ME, "Nora Example"]);

    await pick(RITA.name);
    await expect.poll(phoneFor).toBe(RITA.id);
    const fields = page.getByRole("group", { name: `Add a phone number for ${RITA.name}` });
    const number = fields.getByRole("textbox", { name: "Phone 1 number" });
    await expect.element(number).toHaveFocus();
    // Enter saves the number, not the sheet.
    await userEvent.keyboard("{Enter}");
    await expect.element(number).toHaveAttribute("aria-invalid", "true");
    await userEvent.fill(number, "(555) 010-7003");
    // Enter in the label box, its suggestions open, saves the number too, never the sheet (B-3122).
    await userEvent.fill(fields.getByRole("combobox", { name: "Phone 1 label" }), "Mobile");
    await expect
      .element(fields.getByRole("combobox", { name: "Phone 1 label" }))
      .toHaveAttribute("aria-expanded", "true");
    await userEvent.keyboard("{Enter}");
    await expect.poll(phoneFor).toBeNull();
    expect(device.calls.calls).toEqual([
      {
        path: "careGroup.updateMemberDetails",
        input: {
          groupId: TEST_GROUP.id,
          userId: RITA.id,
          phones: [{ label: "Mobile", number: "(555) 010-7003" }],
        },
      },
    ]);
    await expect.poll(draft).toEqual([SAM.name, ME, "Nora Example", RITA.name]);
    await expect.poll(() => document.activeElement?.hasAttribute("data-add-emergency")).toBe(true);
    await save();
    await saved(device);
    expect(emergencyNames()).toEqual([SAM.name, `${ME}*`, "Nora Example", RITA.name]);
  });

  test("a number that can't be saved says so beside the fields, with what was typed and the order kept; a number that syncs in while it's asked for puts its member on the list", async () => {
    const device = await openProfile({
      url: sheetUrl("emergency"),
      api: { "careGroup.updateMemberDetails": () => refusal("memberSharingService:notAllowed") },
    });
    await userEvent.click(button(`Move ${SAM.name} up`));
    await pick(RITA.name);
    const fields = page.getByRole("group", { name: `Add a phone number for ${RITA.name}` });
    const number = fields.getByRole("textbox", { name: "Phone 1 number" });
    await userEvent.fill(number, "(555) 010-7003");
    await userEvent.click(fields.getByRole("button", { name: "Save number" }));
    await expect.element(fields.getByRole("alert")).toBeVisible();
    await expect.element(number).toHaveValue("(555) 010-7003");
    expect(draft()).toEqual([SAM.name, ME, "Nora Example"]);
    expect(phoneFor()).toBe(RITA.id);
    await userEvent.click(fields.getByRole("button", { name: "Cancel" }));
    await expect.poll(phoneFor).toBeNull();
    await expect.poll(() => document.activeElement?.hasAttribute("data-add-emergency")).toBe(true);

    // Asked for again after Cancel, a number that syncs in while it's asked for puts its member on the list.
    await pick(RITA.name);
    await expect.poll(phoneFor).toBe(RITA.id);
    device.server.members.find((m) => m.userId === RITA.id)!.phone = "(555) 010-7003";
    await device.sync(rowsFor(device.server, "owner"));
    await expect.poll(phoneFor).toBeNull();
    await expect.poll(draft).toEqual([SAM.name, ME, "Nora Example", RITA.name]);
  });

  test("closing over a number typed for a member and not saved asks; with its row removed, it doesn't", async () => {
    await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual(NAMES);
    await pick(RITA.name);
    const fields = page.getByRole("group", { name: `Add a phone number for ${RITA.name}` });
    const number = fields.getByRole("textbox", { name: "Phone 1 number" });
    await userEvent.fill(number, "(555) 010-7003");
    const close = page.getByRole("button", { name: "Close", exact: true });
    await userEvent.click(close);
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.element(number).toHaveValue("(555) 010-7003");
    // The form's own Cancel leaves the route: kept, the sheet can still be closed.
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }).last());
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.element(number).toHaveValue("(555) 010-7003");
    await userEvent.click(fields.getByRole("button", { name: "Remove phone 1" }));
    await userEvent.click(close);
    await expect.element(getByCss("[role=dialog]")).not.toBeInTheDocument();
  });

  test("a new name typed in the add box stays when focus leaves it, and closing asks", async () => {
    await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual(NAMES);
    await userEvent.click(addButton());
    await userEvent.fill(box(), "Ivo Marsh");
    // As a swipe's first pull does, to put the keyboard away.
    (getByCss("[role=dialog]").element() as HTMLElement).focus();
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.element(box()).toHaveValue("Ivo Marsh");
  });

  test("a primary contact off the list shows as the checked choice, and None clears it", async () => {
    const device = await openStored((server) => {
      for (const m of server.members) Object.assign(m, { rank: null, primary: m.userId === SAM.id });
    });
    await expect.poll(draft).toEqual(["Nora Example"]);
    await expect.element(page.getByRole("radio", { name: SAM.name })).toBeChecked();
    await userEvent.click(page.getByRole("radio", { name: "None" }));
    await save();
    await saved(device);
    expect(device.calls.calls.map((c) => c.input)).toEqual([
      {
        groupId: TEST_GROUP.id,
        people: [{ kind: "contact", contactId: NORA_ID }],
        primaryUserId: null,
      },
    ]);
    expect(device.server.members.filter((m) => m.primary)).toEqual([]);
  });
});

/** The profile with the list stored as `store` leaves it, then its sheet open. */
const openStored = async (store: (server: ProfileServer) => void) => {
  const device = await openProfile();
  store(device.server);
  await device.sync(rowsFor(device.server, "owner"));
  await device.settle();
  await userEvent.click(page.getByRole("link", { name: "Edit emergency contacts" }));
  await expect.element(page.getByRole("dialog", { name: "Emergency contacts" })).toBeVisible();
  return device;
};

describe("the Members page", () => {
  test("a viewer sees the primary and emergency contacts badged, by a saved person linked to them too", async () => {
    const base = "/app/groups/:groupId/settings";
    const device = await openProfile({
      role: "viewer",
      url: `/app/groups/${TEST_GROUP.id}/settings/members`,
      routes: [
        { path: base, module: settingsLayout, children: [{ path: `${base}/members`, module: members }] },
      ],
    });
    const badges = (userId: string) =>
      [...document.querySelectorAll(`main li[data-member="${userId}"] [data-badge]`)]
        .map((b) => b.textContent?.trim())
        .join("+");
    await expect.poll(() => badges(TEST_USER.id)).toBe("Primary contact+Emergency contact");
    expect(badges(SAM.id)).toBe("Emergency contact");
    expect(badges(RITA.id)).toBe("");
    device.server.contacts[0]!.userId = RITA.id;
    await device.sync(rowsFor(device.server, "viewer"));
    await expect.poll(() => badges(RITA.id)).toBe("Emergency contact");
  });
});
