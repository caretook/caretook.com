import type { DeviceOptions } from "../../../../../test/device";
import type { FixtureLabel } from "@caretook/data/scan-labels";

import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fx } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { capture, onPhone } from "../../../../../test/standInCapture";
import {
  dialogButton,
  field,
  FORM,
  formTabMarker,
  LIST,
  MEDICATION_ROUTES,
  pickerChip,
  SHEET,
  showFormTab,
  submit,
  world,
} from "./medicationWorld";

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

// Scan label on Add medication: a made-up label in front of a stand-in camera
// fills the form, marked, and nothing is written until Save. What each label
// says is the rules' own test's (packages/data/src/domain/scan).

const label = (id: string) => SCAN_LABELS.find((one) => one.id === id)!;
/** A label with these lines more. */
const withLines = (id: string, ...lines: string[]): Pick<FixtureLabel, "lines"> => ({
  lines: [...label(id).lines, ...lines.map((text) => ({ text, size: "body" as const }))],
});
const open = async (options: Partial<DeviceOptions> = {}) => {
  onPhone();
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    role: "caretaker",
    fixtures: [world()],
    ...options,
  });
  return device;
};
const scanButton = () => page.getByRole("button", { name: "Scan label" });
const read = () => document.querySelectorAll('[data-scan-field="read"]').length;
/** Scans what the camera is shown until `fields` have ticked, then Done. */
const scan = async (fields: number, ...shown: Parameters<typeof capture.show>) => {
  await userEvent.click(scanButton());
  await expect.poll(() => capture.running).toBe(true);
  // A barcode's table may still be on its way: what's in view is said again, as the camera does.
  await expect.poll(() => (capture.show(...shown), read())).toBe(fields);
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan closed");
};
const marked = () =>
  [...(FORM()?.querySelectorAll<HTMLElement>("[data-scanned]") ?? [])].map(
    (one) => one.querySelector<HTMLElement>("[name]")?.getAttribute("name") ?? "?",
  );
const scheduleIs = () => FORM()?.querySelector<HTMLInputElement>('[name="scheduleType"]:checked')?.value;
const saved = (device: Awaited<ReturnType<typeof open>>, name: string) =>
  device.query<Record<string, unknown>>("SELECT * FROM medication WHERE name = ?", [name]);

beforeEach(() => capture.reset());

