import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { drawnJpeg } from "./documentsWorld";
import { openProfile } from "./profileWorld";

// Picking who can see a profile document when adding it: the levels the
// member may give for the kind, preselected from the group's starting level.

const NEW_URL = appUrls.newDocument(TEST_GROUP.id);
const { kinds, audience } = profilePages.text.documents;

const kind = (name: string) => page.getByRole("radio", { name });
const level = (name: string) => page.getByRole("radio", { name });
const levels = () => ({
  everyone: level(audience.everyone),
  writers: level(audience.writers),
  admins: level(audience.admins),
});

const pick = async () => {
  const input = await found(() =>
    document.querySelector<HTMLInputElement>("[data-document-form] input[type=file]"),
  );
  const chosen = new DataTransfer();
  chosen.items.add(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
  input.files = chosen.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("the audience on the add sheet", () => {
  test("it preselects Writers and above, and an admin's pick of Admins and above goes to the server", async () => {
    const device = await openProfile({ url: NEW_URL, role: "admin" });
    await pick();
    await userEvent.click(kind(kinds.other));
    await expect.element(levels().writers).toBeChecked();
    await userEvent.click(levels().admins);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => device.calls.of("documents.begin")).toHaveLength(1);
    expect(device.calls.of("documents.begin")[0]).toMatchObject({ audience: "admins" });
    expect(device.server.documents.documents[0]).toMatchObject({ audience: "admins" });
  });

  test("a caretaker isn't offered Admins and above, and at an Admins default gets Writers preselected", async () => {
    await openProfile({ url: NEW_URL, role: "caretaker", audiences: { documentAudience: "admins" } });
    await userEvent.click(kind(kinds.other));
    await expect.element(levels().writers).toBeChecked();
    expect(document.querySelector('input[name="audience"][value="admins"]')).toBeNull();
  });

  test("on an ID card nobody is offered Everyone", async () => {
    await openProfile({ url: NEW_URL, role: "owner" });
    await userEvent.click(kind(kinds.other));
    await expect.element(levels().everyone).toBeInTheDocument();
    await userEvent.click(kind(kinds.id));
    expect(document.querySelector('input[name="audience"][value="everyone"]')).toBeNull();
    await expect.element(levels().writers).toBeChecked();
  });

  test("an admin's ID card at an Everyone default starts at Writers and above, as the server would give it", async () => {
    const device = await openProfile({
      url: NEW_URL,
      role: "admin",
      audiences: { documentAudience: "everyone" },
    });
    await pick();
    await userEvent.click(kind(kinds.id));
    await expect.element(levels().writers).toBeChecked();
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(() => device.calls.of("documents.begin")).toHaveLength(1);
    expect(device.calls.of("documents.begin")[0]).toMatchObject({ audience: "writers" });
  });
});
