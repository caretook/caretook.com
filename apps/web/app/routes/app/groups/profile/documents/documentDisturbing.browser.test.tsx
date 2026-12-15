import { profilePages } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { TEST_GROUP } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { openProfile, rowsFor } from "../profileWorld";

// A marked photo shown with Show stays shown only under the reason it was
// shown for: a reason changed elsewhere puts the warning back with the new
// reason. Fictional drawn images only, on the stand-in server and store.

const PHOTO = {
  id: "6c1d5f20-9b32-4d8f-8e22-1b2c3d4e5f71",
  kind: "other",
  name: "Rash photo",
  disturbingReason: "Skin rash",
} as const;
const NEW_REASON = "Open wound";

const text = profilePages.text.documents.disturbing;
const sheet = () => document.querySelector("[role=dialog] [data-document-view]");
const image = () => sheet()?.querySelector<HTMLImageElement>("img[data-document-image]") ?? null;
const reasonShown = () =>
  sheet()?.querySelector("[data-disturbing-warning] [data-disturbing-reason]")?.textContent ?? null;

describe("the opened file's disturbing warning", () => {
  test("a reason changed elsewhere while the picture is shown hides it behind the new reason", async () => {
    const device = await openProfile({ url: appUrls.document(TEST_GROUP.id, PHOTO.id), documents: [PHOTO] });
    await expect.poll(reasonShown).toBe(PHOTO.disturbingReason);
    await userEvent.click(page.getByRole("button", { name: text.show }));
    await found(image);

    const stored = device.server.documents.documents.find((d) => d.id === PHOTO.id);
    expect(stored).toBeDefined();
    stored!.disturbingReason = NEW_REASON;
    await device.sync(rowsFor(device.server, "owner"));

    await expect.poll(reasonShown).toBe(NEW_REASON);
    expect(image()).toBeNull();
  });
});
