import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import * as medicationWorld from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";
import { found } from "../../../test/found";
import { madeUpPdf } from "../../../test/madeUpPdf";

// The website's PDF reader is a chunk fetched on first use. Offline, or after a release, it can't be had: the
// screen says so and stays as it is, with its paste box, and the page isn't reloaded for it.
vi.mock("~/lib/scan/webPdf", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

test("a PDF picked when its reader can't be fetched is refused in words, and the text can still be pasted", async () => {
  const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
  await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    role: "caretaker",
    fixtures: [world()],
  });
  await userEvent.click(page.getByRole("button", { name: "Paste a list or use a PDF", exact: true }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-file]"));
  const files = new DataTransfer();
  files.items.add(
    new File([madeUpPdf([[{ x: 0, top: 0, text: "Aspirin 81 mg tablet" }]])], "list.pdf", {
      type: "application/pdf",
    }),
  );
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await found(() => document.querySelector("[data-scan-screen] [role=alert]"));
  expect(window.optionalChunks).toBe(0);
  expect(document.querySelector("[data-scan-paste]")).not.toBeNull();
});
