import { GROUP_STORAGE_LIMIT, MAX_FILE_BYTES, MAX_FILE_SIZE_TEXT } from "@caretook/data/domain";
import { ERRORS } from "@caretook/data/errors";
import { profile as profileText, profilePages } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { refusal } from "../../../../../test/api";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { drawnJpeg } from "./documentsWorld";
import { openProfile, PROFILE_URL } from "./profileWorld";

// Adding a document: a writer picks a file and says what it is; the device
// prepares and encrypts it, and only ciphertext reaches the store. Files over
// the cap, types we don't take and a full group are refused with nothing
// stored; offline, Add and Save are disabled.

const NEW_URL = appUrls.newDocument(TEST_GROUP.id);
const { kinds, refused, sheet } = profilePages.text.documents;

const kind = (name: string) => page.getByRole("radio", { name });
const nameField = () => page.getByRole("textbox", { name: profilePages.text.documents.sheet.name });
const save = () => page.getByRole("button", { name: "Save" });
const sheetError = () => getByCss("[role=dialog] [role=alert]");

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

const isJpeg = (bytes: Uint8Array) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

/** Fill the sheet with `file` as an insurance card and save it. */
const addInsuranceCard = async (file: File) => {
  await pick(file);
  await userEvent.click(kind(kinds.insurance));
  await userEvent.click(save());
};

describe("adding a document", () => {
  test("a writer adds a photo as an insurance card: it shows with its preview, and the store holds only ciphertext", async () => {
    const device = await openProfile({ url: NEW_URL });
    await pick(new File([await drawnJpeg(640, 400)], "card.jpg", { type: "image/jpeg" }));

    // The name follows the kind until it's typed over; then it stays.
    await userEvent.click(kind(kinds.id));
    await expect.element(nameField()).toHaveValue(kinds.id);
    await userEvent.click(kind(kinds.insurance));
    await expect.element(nameField()).toHaveValue(kinds.insurance);
    await userEvent.clear(nameField());
    await userEvent.type(nameField(), "Example Mutual card");
    await userEvent.click(kind(kinds.other));
    await userEvent.click(kind(kinds.insurance));
    await expect.element(nameField()).toHaveValue("Example Mutual card");
    await userEvent.click(save());

    const row = getByCss("[data-section=documents] [data-document-kind=insurance]");
    await expect
      .element(getByCss("[data-document-name]", { within: row }))
      .toHaveTextContent("Example Mutual card");
    await expect.element(getByCss("[data-document-preview]", { within: row })).toBeVisible();
    const img = row.element().querySelector("img");
    await expect.poll(() => img?.complete && img.naturalWidth > 0).toBe(true);
    await expect.poll(() => document.querySelector("[data-document-form]")).toBeNull();
    // It arrived, so no toast says it's still on its way (once the screen settles, one queued at the close shows).
    await device.settle();
    expect(document.body.textContent).not.toContain(sheet.notYetHere);

    const [stored] = device.server.documents.documents;
    expect(stored).toMatchObject({ kind: "insurance", state: "ready", mime: "image/jpeg" });
    expect(device.server.documents.objects.size).toBe(2);
    for (const bytes of device.server.documents.objects.values()) expect(isJpeg(bytes)).toBe(false);
  });

  test("an add confirmed on the server that hasn't reached the device in time closes the sheet and says it's on its way", async () => {
    // The server takes it, but the ready row never syncs down.
    const device = await openProfile({ url: NEW_URL, api: { "documents.confirm": () => null } });
    // Only `Date` is faked: the wait for the row runs out as the test moves the clock.
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
    await expect
      .poll(() => {
        vi.advanceTimersByTime(1_000);
        return document.querySelector("[data-document-form]");
      })
      .toBeNull();
    await expect.element(page.getByText(sheet.notYetHere)).toBeVisible();
    expect(device.calls.of("documents.confirm")).toHaveLength(1);
    expect(document.querySelector("[data-section=documents] [data-document-kind=insurance]")).toBeNull();
  });

  test("a file over the cap and an SVG are refused on the device, with nothing sent", async () => {
    const device = await openProfile({ url: NEW_URL });
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(new TextEncoder().encode("%PDF-1.4\n"));
    await addInsuranceCard(new File([big], "scan.pdf", { type: "application/pdf" }));
    await expect
      .element(sheetError())
      .toHaveTextContent(refused.tooLarge.replace("{{maxFileSize}}", MAX_FILE_SIZE_TEXT));

    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4"/></svg>';
    await pick(new File([svg], "card.svg", { type: "image/svg+xml" }));
    await userEvent.click(save());
    await expect.element(sheetError()).toHaveTextContent(refused.notAllowedType);

    expect(device.calls.of("documents.begin")).toEqual([]);
    expect(device.server.documents.objects.size).toBe(0);
  });

  test("a group past its limit is refused with the service's words, and nothing is stored", async () => {
    const device = await openProfile({ url: NEW_URL, documents: [{ kind: "other", name: "Old scan" }] });
    const [old] = device.server.documents.documents;
    if (!old) throw new Error("No seeded document");
    old.fileBytes = GROUP_STORAGE_LIMIT;
    await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
    await expect.element(sheetError()).toHaveTextContent(ERRORS["documentService:groupFull"].message);
    expect(device.server.documents.documents).toHaveLength(1);
    expect(device.server.documents.objects.size).toBe(2);
  });

  test("a store refusing the upload says the upload failed, and logs its status", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const device = await openProfile({ url: NEW_URL });
    device.server.documents.refusePuts = 403;
    await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
    await expect.element(sheetError()).toHaveTextContent(refused.uploadFailed);
    const [begun] = device.server.documents.documents;
    expect(error).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${begun?.id}.*\\b403\\b`)));
    expect(device.calls.of("documents.confirm")).toEqual([]);
  });

  test("with no file store set up, it says so", async () => {
    await openProfile({
      url: NEW_URL,
      api: { "documents.begin": () => refusal("documentService:storageUnavailable") },
    });
    await addInsuranceCard(new File([await drawnJpeg()], "card.jpg", { type: "image/jpeg" }));
    await expect
      .element(sheetError())
      .toHaveTextContent(ERRORS["documentService:storageUnavailable"].message);
  });
});

describe("offline", () => {
  test("the band's Add is disabled and says it needs a connection", async () => {
    await openProfile({ url: PROFILE_URL, connected: false });
    const add = await found(() => document.querySelector<HTMLButtonElement>("button[data-add-document]"));
    expect(add.disabled).toBe(true);
    expect(document.querySelector("a[data-add-document]")).toBeNull();
    expect(document.getElementById(add.getAttribute("aria-describedby") ?? "")?.textContent?.trim()).toBe(
      profileText.text.needsConnection,
    );
  });

  test("the sheet's Save is disabled", async () => {
    await openProfile({ url: NEW_URL, connected: false });
    await expect.element(kind(kinds.insurance)).toBeInTheDocument();
    await expect.element(save()).toBeDisabled();
  });
});
