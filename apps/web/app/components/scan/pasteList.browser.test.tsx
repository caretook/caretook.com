import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { afterEach, describe, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearFlagOverrides, setFlagOverride } from "~/lib/app-shell/flags";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { clearUndo } from "~/lib/medications/passUndo";
import * as medicationWorld from "~/routes/app/groups/medications/medicationWorld";
import * as providerWorld from "~/routes/app/groups/providers/providerWorld";
import * as setupLayout from "~/routes/app/groups/setup/layout/route";
import * as setupMedications from "~/routes/app/groups/setup/medications/route";
import * as setupContacts from "~/routes/app/groups/setup/providers/route";
import { renderWithDevice } from "../../../test/device";
import { TEST_GROUP } from "../../../test/fixtures";
import { found, waitUntil } from "../../../test/found";
import { madeUpPdf } from "../../../test/madeUpPdf";

// "Paste a list" on the website, which can't scan: the one button in every place Scan is in the apps, and the
// same sorting. Nothing pasted is kept or written before its own Save. What each page says is the rules' own
// tests' (packages/data/src/domain/scan).

/** A portal's table as copied: a tab between cells. */
const TABLE = MEDICATION_PAGES.find((one) => one.id === "TablePasted")!
  .lines.map((line) => line.text)
  .join("\n");
const LABEL = SCAN_LABELS.find((one) => one.id === "A")!
  .lines.map((line) => line.text)
  .join("\n");
const TEAM = [
  "Ines Sample, DO",
  "Neurology",
  "555-555-0102",
  "",
  "• Robin Placeholder, PA-C",
  "555-555-0103",
].join("\n");

const pasteButton = () => page.getByRole("button", { name: "Paste a list or use a PDF", exact: true });
/** Puts the text in the paste box, as a paste does, and sorts it. */
const paste = async (text: string) => {
  const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-scan-paste]"));
  await userEvent.fill(page.elementLocator(box), text);
  await userEvent.click(page.getByRole("button", { name: "Sort it" }));
};
const reviewRows = () =>
  [...document.querySelectorAll("[data-scan-review] [data-scan-row]")].map((row) =>
    row.getAttribute("data-scan-row"),
  );
/** Everything the browser keeps beyond memory, and the page's history state. */
const kept = () => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]);

afterEach(() => {
  clearUndo();
  closeQuickEntry();
});

