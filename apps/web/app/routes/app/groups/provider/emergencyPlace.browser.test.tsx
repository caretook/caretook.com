import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP, TEST_USER } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { NORA, NORA_ID, openProfile, rowsFor, SAM, sheetUrl, THEO } from "../profile/profileWorld";
import { PROVIDER_ROUTES } from "../providers/providerWorld";

// A saved person's page and the emergency list: their place on it, how
// they're related, adding and removing them from the ⋯ menu (owners and
// admins), and who may edit someone on it. What the server allows is in
// packages/api/src/syncProviders.int.test.ts.

const open = (id: string, options: Parameters<typeof openProfile>[0] = {}) =>
  openProfile({ url: appUrls.provider(TEST_GROUP.id, id), routes: PROVIDER_ROUTES, ...options });
const place = () => document.querySelector("main [data-detail=emergency] dd")?.textContent?.trim() ?? null;
const menu = (name: string) => userEvent.click(page.getByRole("button", { name: `Actions for ${name}` }));
const item = (name: string) => page.getByRole("menuitem", { name });

const ME = { kind: "member", userId: TEST_USER.id };
const SAMS = { kind: "member", userId: SAM.id };
const NORAS = { kind: "contact", contactId: NORA_ID };

describe("a saved person's page", () => {
  test("their relationship and place are among the details; an owner takes them off the list, Undo puts them back there", async () => {
    const device = await open(NORA_ID);
    await expect.poll(place).toBe("3 of 3 on the list");
    await expect
      .element(getByCss("main [data-detail=relationship]"))
      .toHaveTextContent(`Relationship${NORA.specialty}`);

    await menu(NORA.name);
    await userEvent.click(item("Remove from emergency contacts"));
    await expect.poll(place).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(place).toBe("3 of 3 on the list");
    expect(device.calls.calls.map((c) => c.input)).toEqual([
      { groupId: TEST_GROUP.id, people: [ME, SAMS] },
      { groupId: TEST_GROUP.id, people: [ME, SAMS, NORAS] },
    ]);
  });

  test("someone with a phone is added last; without one, the emergency sheet asks for it", async () => {
    const device = await open(THEO.id);
    await expect.element(page.getByRole("button", { name: `Actions for ${THEO.name}` })).toBeVisible();
    expect(place()).toBeNull();
    await menu(THEO.name);
    await userEvent.click(item("Add to emergency contacts"));
    await expect.poll(device.location).toBe(`${sheetUrl("emergency")}?add=${THEO.id}`);
    await userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Cancel" }));
    // Someone was added in it: leaving asks, or goes back to their page.
    const discard = page.getByRole("button", { name: /discard/i });
    if (discard.elements().length) await userEvent.click(discard);
    await expect.poll(device.location).toBe(appUrls.provider(TEST_GROUP.id, THEO.id));
    expect(device.calls.calls).toEqual([]);

    device.server.contacts.find((c) => c.id === THEO.id)!.phone = "(555) 010-7088";
    await device.sync(rowsFor(device.server, "owner"));
    await device.settle();
    await menu(THEO.name);
    await userEvent.click(item("Add to emergency contacts"));
    await expect.poll(place).toBe("4 of 4 on the list");
  });

  test("a caretaker edits someone off the list, and only sees one who is on it", async () => {
    const device = await open(NORA_ID, { role: "caretaker" });
    await expect.poll(place).toBe("3 of 3 on the list");
    expect(document.querySelector("main [data-edit-details]")).toBeNull();
    await menu(NORA.name);
    await expect.element(item("Manage tags")).toBeVisible();
    await expect.element(item("Edit")).not.toBeInTheDocument();
    await expect.element(item("Remove from emergency contacts")).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    device.server.contacts[0]!.rank = null;
    await device.sync(rowsFor(device.server, "caretaker"));
    await expect.element(getByCss("main [data-edit-details]")).toBeVisible();
  });

  test("a caretaker who opens the edit sheet of someone on the list lands on the list of people", async () => {
    const device = await open(NORA_ID, {
      role: "caretaker",
      url: appUrls.editProvider(TEST_GROUP.id, NORA_ID),
    });
    await expect.poll(device.location).toBe(appUrls.providers(TEST_GROUP.id));
  });
});
