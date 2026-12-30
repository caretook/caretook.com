import { scan as scanText } from "@caretook/data/i18n";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { afterEach, describe, expect, onTestFinished, test, vi } from "vitest";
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
import { pasteText } from "../../../test/pasteText";

// "Paste a list" on the website, which can't scan: the one button in every place Scan is in the apps, the one
// sheet it opens (paste, drop or choose a PDF, read at once) and the same sorting. Nothing pasted is kept or written before its own Save. What each page says is the rules' own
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

const sayDirections = async () =>
  userEvent.click(
    page.elementLocator(
      await found(() =>
        document.querySelector<HTMLElement>(
          "[data-scan-now] [data-scan-ask$=-directions] [data-scan-answer=yes]",
        ),
      ),
    ),
  );
const pasteButton = () => page.getByRole("button", { name: "Paste or use a PDF", exact: true });
/** A paste on the sheet: it is read at once, with no button after it. */
const paste = pasteText;
const sheet = () => document.querySelector<HTMLElement>("[data-scan-sheet]");
const pdfOf = (pdf: Blob) => new File([pdf], "list.pdf", { type: "application/pdf" });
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
    // The website has no camera, no photo and no notice: the sheet, named for its place, and a PDF.
    await waitUntil(() => !!sheet(), "the sheet");
    expect(document.querySelector("[data-scan-photo]")).toBeNull();
    expect(document.querySelector<HTMLInputElement>("[data-scan-file]")?.accept).toBe("application/pdf");
    await expect.element(page.getByRole("heading", { name: "Add from a list or a label" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Choose PDF" })).toBeVisible();
    // The promise of where the words go is there, and nothing to press after a paste.
    expect(document.querySelector("[data-scan-privacy]")).not.toBeNull();
    expect(document.querySelector('[data-scan-way="read"]')).toBeNull();
    expect(document.querySelector("[data-scan-said] [role=alert]")).toBeNull();
    // A modal the size of what it holds, never the whole screen.
    const step = await found(() => document.querySelector<HTMLElement>("dialog[data-scan-modal]"));
    expect(step.getBoundingClientRect().height).toBeLessThan(window.innerHeight * 0.8);
    expect(step.getBoundingClientRect().width).toBeLessThan(window.innerWidth);
    // The title has the focus, not the box: a phone's keyboard stays down.
    await expect.poll(() => document.activeElement?.tagName).toBe("H2");
    await paste(TABLE);
    // Lisinopril 10 mg is in the group; the page says Warfarin was stopped.
    // Aspirin's directions weren't read, and its tick doesn't stand for them.
    await expect.poll(reviewRows).toEqual(["ticked", "unticked", "unticked"]);
    expect(await aspirin()).toHaveLength(0);
    expect(kept()).not.toMatch(/aspirin|warfarin/i);

    await userEvent.click(page.getByRole("button", { name: /^Add 1 / }));
    await expect.poll(async () => (await aspirin()).length).toBe(1);
  });

  test("Add medication: a label's words pasted alone go to its quick check, and on to the form, as a scan does", async () => {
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
    await userEvent.click(await found(() => document.querySelector("[data-scan-more]")));
    await expect.poll(() => field("name")?.value).toBe("Lisinopril");
    expect(field("strength")?.value).toBe("10 mg");
    expect(FORM()?.querySelector('[data-scanned] [name="name"]')).not.toBeNull();
  });

  test("Add medication: text typed by hand grows the box and is read on Read it, and words pasted among it wait", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(pasteButton());
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[data-scan-paste]"));
    expect(box.rows).toBe(1);
    await userEvent.fill(page.elementLocator(box), "Lisinopril 10 mg tablet");
    await expect.poll(() => box.rows).toBeGreaterThan(1);
    // Pasted where words are being mended, more words are only more words.
    await pasteText("Aspirin 81 mg tablet", box);
    expect(document.querySelector("[data-scan-review]")).toBeNull();
    expect(document.querySelector("[data-scan-fields]")).toBeNull();
    // Words with no medication in them: said in one sentence, with the hint that fits a paste, never a photo's.
    await userEvent.fill(page.elementLocator(box), "Call the plumber on Tuesday\nBuy bread");
    await userEvent.click(page.getByRole("button", { name: "Read it" }));
    const saidNow = () => document.querySelector("[data-scan-said] [role=alert]")?.textContent ?? "";
    await expect.poll(saidNow).toContain(scanText.text.medication.nothing);
    expect(saidNow()).toContain(scanText.text.paste.hint);
    expect(saidNow()).not.toContain(scanText.text.photoHint);
    await userEvent.fill(page.elementLocator(box), TABLE);
    await userEvent.click(page.getByRole("button", { name: "Read it" }));
    await expect.poll(reviewRows).toEqual(["ticked", "unticked", "unticked"]);
  });

  test("Add medication: a paste too long to read whole is read in no part, and the sheet says so", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(pasteButton());
    // Its last line, past what is read at once, is the one that says the rest was stopped.
    const long = [
      ...Array.from({ length: 1000 }, () => "Aspirin 81 mg tablet"),
      "STOP taking both medicines",
    ];
    await paste(long.join("\n"));
    await found(() => document.querySelector("[data-scan-screen] [role=alert]"));
    expect(document.querySelector("[data-scan-review]")).toBeNull();
    expect(document.querySelector("[data-scan-paste]")).not.toBeNull();
  });

  test("Add medication: on a touch screen, which takes no drop, the sheet asks for none", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    const real = window.matchMedia.bind(window);
    const media = vi
      .spyOn(window, "matchMedia")
      .mockImplementation((query) =>
        query === "(pointer: coarse)" ? ({ matches: true } as MediaQueryList) : real(query),
      );
    onTestFinished(() => media.mockRestore());
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(pasteButton());
    const area = await found(() => document.querySelector<HTMLElement>("[data-scan-drop]"));
    expect(area.textContent).toContain("Paste it, or choose a PDF");
    expect(area.textContent).not.toContain("drop");
  });

  test("Add medication: a PDF dropped on the sheet is read at once", async () => {
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: `${LIST}/new`,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(pasteButton());
    const area = await found(() => document.querySelector<HTMLElement>("[data-scan-drop]"));
    const files = new DataTransfer();
    files.items.add(
      pdfOf(
        madeUpPdf([
          [
            { x: 0, top: 0, text: "Lisinopril 10 mg tablet" },
            { x: 0, top: 24, text: "Take 1 tablet by mouth daily" },
            { x: 0, top: 48, text: "Aspirin 81 mg tablet" },
            { x: 0, top: 72, text: "Take 1 tablet by mouth daily" },
          ],
        ]),
      ),
    );
    area.dispatchEvent(new DragEvent("dragover", { dataTransfer: files, bubbles: true, cancelable: true }));
    await expect.poll(() => area.dataset.scanDrop).toBe("over");
    area.dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true, cancelable: true }));
    // Aspirin's directions are asked first; Lisinopril, which the group has, waits behind that card.
    await expect.poll(reviewRows).toEqual(["ticked"]);
    expect(document.querySelector("[data-scan-at]")?.textContent).toBe("1 of 2");
    await sayDirections();
    await expect.poll(reviewRows).toEqual(["unticked", "ticked"]);
    expect(document.querySelector("[data-scan-now]")?.textContent).toContain("Lisinopril");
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
      files.items.add(pdfOf(pdf));
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    };
    await pick(madeUpPdf([[]]));
    // Said in the area, in the place of "Reading starts by itself.", so nothing under it moves.
    await expect
      .poll(() => document.querySelector("[data-scan-said] [role=alert]")?.textContent)
      .toContain("This PDF is a picture");
    // Named a PDF, and none by its bytes: the website takes nothing else, so no photo is offered.
    await pick(new Blob(["made-up words"]));
    await expect
      .poll(() => document.querySelector("[data-scan-said] [role=alert]")?.textContent)
      .toBe(scanText.text.paste.notPdf);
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
    // Aspirin's directions are asked first; Lisinopril, which the group has, waits behind that card.
    await expect.poll(reviewRows).toEqual(["ticked"]);
    expect(document.querySelector("[data-scan-at]")?.textContent).toBe("1 of 2");
    await sayDirections();
    await expect.poll(reviewRows).toEqual(["unticked", "ticked"]);
    expect(document.querySelector("[data-scan-now]")?.textContent).toContain("Lisinopril");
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
  ] as const)("setup's %s step has the button, and it opens the sheet", async ([step, module, form]) => {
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
    await expect.element(page.getByRole("button", { name: "PDF or photo", exact: true })).toBeVisible();
    setFlagOverride("listScan", false);
    await expect.poll(() => document.querySelectorAll("[data-quick-file]").length).toBe(0);
    // And a list pasted is typing again.
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[name=quickEntry]"));
    await pasteText(TABLE, box);
    expect(document.querySelector("[data-quick-line]")).toBeNull();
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

  test("Jot: a list pasted into its box, and a PDF picked, are lines, with no second box to paste in", async () => {
    onTestFinished(clearFlagOverrides);
    // As it is where files are no documents: with those on, files picked together are one paper.
    setFlagOverride("paperwork", false);
    const { LIST, MEDICATION_ROUTES, world } = medicationWorld;
    await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: LIST,
      frame: true,
      role: "caretaker",
      fixtures: [world()],
    });
    await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
    const box = await found(() => document.querySelector<HTMLTextAreaElement>("[name=quickEntry]"));
    const lines = () =>
      [...document.querySelectorAll<HTMLElement>("[data-quick-line]")].map((one) => one.dataset.quickLine);
    await pasteText(TEAM, box);
    await expect.poll(lines).toEqual(["contacts"]);
    // The website scans nothing: a file, and no camera.
    expect(document.querySelector("[data-scan-button]")).toBeNull();
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-quick-file-input]"));
    expect(input.accept).toBe("application/pdf");
    const files = new DataTransfer();
    files.items.add(pdfOf(madeUpPdf([[]])));
    files.items.add(
      pdfOf(
        madeUpPdf([
          [
            { x: 0, top: 0, text: "Lisinopril 10 mg tablet" },
            { x: 0, top: 24, text: "Take 1 tablet by mouth daily" },
            { x: 0, top: 48, text: "Aspirin 81 mg tablet" },
            { x: 0, top: 72, text: "Take 1 tablet by mouth daily" },
          ],
        ]),
      ),
    );
    input.files = files.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    // Newest first; the one that is a picture says why on its line.
    await expect.poll(lines).toEqual(["medicationList", "refused", "contacts"]);
    expect(document.querySelector('[data-quick-line="refused"]')?.textContent).toContain(
      "This PDF is a picture",
    );
  });
});