describe("Paste a list, on the website", () => {
  test("Add medication: a pasted list is checked and saved together, and nothing pasted is kept before that", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    const aspirin = () =>
      device.query("SELECT id FROM medication WHERE name = 'Aspirin' AND deleted_at IS NULL", []);
    await userEvent.click(pasteButton());
    // The website has no camera, no photo and no notice: the box, and a PDF.
    await waitUntil(() => !!document.querySelector('[data-scan-screen="paste"]'), "the paste view");
    expect(document.querySelector("[data-scan-photo]")).toBeNull();
    expect(document.querySelector<HTMLInputElement>("[data-scan-file]")?.accept).toBe("application/pdf");
    await paste(TABLE);
    // Lisinopril 10 mg is in the group; the page says Warfarin was stopped.
    // The page has a Status column, so none of its rows opens ticked: the person ticks what they have looked at.
    await expect.poll(reviewRows).toEqual(["unticked", "unticked", "unticked"]);
    await userEvent.click(await found(() => page.getByRole("checkbox", { name: /^Aspirin 81 mg/ }).query()));
    expect(await aspirin()).toHaveLength(0);
    expect(kept()).not.toMatch(/aspirin|warfarin/i);

    await userEvent.click(page.getByRole("button", { name: /^Add 1 / }));
    await expect.poll(async () => (await aspirin()).length).toBe(1);
  });

  test("Add medication: a label's words pasted alone fill the form, as a scan does", async () => {
    const { field, FORM, LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(pasteButton());
    await paste(LABEL);
    await userEvent.click(await found(() => page.getByRole("button", { name: "Done" }).query()));
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(field("strength")?.value).toBe("10 mg");
    expect(FORM()?.querySelector('[data-scanned] [name="name"]')).not.toBeNull();
  });

  test("Add medication: a PDF with text of its own gives the same review, and a picture is refused in words", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(pasteButton());
    const pick = async (pdf: Blob) => {
      const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-file]"));
      const files = new DataTransfer();
      files.items.add(new File([pdf], "list.pdf", { type: "application/pdf" }));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    await pick(madeUpPdf([[]]));
    await expect
      .poll(() => document.querySelector("[data-scan-screen] [role=alert]")?.textContent)
      .toContain("This PDF is a picture");
    await pick(
      madeUpPdf([
        [
          { x: 0, top: 0, text: "Lisinopril 10 mg tablet" },
          { x: 0, top: 24, text: "Take 1 tablet by mouth daily" },
          { x: 0, top: 48, text: "Aspirin 81 mg tablet" },
          { x: 0, top: 72, text: "Take 1 tablet by mouth daily" },
        ],
      ]),
    );
    // Lisinopril 10 mg is in the group.
    await expect.poll(reviewRows).toEqual(["unticked", "ticked"]);
  });

  test("Add contact: a pasted care team is checked and saved together", async () => {
    const { ADD_PROVIDER, directory, FORM, PROVIDER_ROUTES, PROVIDERS_URL } = providerWorld;
    const device = await renderWithDevice({
      route: PROVIDER_ROUTES,
      url: PROVIDERS_URL,
      fixtures: directory(),
    });
    await userEvent.click(await found(ADD_PROVIDER));
    await waitUntil(() => !!FORM(), "the add sheet");
    await userEvent.click(pasteButton());
    await paste(TEAM);
    await expect.poll(reviewRows).toEqual(["ticked", "ticked"]);
    await userEvent.click(page.getByRole("button", { name: /^Add 2 / }));
    await expect
      .poll(async () =>
        (
          await device.query<{ name: string }>(
            "SELECT name FROM provider WHERE deleted_at IS NULL AND (name LIKE '% Sample, DO' OR name LIKE 'Robin %') ORDER BY name",
            [],
          )
        ).map((row) => row.name),
      )
      .toEqual(["Ines Sample, DO", "Robin Placeholder, PA-C"]);
  });

  test.for([
    ["medications", setupMedications, "[data-medication-form]"],
    ["contacts", setupContacts, "[data-provider-form]"],
  ] as const)("setup's %s step has the button, and it opens the paste box", async ([step, module, form]) => {
    const path = step === "medications" ? "medications" : "providers";
    await renderWithDevice({
      route: [
        {
          path: "/app/groups/:groupId/setup",
          module: setupLayout,
          children: [{ path: `/app/groups/:groupId/setup/${path}`, module }],
        },
      ],
      url: `/app/groups/${TEST_GROUP.id}/setup/${path}`,
      role: "owner",
    });
    await waitUntil(() => !!document.querySelector(form), "the form");
    await userEvent.click(pasteButton());
    await waitUntil(() => !!document.querySelector("[data-scan-paste]"), "the paste box");
  });

  test("with the list scan switched off, no place has the button, and the label scan's flag brings none back", async () => {
    onTestFinished(clearFlagOverrides);
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    const buttons = () => document.querySelectorAll("[data-scan-button]").length;
    // Add medication's: there, gone with the flag, and back with it.
    await expect.element(pasteButton()).toBeVisible();
    setFlagOverride("listScan", false);
    await expect.poll(buttons).toBe(0);
    setFlagOverride("labelScan", false);
    setFlagOverride("listScan", true);
    await expect.element(pasteButton()).toBeVisible();
  });

  test("with the list scan switched off, Jot's box has no button", async () => {
    onTestFinished(clearFlagOverrides);
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: LIST,
      frame: true,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
    const jots = page.getByRole("button", { name: "Paste a list, a label or a page, or use a PDF" });
    await expect.element(jots).toBeVisible();
    setFlagOverride("listScan", false);
    await expect.poll(() => document.querySelectorAll("[data-scan-button]").length).toBe(0);
  });

  test("with the list scan switched off, Add contact has no button", async () => {
    onTestFinished(clearFlagOverrides);
    const { ADD_PROVIDER, directory, FORM, PROVIDER_ROUTES, PROVIDERS_URL } = providerWorld;
    await renderWithDevice({ route: PROVIDER_ROUTES, url: PROVIDERS_URL, fixtures: directory() });
    await userEvent.click(await found(ADD_PROVIDER));
    await waitUntil(() => !!FORM(), "the add sheet");
    await expect.element(pasteButton()).toBeVisible();
    setFlagOverride("listScan", false);
    await expect.poll(() => document.querySelectorAll("[data-scan-button]").length).toBe(0);
  });

  test("Jot: its button pastes, and what is pasted shows as a card", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: LIST,
      frame: true,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
    await userEvent.click(
      page.getByRole("button", { name: "Paste a list, a label or a page, or use a PDF" }),
    );
    await paste(TEAM);
    await expect
      .poll(() => document.querySelector<HTMLElement>("[data-quick-scan]")?.dataset.quickScan)
      .toBe("contacts");
  });
});
