import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP } from "../../../../../../../test/fixtures";
import { found } from "../../../../../../../test/found";
import { drawnJpeg } from "../../documentsWorld";
import { openProfile } from "../../profileWorld";

// The add sheet's audience as it posts: a level the sheet can't read is
// refused on the field, never swapped for the server's default; no level at
// all is left to the server.

const NEW_URL = appUrls.newDocument(TEST_GROUP.id);
const { kinds, audience } = profilePages.text.documents;

/** Fill the sheet (a photo, Other) and return the audience radios. */
const fill = async () => {
  const input = await found(() =>
    document.querySelector<HTMLInputElement>("[data-document-form] input[type=file]"),
  );
  const chosen = new DataTransfer();
  chosen.items.add(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
  input.files = chosen.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await userEvent.click(page.getByRole("radio", { name: kinds.other }));
  await expect.element(page.getByRole("radio", { name: audience.writers })).toBeChecked();
  return [...document.querySelectorAll<HTMLInputElement>('input[name="audience"]')];
};

const save = () => userEvent.click(page.getByRole("button", { name: "Save" }));

describe("the audience the add sheet posts", () => {
  test("a level it can't read shows on the field and sends nothing", async () => {
    const device = await openProfile({ url: NEW_URL, role: "admin" });
    const radios = await fill();
    for (const radio of radios) radio.value = "nobody";
    await save();
    await expect
      .element(page.getByRole("radiogroup", { name: audience.label }))
      .toHaveAttribute("aria-invalid", "true");
    expect(device.calls.of("documents.begin")).toHaveLength(0);
  });

  test("no level at all is left to the server", async () => {
    const device = await openProfile({ url: NEW_URL, role: "admin" });
    for (const radio of await fill()) radio.removeAttribute("name");
    await save();
    await expect.poll(() => device.calls.of("documents.begin")).toHaveLength(1);
    expect(device.calls.of("documents.begin")[0]).not.toHaveProperty("audience");
  });
});
