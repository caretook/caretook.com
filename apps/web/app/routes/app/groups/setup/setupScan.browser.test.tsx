import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { capture, onPhone } from "../../../../../test/standInCapture";
import * as layout from "./layout/route";
import * as medications from "./medications/route";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => ({
  SecureStoragePlugin: {
    get: () => Promise.reject(new Error("Item with given key does not exist")),
    keys: () => Promise.resolve({ value: [] }),
  },
}));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// Scan label on setup's medication step: the same scan as Add medication's
// (medications/medicationScan.browser.test.tsx), on the page's short form.

const field = (name: string) =>
  document.querySelector<HTMLInputElement>(`[data-medication-form] [name="${name}"]`);

const setup = async () => {
  onPhone();
  capture.reset();
  const device = await renderWithDevice({
    route: [
      {
        path: "/app/groups/:groupId/setup",
        module: layout,
        children: [{ path: "/app/groups/:groupId/setup/medications", module: medications }],
      },
    ],
    url: `/app/groups/${TEST_GROUP.id}/setup/medications`,
    role: "owner",
  });
  await waitUntil(() => !!field("name"), "the form");
  return device;
};

test("a scanned list is added above setup's form, and Undo takes it away", async () => {
  await setup();
  const table = MEDICATION_PAGES.find((one) => one.id === "TablePasted")!;
  const added = () =>
    [...document.querySelectorAll("[data-setup-added] li")].map((one) => one.textContent ?? "").join(" | ");
  await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
  capture.still = { lines: [...table.lines], barcodes: [], pages: 1, pagesRead: 1 };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  const files = new DataTransfer();
  files.items.add(new File([blob!], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));

  // A new group has none of them. The page has a Status column, so no row opens ticked: the two current ones are ticked by hand.
  await userEvent.click(await found(() => page.getByRole("checkbox", { name: /^Lisinopril 10 mg/ }).query()));
  await userEvent.click(page.getByRole("checkbox", { name: /^Aspirin 81 mg/ }));
  await userEvent.click(await found(() => page.getByRole("button", { name: /^Add 2 / }).query()));
  await expect.poll(added).toContain("Lisinopril");
  expect(added()).toContain("Aspirin");
  expect(added()).not.toContain("Warfarin");
  expect(field("name")?.value).toBe("");

  const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
  await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
  await expect.poll(added).toBe("");
});

test("a scan fills setup's form, what the short form leaves out included, and the next form is empty", async () => {
  const device = await setup();
  expect(field("refillsLeft")).toBeNull();
  await userEvent.fill(await found(() => field("dose")), "1 tablet");

  await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  capture.show(SCAN_LABELS[0]);
  await expect.poll(() => document.querySelectorAll('[data-scan-field="read"]').length).toBe(9);
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await expect.poll(() => field("name")?.value).toBe("Lisinopril");
  expect(field("dose")?.value).toBe("1 tablet");
  expect(field("refillsLeft")?.value).toBe("2");

  await userEvent.click(page.getByRole("button", { name: "Add medication" }));
  await expect.poll(() => field("name")?.value).toBe("");
  expect(field("refillsLeft")).toBeNull();
  expect(
    await device.query("SELECT refills_left, rx_number FROM medication WHERE name = 'Lisinopril'", []),
  ).toEqual([{ refills_left: 2, rx_number: "6104427" }]);
});
