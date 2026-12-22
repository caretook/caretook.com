import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP } from "../../../../../../../test/fixtures";
import { found } from "../../../../../../../test/found";
import { drawnJpeg } from "../../documentsWorld";
import { openProfile } from "../../profileWorld";
import { ERRORS } from "@caretook/data/errors";
import { refusal } from "../../../../../../../test/api";
import { getByCss } from "../../../../../../../test/locators";

describe("new document audience", () => {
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

  test("the sheet asks the file, what it is, its name, and who can see it last", async () => {
    await openProfile({ url: NEW_URL, role: "admin" });
    await fill();
    const names = [
      ...document.querySelectorAll<HTMLInputElement>(
        "[data-document-form] :is(input, select, textarea)[name]",
      ),
    ]
      .map((el) => el.name)
      .filter((name, i, all) => all.indexOf(name) === i);
    expect(names.filter((name) => ["file", "kind", "name", "audience"].includes(name))).toEqual([
      "file",
      "kind",
      "name",
      "audience",
    ]);
  });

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
});

describe("new document refused", () => {
  // An add the server refuses with a 403 says why, in that refusal's own words,
  // not the generic "you can't do that".

  const NEW_URL = appUrls.newDocument(TEST_GROUP.id);
  const { kinds } = profilePages.text.documents;

  /** Put `file` in the sheet's picker, as choosing it does. */
  const pick = async (file: File) => {
    const input = await found(() =>
      document.querySelector<HTMLInputElement>("[data-document-form] input[type=file]"),
    );
    const chosen = new DataTransfer();
    chosen.items.add(file);
    input.files = chosen.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  describe("an add refused with a 403", () => {
    test.each([
      ["documents.begin", "documentService:notAllowed"],
      ["documents.confirm", "documentService:notAdder"],
    ] as const)("refused at %s with %s shows that refusal's words", async (call, code) => {
      await openProfile({ url: NEW_URL, api: { [call]: () => refusal(code) } });
      await pick(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
      await userEvent.click(page.getByRole("radio", { name: kinds.insurance }));
      await userEvent.click(page.getByRole("button", { name: "Save" }));
      const error = getByCss("[role=dialog] [role=alert]");
      await expect.element(error).toHaveTextContent(ERRORS[code].message);
    });
  });
});