describe("Scan label", () => {
  test("fills and marks the fields, writes nothing until Save, and keeps what was typed", async () => {
    const device = await open();
    await userEvent.fill(await found(() => field("strength")), "10 mg daily");
    await userEvent.fill(await found(() => field("dose")), "1 tablet");
    await scan(10, withLines("A", "DR. MIRA LARK"));

    expect(field("name")?.value).toBe("Lisinopril");
    expect(field("strength")?.value).toBe("10 mg daily");
    expect(field("dose")?.value).toBe("1 tablet");
    expect(field("form")?.value).toBe("tablet");
    expect(field("directions")?.value).toBe("TAKE 1 TABLET BY MOUTH ONCE DAILY IN THE MORNING");
    expect(field("refillsLeft")?.value).toBe("2");
    expect(field("lastFilledOn")?.value).toBe("2026-12-04");
    expect(scheduleIs()).toBe("scheduled");
    expect(FORM()?.querySelector('[data-scanned="proposed"]')?.textContent).toContain("Proposed: check it");
    expect(marked()).toContain("name");
    expect(marked()).not.toContain("strength");
    expect(formTabMarker("Details")).toBe("content");
    expect(formTabMarker("Refills")).toBe("content");
    // The contact there is, and a new one that isn't written yet.
    expect(pickerChip("prescriber")).toContain("Dr. Mira Lark");
    expect(pickerChip("pharmacy")).toContain("Maple Example Pharmacy");
    const pharmacies = () =>
      device.query("SELECT id FROM provider WHERE name = 'Maple Example Pharmacy'", []);
    expect(await pharmacies()).toHaveLength(0);
    expect(await saved(device, "Lisinopril")).toHaveLength(1);

    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "Lisinopril")).length).toBe(2);
    expect(await pharmacies()).toHaveLength(1);
  });

  // Three letters off: too far for one listed name to be clearly it (one or two would be, `nearDrug`).
  test("a name on no list fills as read with the nearest to pick, and saves as it stands; other words leave the schedule unknown", async () => {
    const device = await open();
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text
        .replace("LISINOPRIL", "HYDRXCHLXRXTHIAZIDE")
        .replace("ONCE DAILY IN THE MORNING", "AS DIRECTED"),
    }));
    await scan(8, { lines });
    expect(field("name")?.value).toBe("HYDRXCHLXRXTHIAZIDE");
    expect(marked()).toContain("name");
    const offered = () => FORM()?.querySelector("[data-name-read]");
    expect(offered()?.textContent).toContain("Hydrochlorothiazide");
    expect(scheduleIs()).toBe("unknown");
    // One tap takes a pick, and the picks go.
    await userEvent.click(page.getByRole("button", { name: "Hydrochlorothiazide", exact: true }));
    expect(field("name")?.value).toBe("Hydrochlorothiazide");
    await expect.poll(offered).toBeNull();
    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "Hydrochlorothiazide")).length).toBe(1);
  });

  // The user, 2026-12-24: "We should flag when we aren't certain not show a green check."
  test("directions read from rows cut at their start fill as read with a ? in the scan and on the form", async () => {
    await open();
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text.replace("TAKE 1 TABLET BY MOUTH", "AKE 1 TABLET BY MOUTH"),
    }));
    await userEvent.click(scanButton());
    await expect.poll(() => capture.running).toBe(true);
    await expect
      .poll(() => (capture.show({ lines }), document.querySelector('[data-scan-field="doubt"]')?.textContent))
      .toContain("read, but not sure");
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await waitUntil(() => !document.querySelector("[data-scan-screen]"), "the scan closed");
    expect(field("directions")?.value).toBe("AKE 1 TABLET BY MOUTH ONCE DAILY IN THE MORNING");
    const mark = field("directions")?.closest("[data-scanned]");
    expect(mark?.getAttribute("data-scanned")).toBe("doubt");
    expect(mark?.textContent).toContain("Not sure: check it");
    // The name was read whole: its own mark, no doubt.
    expect(field("name")?.closest("[data-scanned]")?.getAttribute("data-scanned")).toBe("scanned");
  });

  test("a name read right that no list holds is kept as read, and Save takes it", async () => {
    const device = await open();
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text.replace("LISINOPRIL", "QWERTYZOL"),
    }));
    await scan(8, { lines });
    expect(field("name")?.value).toBe("QWERTYZOL");
    expect(FORM()?.querySelector("[data-name-read]")).toBeNull();
    await userEvent.click(submit());
    await expect.poll(async () => (await saved(device, "QWERTYZOL")).length).toBe(1);
  });

  test("a supplement named by a salt's word fills as read; a salt's word alone leaves the box empty and is shown", async () => {
    await open();
    const named = (name: string) =>
      label("A").lines.map((line) => ({ ...line, text: line.text.replace("LISINOPRIL", name) }));
    await scan(8, { lines: named("MAGNESIUM") });
    expect(field("name")?.value).toBe("MAGNESIUM");
    await scan(8, { lines: named("HCL") });
    expect(field("name")?.value).toBe("");
    expect(FORM()?.querySelector("[data-name-read]")?.textContent).toContain("HCL");
  });

  test("a time added by its button stays when the label is scanned again", async () => {
    await open();
    const lines = label("A").lines.map((line) => ({
      ...line,
      text: line.text.replace("ONCE DAILY IN THE MORNING", "TWICE DAILY"),
    }));
    await scan(9, { lines });
    // The button sends no input event: the tap itself is the person's change to the schedule.
    await userEvent.click(page.getByRole("button", { name: "Add a time" }));
    const added = page.getByRole("button", { name: "Remove time 1" });
    await expect.element(added).toBeInTheDocument();
    await scan(9, { lines });
    await expect.element(added).toBeInTheDocument();
  });

  test("a box's barcode fills the name, strength, form and type", async () => {
    await open();
    const table = new Blob(["# made up\n55555444\tExampril ER\t25 mg\ttablet\totc\n"]);
    const real = window.fetch.bind(window);
    vi.spyOn(window, "fetch").mockImplementation((input, init) =>
      input === "/barcodes.bin"
        ? Promise.resolve(new Response(table.stream().pipeThrough(new CompressionStream("gzip"))))
        : real(input, init),
    );
    onTestFinished(() => void vi.restoreAllMocks());
    await scan(3, undefined, { kind: "ean13", value: "0355555444015" });
    expect(field("name")?.value).toBe("Exampril ER");
    expect(field("strength")?.value).toBe("25 mg");
    expect(field("form")?.value).toBe("tablet");
    expect(FORM()?.querySelector<HTMLInputElement>('[name="type"]:checked')?.value).toBe("otc");
  });

  test("a second label takes the first one's place, but not a correction", async () => {
    await open();
    await scan(10, withLines("A", "DR. MIRA LARK"));
    await userEvent.fill(await found(() => field("name")), "Lisinopril (mine)");
    await userEvent.keyboard("{Tab}");
    await scan(10, label("B"));
    expect(field("name")?.value).toBe("Lisinopril (mine)");
    expect(field("strength")?.value).toBe("500 mg");
    expect(field("rxNumber")?.value).toBe(label("B").fields.rxNumber);
  });

  test("a type the person chose stays through a second scan", async () => {
    await open();
    await scan(10, withLines("A", "DR. MIRA LARK"));
    await userEvent.click(page.getByRole("radio", { name: "Supplement" }));
    await scan(10, label("B"));
    expect(document.querySelector<HTMLInputElement>('input[name="type"]:checked')?.value).toBe("supplement");
  });

  test("closing asks, even long after Done", async () => {
    // The form fills over a second after the tap, as when the phone's model takes its time.
    capture.sort = async () => {
      const asked = performance.now();
      await expect.poll(() => performance.now() - asked).toBeGreaterThan(1200);
      return { failed: "timeout" };
    };
    const device = await open();
    await scan(9, label("A"));
    expect(capture.asked).toHaveLength(1);
    await showFormTab("Refills");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await found(() => dialogButton("Discard"), { message: "Discard changes?" }));
    await expect.poll(() => !SHEET() && device.location()).toBe(LIST);
  });

  test("isn't on a phone too old for it", async () => {
    capture.can = false;
    await open();
    await waitUntil(() => !!FORM(), "the add sheet");
    expect(scanButton().query()).toBeNull();
  });
});

test("the web has no Scan label", async () => {
  await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    role: "caretaker",
    fixtures: [world(), fx.group()],
  });
  await waitUntil(() => !!FORM(), "the add sheet");
  expect(scanButton().query()).toBeNull();
});
