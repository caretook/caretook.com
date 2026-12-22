import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as settingsLayout from "~/routes/app/groups/settings/layout/route";
import * as members from "~/routes/app/groups/settings/members/route";
import { TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { refusal } from "../../../../../test/api";
import { getByCss } from "../../../../../test/locators";
import { requiredLabels, saysOptional } from "../../../../../test/required";
import {
  emergencyNames,
  NORA_ID,
  openProfile,
  RITA,
  rowsFor,
  SAM,
  sheetUrl,
  type ProfileServer,
} from "./profileWorld";

// The emergency list: the card for each role,
// the owner's sheet (members with a phone, outside contacts, moves by
// keyboard, the primary contact, one save of three calls), a member who
// stopped sharing their phone, and the Members page's badges. The order
// rules are unit-tested (lib/profiles/emergencyList.test.ts); what the server
// enforces, including dropping a member who stops sharing a phone, is in
// packages/data/src/services/profiles.int.test.ts and
// packages/api/src/profiles.int.test.ts.

const ME = TEST_USER.name;
const SEEDED = [`${ME}*`, SAM.name, "Nora Example"];

const FORM = "[role=dialog] [data-emergency-form]";
const card = () => document.querySelector("main [data-section=emergency]");
const form = () => document.querySelector(FORM);
const status = () => form()?.querySelector("[data-emergency-status]")?.textContent?.trim() ?? "";
const draft = () =>
  [...(form()?.querySelectorAll<HTMLElement>("li[data-draft-entry]") ?? [])].map((li) =>
    li.dataset.kind === "member"
      ? li.querySelector("p")?.textContent?.trim()
      : li.querySelector("[data-draft-name]")?.textContent?.trim(),
  );
const entryOf = (name: string) =>
  [...(form()?.querySelectorAll<HTMLElement>("li[data-draft-entry]") ?? [])].find(
    (li) => li.querySelector("[data-draft-name]")?.textContent?.trim() === name,
  );
const unfolded = (name: string) =>
  entryOf(name)?.querySelector("[data-draft-fields]")?.hasAttribute("data-open");
/** A menu item's second line (its description), or "" when it has none. */
const menuText = (name: string) =>
  [...document.querySelectorAll("[role=menuitem]")]
    .find((i) => i.textContent?.startsWith(name))
    ?.querySelector("span.text-muted")?.textContent ?? "";
const menuItem = (name: string) => page.getByRole("menuitem", { name: new RegExp(`^${name}`) });
/** The member whose phone number is being added, if any. */
const phoneFor = () =>
  form()?.querySelector<HTMLElement>("[data-without-phone]")?.dataset.withoutPhone ?? null;
const openMenu = () => userEvent.click(getByCss(`${FORM} [data-add-member]`));
/** Pick the member with no phone, which opens the fields for it. */
const pickRita = async () => {
  await openMenu();
  await expect.poll(() => menuText(RITA.name)).toBe("No phone number");
  await userEvent.click(menuItem(RITA.name));
  await expect.poll(phoneFor).toBe(RITA.id);
};
const button = (label: string) => getByCss(`${FORM} button[aria-label="${label}"]`);
const focusedName = () =>
  document.activeElement?.getAttribute("aria-label") ??
  (document.activeElement as HTMLElement | null)?.dataset.outsideField ??
  "";

describe("the card", () => {
  /** A member who stopped sharing their phone leaves the list; only managers get a note saying why. */
  const stopSharing = async (
    device: Awaited<ReturnType<typeof openProfile>>,
    role: "owner" | "caretaker",
  ) => {
    // What the server's sharing change syncs down: Sam's share and place gone, the list renumbered.
    const sam = device.server.members.find((m) => m.userId === SAM.id)!;
    Object.assign(sam, { phone: null, rank: null, droppedAt: "2026-11-20 08:00:00" });
    device.server.details.outsideContacts[0]!.emergencyRank = 2;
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

describe("the owner's sheet", () => {
  test("the sheet lists everyone with a phone and offers the member without one; marks required labels; builds the list: a member removed and added back, moved up by keyboard, an outside contact refused then added, a new primary; one save", async () => {
    const device = await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual([ME, SAM.name, "Nora Example"]);
    // Members on the list aren't in the menu; one with no phone is, with the reason.
    await userEvent.click(getByCss(`${FORM} [data-add-member]`));
    await expect.poll(() => document.querySelectorAll("[role=menuitem]").length).toBe(1);
    await expect.poll(() => menuText(RITA.name)).toBe("No phone number");
    await userEvent.keyboard("{Escape}");
    expect(requiredLabels(form())).toEqual(["Name", "Phone"]);
    expect(saysOptional(form())).toBe(false);

    // Remove Sam, then add them back from the menu: both announced.
    await userEvent.click(button(`Remove ${SAM.name} from the list`));
    await expect.poll(status).toBe(`${SAM.name} removed from the list.`);
    await userEvent.click(getByCss(`${FORM} [data-add-member]`));
    await expect.poll(() => document.querySelectorAll("[role=menuitem]").length).toBe(2);
    await expect.element(menuItem(SAM.name)).toBeEnabled();
    await userEvent.click(menuItem(SAM.name));
    await expect.poll(status).toBe(`${SAM.name} added, 3 of 3.`);
    expect(draft()).toEqual([ME, "Nora Example", SAM.name]);

    // Move up by keyboard, twice: announced, focus kept; at the top it moves to Move down.
    (await button(`Move ${SAM.name} up`).findElement()).focus();
    await userEvent.keyboard("{Enter}");
    await expect.poll(status).toBe(`${SAM.name} moved to 2 of 3.`);
    expect(draft()).toEqual([ME, SAM.name, "Nora Example"]);
    expect(focusedName()).toBe(`Move ${SAM.name} up`);
    await userEvent.keyboard("{Enter}");
    await expect.poll(status).toBe(`${SAM.name} moved to 1 of 3.`);
    expect(draft()).toEqual([SAM.name, ME, "Nora Example"]);
    await expect.poll(focusedName).toBe(`Move ${SAM.name} down`);
    await expect.element(button(`Move ${SAM.name} up`)).toBeDisabled();

    // An outside contact: focus on its name; with no phone it's refused on that field, nothing sent.
    await userEvent.click(getByCss(`${FORM} [data-add-outside]`));
    await expect.poll(focusedName).toBe("name");
    await expect.poll(() => requiredLabels(form())).toEqual(["Name", "Phone", "Name", "Phone"]);
    const outside = (f: string) =>
      getByCss(`${FORM} li[data-draft-entry]:last-child [data-outside-field="${f}"]`);
    await userEvent.fill(outside("name"), "Theo Example");
    await userEvent.fill(outside("relationship"), "Across the street");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.element(outside("phone")).toHaveAttribute("aria-invalid", "true");
    // The refusal arrives as a fetcher result, not an input event: React commits the error
    // first and runs the effect that focuses it a task later, so wait for the focus.
    await expect.poll(focusedName).toBe("phone");
    expect(device.calls.calls).toEqual([]);
    await userEvent.fill(outside("phone"), "(555) 010-7099");

    // Sam as the primary contact, then one save: three calls in order.
    await userEvent.click(page.getByRole("radio", { name: SAM.name }));
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
    await expect.element(getByCss("[role=dialog]")).not.toBeInTheDocument();
    await device.settle();
    expect(emergencyNames()).toEqual([`${SAM.name}*`, ME, "Nora Example", "Theo Example"]);
    expect(
      card()
        ?.querySelectorAll("li[data-emergency-entry]")[3]
        ?.querySelector('a[data-action="call"]')
        ?.getAttribute("href"),
    ).toBe("tel:5550107099");
    expect(device.calls.calls.map((c) => c.path)).toEqual([
      "careGroup.updateOutsideContacts",
      "careGroup.setEmergencyContacts",
      "careGroup.setPrimaryContact",
    ]);
    const [order] = device.calls.of("careGroup.setEmergencyContacts") as { contacts: unknown[] }[];
    expect(order?.contacts.slice(0, 3)).toEqual([
      { kind: "member", userId: SAM.id },
      { kind: "member", userId: TEST_USER.id },
      { kind: "outside", id: NORA_ID },
    ]);
    expect(device.calls.of("careGroup.setPrimaryContact")).toEqual([
      { groupId: TEST_GROUP.id, userId: SAM.id },
    ]);
  });

  test("a number added for a member without one lets them be added, and the order in hand stays", async () => {
    const device = await openProfile({ url: sheetUrl("emergency") });
    await expect.poll(draft).toEqual([ME, SAM.name, "Nora Example"]);
    await userEvent.click(button(`Move ${SAM.name} up`));
    await expect.poll(draft).toEqual([SAM.name, ME, "Nora Example"]);

    await pickRita();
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
    expect(draft()).toEqual([SAM.name, ME, "Nora Example"]);
    await expect.poll(() => document.activeElement?.hasAttribute("data-add-member")).toBe(true);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => menuText(RITA.name)).toBe("");
    await userEvent.click(menuItem(RITA.name));
    await expect.poll(draft).toEqual([SAM.name, ME, "Nora Example", RITA.name]);
    await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
    await expect.poll(emergencyNames).toEqual([SAM.name, `${ME}*`, "Nora Example", RITA.name]);
  });

  test("a number that syncs in while the sheet is open makes its member addable", async () => {
    const device = await openProfile({ url: sheetUrl("emergency") });
    await pickRita();
    device.server.members.find((m) => m.userId === RITA.id)!.phone = "(555) 010-7003";
    await device.sync(rowsFor(device.server, "owner"));
    await expect.poll(phoneFor).toBeNull();
    await openMenu();
    await userEvent.click(menuItem(RITA.name));
    await expect.poll(draft).toEqual([ME, SAM.name, "Nora Example", RITA.name]);
  });

  test("a number that can't be saved says so beside the fields, with what was typed and the order kept", async () => {
    await openProfile({
      url: sheetUrl("emergency"),
      api: { "careGroup.updateMemberDetails": () => refusal("memberSharingService:notAllowed") },
    });
    await userEvent.click(button(`Move ${SAM.name} up`));
    await pickRita();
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
    await expect.poll(() => document.activeElement?.hasAttribute("data-add-member")).toBe(true);
  });

  test("with no one on the list, an outside contact off it can be added to it and saved", async () => {
    const device = await openStored((server) => {
      for (const m of server.members) Object.assign(m, { rank: null, primary: false });
      server.details.outsideContacts[0]!.emergencyRank = null;
    });
    await expect.poll(draft).toEqual(["Nora Example"]);
    await userEvent.click(button("Add Nora Example to the list"));
    await expect.poll(status).toBe("Nora Example added, 1 of 1.");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
    expect(device.calls.calls.map((c) => c.input)).toEqual([
      { groupId: TEST_GROUP.id, contacts: [{ kind: "outside", id: NORA_ID }] },
    ]);
    await expect.poll(() => device.server.details.outsideContacts[0]!.emergencyRank).toBe(1);
  });

  test("moving an outside contact past another sends only the order; editing one's name sends the contacts", async () => {
    const theo = {
      id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1e02",
      name: "Theo Example",
      phone: "(555) 010-7099",
    };
    const device = await openStored((server) => {
      server.details.outsideContacts.push({ ...theo, relationship: "Across the street", emergencyRank: 4 });
    });
    await expect.poll(draft).toEqual([ME, SAM.name, "Nora Example", "Theo Example"]);
    await userEvent.click(button("Move Theo Example up"));
    await expect.poll(draft).toEqual([ME, SAM.name, "Theo Example", "Nora Example"]);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
    expect(device.calls.calls.map((c) => c.path)).toEqual(["careGroup.setEmergencyContacts"]);
    await device.settle();
    await expect.poll(emergencyNames).toEqual([`${ME}*`, SAM.name, "Theo Example", "Nora Example"]);

    device.calls.calls.length = 0;
    await userEvent.click(page.getByRole("link", { name: "Edit emergency contacts" }));
    await expect.poll(draft).toEqual([ME, SAM.name, "Theo Example", "Nora Example"]);
    await userEvent.click(button("Edit Theo Example"));
    await userEvent.fill(
      getByCss(`${FORM} li[data-draft-entry]:nth-child(3) [data-outside-field="name"]`),
      "Theo Sample",
    );
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
    expect(device.calls.calls.map((c) => c.path)).toEqual(["careGroup.updateOutsideContacts"]);
  });

  test("an outside contact is one line with its fields closed; the pencil opens and closes them; a new one opens with focus on Name; a refused save opens the one with the error", async () => {
    const device = await openStored(() => {});
    await expect.poll(draft).toEqual([ME, SAM.name, "Nora Example"]);
    const line = () => entryOf("Nora Example")!;
    expect(line().querySelector("[data-draft-relationship]")?.textContent).toBe("Neighbour");
    expect(line().querySelector("[data-draft-phone]")?.textContent).toContain("555");
    expect(unfolded("Nora Example")).toBe(false);
    expect(unfolded(ME)).toBeUndefined();

    const pencil = button("Edit Nora Example");
    await expect.element(pencil).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(pencil);
    await expect.element(pencil).toHaveAttribute("aria-expanded", "true");
    expect(unfolded("Nora Example")).toBe(true);
    const controls = (await pencil.findElement()).getAttribute("aria-controls")!;
    expect(line().querySelector(`#${controls}`)).toBe(line().querySelector("[data-draft-fields]"));
    // While it's open the line follows what is typed.
    await userEvent.fill(
      getByCss(`${FORM} [data-draft-entry="outside:${NORA_ID}"] [data-outside-field="name"]`),
      "Nora Sample",
    );
    await expect.poll(draft).toEqual([ME, SAM.name, "Nora Sample"]);
    await userEvent.click(button("Edit Nora Sample"));
    expect(unfolded("Nora Sample")).toBe(false);

    // A new one opens, with focus on Name; closed again with no phone, a refused save opens it on Phone.
    await userEvent.click(getByCss(`${FORM} [data-add-outside]`));
    await expect.poll(focusedName).toBe("name");
    expect(unfolded("New contact")).toBe(true);
    await userEvent.keyboard("Theo Example");
    await userEvent.click(button("Edit Theo Example"));
    expect(unfolded("Theo Example")).toBe(false);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(focusedName).toBe("phone");
    expect(unfolded("Theo Example")).toBe(true);
    expect(unfolded("Nora Sample")).toBe(false);
    expect(device.calls.calls).toEqual([]);
  });

  test("the member menu: a primary contact off the list is enabled and marked, a member with no phone says so, a member on the list is left out", async () => {
    await openStored((server) => {
      for (const m of server.members) Object.assign(m, { rank: null, primary: m.userId === SAM.id });
      server.details.outsideContacts[0]!.emergencyRank = 1;
    });
    await userEvent.click(getByCss(`${FORM} [data-add-member]`));
    await expect.element(menuItem(SAM.name)).toBeEnabled();
    await expect.poll(() => menuText(SAM.name)).toBe("Primary contact");
    await expect.poll(() => menuText(RITA.name)).toBe("No phone number");
    await expect.element(menuItem(ME)).toBeEnabled();
    await expect.poll(() => menuText(ME)).toBe("");
    await userEvent.click(menuItem(SAM.name));
    await expect.poll(draft).toEqual(["Nora Example", SAM.name]);
    await userEvent.click(getByCss(`${FORM} [data-add-member]`));
    await expect
      .element(page.getByRole("menuitem", { name: new RegExp(`^${SAM.name}`) }))
      .not.toBeInTheDocument();
  });

  test("a primary contact off the list shows as the checked choice, and None clears it", async () => {
    const device = await openStored((server) => {
      for (const m of server.members) Object.assign(m, { rank: null, primary: m.userId === SAM.id });
      server.details.outsideContacts[0]!.emergencyRank = 1;
    });
    await expect.poll(draft).toEqual(["Nora Example"]);
    await expect.element(page.getByRole("radio", { name: SAM.name })).toBeChecked();
    await userEvent.click(page.getByRole("radio", { name: "None" }));
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(`/app/groups/${TEST_GROUP.id}/profile`);
    expect(device.calls.calls.map((c) => c.input)).toEqual([{ groupId: TEST_GROUP.id, userId: null }]);
    await expect.poll(() => device.server.members.filter((m) => m.primary)).toEqual([]);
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
  test("a viewer sees the primary and emergency contacts badged", async () => {
    const base = "/app/groups/:groupId/settings";
    await openProfile({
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
  });
});
