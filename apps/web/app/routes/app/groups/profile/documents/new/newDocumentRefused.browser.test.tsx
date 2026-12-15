import { ERRORS } from "@caretook/data/errors";
import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { refusal } from "../../../../../../../test/api";
import { TEST_GROUP } from "../../../../../../../test/fixtures";
import { found } from "../../../../../../../test/found";
import { getByCss } from "../../../../../../../test/locators";
import { drawnJpeg } from "../../documentsWorld";
import { openProfile } from "../../profileWorld";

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
