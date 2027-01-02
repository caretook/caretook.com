import { common } from "@caretook/data/i18n";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { MEDICATION_PAGES } from "@caretook/data/scan-pages";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../../../test/device";
import { encoded } from "../../../../../test/encoded";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { capture, onPhone } from "../../../../../test/standInCapture";
import { scanClock, whileTurning } from "../../../../../test/scanClock";
import { fieldsRead, turnLabel } from "../../../../../test/turnLabel";
import * as layout from "./layout/route";
import * as medications from "./medications/route";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));
// The phone's SQLite: the browser's, which has the same class.
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// Scan label on setup's medication step: the same scan as Add medication's
// (medications/medicationScan.browser.test.tsx), on the page's short form.

const footState = () =>
  document.querySelector<HTMLElement>("[data-setup-page] [data-setup-next]")?.dataset.setupNext;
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
  await userEvent.click(page.getByRole("button", { name: "Scan a label or a list", exact: true }));
  capture.still = { lines: [...table.lines], barcodes: [], pages: 1, pagesRead: 1 };
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 40;
  canvas.getContext("2d")!.fillRect(0, 0, 40, 40);
  const files = new DataTransfer();
  files.items.add(new File([encoded(canvas)], "photo.png", { type: "image/png" }));
  const input = await found(() => document.querySelector<HTMLInputElement>("[data-scan-photo]"));
  input.files = files.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));

  // A new group has none of them. Aspirin has no directions where the others have them: that alone holds no tick.
  await userEvent.click(await found(() => page.getByRole("button", { name: /^Add 2 / }).query()));
  await expect.poll(added).toContain("Lisinopril");
  expect(added()).toContain("Aspirin");
  // Each has its schedule to set.
  await expect
    .poll(() => document.querySelectorAll("[data-setup-added] li [data-schedule-strip]").length)
    .toBe(2);
  // The step holds something now: its foot button says so, and goes back with the Undo.
  await expect.poll(footState).toBe("next");
  expect(added()).not.toContain("Warfarin");
  expect(field("name")?.value).toBe("");

  const toast = await found(() => document.querySelector<HTMLElement>("[data-medications-scanned]"));
  await userEvent.click(page.elementLocator(toast).getByRole("button", { name: "Undo" }));
  await expect.poll(added).toBe("");
  await expect.poll(footState).toBe("skip");
});

test("a scan fills setup's form, what the short form leaves out included, and the next form is empty", async () => {
  scanClock();
  const device = await setup();
  expect(field("refillsLeft")).toBeNull();
  // The button names what to scan, over a rule; the phone scans, so nothing offers the app.
  expect(document.querySelector("[data-or-type]")).not.toBeNull();
  expect(document.querySelector("[data-get-app]")).toBeNull();
  // The dose is under More details, folded until asked for.
  await userEvent.click(getByCss("[data-medication-form] [data-more-fields]"));
  await userEvent.fill(await found(() => field("dose")), "1 tablet");

  await userEvent.click(page.getByRole("button", { name: "Scan a label or a list", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(8, SCAN_LABELS[0]!);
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
  // The label's number says a prescription: the type is the scan's guess, shown under More details, opened.
  expect(await device.query("SELECT type FROM medication WHERE name = 'Lisinopril'", [])).toEqual([
    { type: "prescription" },
  ]);
});

/** A label worn down to a medicine and its strength: a form ("TAB") alone would keep Details open. */
const NAME_ONLY = {
  lines: [{ text: "METFORMIN HCL 500 MG" }, { text: "KEEP OUT OF REACH OF CHILDREN" }],
};

test("what the person typed under a scanned label stays when the next scan reads less", async () => {
  scanClock();
  await setup();
  const scan = async (turned: () => Promise<void>) => {
    await userEvent.click(page.getByRole("button", { name: "Scan a label or a list", exact: true }));
    await expect.poll(() => capture.running).toBe(true);
    await turned();
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    await expect.poll(() => capture.running).toBe(false);
  };
  // A form with something typed in it takes the scan; an empty one's goes to its check.
  await userEvent.click(getByCss("[data-medication-form] [data-more-fields]"));
  await userEvent.fill(await found(() => field("dose")), "1 tablet");
  await scan(() => turnLabel(8, SCAN_LABELS[0]!));
  await expect.poll(() => field("name")?.value).toBe("Lisinopril");
  await userEvent.fill(await found(() => field("reason")), "Blood pressure");
  // Too little for the scan to end by itself: Done takes the two it has.
  let at = 0;
  const turn = () => capture.turn(NAME_ONLY, at++);
  await scan(() =>
    whileTurning(turn, () => expect.poll(() => (turn(), fieldsRead())).toBeGreaterThanOrEqual(2)),
  );
  await expect.poll(() => field("name")?.value).toBe("Metformin HCl");
  // Nothing on this label is a refill's or a detail's: the two stay all the same.
  expect(field("refillsLeft")?.value).toBe("");
  expect(field("reason")?.value).toBe("Blood pressure");
});

test("a bottle added from its check is first under Added, with its schedule to set, until the next add", async () => {
  scanClock();
  await setup();
  const names = () =>
    [...document.querySelectorAll("[data-setup-added] [data-medication-name]")].map((one) => one.textContent);
  /** One typed in. */
  const add = async (name: string) => {
    await userEvent.fill(await found(() => field("name")), name);
    // The names suggested close.
    await userEvent.keyboard("{Escape}");
    await userEvent.click(page.getByRole("button", { name: "Add medication" }));
    await expect.poll(names).toContain(name);
    await expect.poll(() => field("name")?.value).toBe("");
  };
  await add("Examplol");
  await userEvent.click(page.getByRole("button", { name: "Scan a label or a list", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(8, SCAN_LABELS[0]!);
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  const review = await found(() => document.querySelector<HTMLElement>("[data-scan-review]"));
  await userEvent.click(
    page.elementLocator(review).getByRole("button", { name: "Add medication", exact: true }),
  );
  const strip = () => document.querySelector("[data-setup-added] li:first-child [data-schedule-strip]");
  await found(strip);
  expect(names()).toHaveLength(2);
  expect(names()[0]).toContain("Lisinopril");
  await add("Samplozole");
  expect(document.querySelector("[data-setup-added] [data-schedule-strip]")).toBeNull();
  // Skipped, it can still be set from its row.
  await userEvent.click(await found(() => document.querySelector("[data-setup-added] [data-set-schedule]")));
  await found(() => document.querySelector("[data-setup-added] [data-schedule-strip]"));
});

test("a scanned schedule the times of day can't say is shown as its words, then as what the person makes of it", async () => {
  scanClock();
  await setup();
  await userEvent.click(getByCss("[data-medication-form] [data-more-fields]"));
  await userEvent.fill(await found(() => field("dose")), "1 tablet");
  await userEvent.click(page.getByRole("button", { name: "Scan a label or a list", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  const label = SCAN_LABELS[0]!;
  await turnLabel(8, {
    ...label,
    lines: label.lines.map((line) => ({
      ...line,
      text: line.text.replace(/(ONCE|EVERY) .*$/, "EVERY 8 HOURS"),
    })),
  });
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await expect.poll(() => field("name")?.value).toBe("Lisinopril");
  const words = () => document.querySelector("[data-schedule-in-details]")?.textContent;
  expect(words()).toContain("Every 8 hours");
  const scans = words();

  // Looked at and closed again, the Next dose calendar has changed nothing: the words are still the scan's.
  const calendar = () => document.querySelector('[role="application"]');
  const openCalendar = async () => {
    await userEvent.click(
      page.getByRole("button", { name: new RegExp(`^${textOf(common)("kit.chooseDate")}`) }).first(),
    );
    await waitUntil(() => !!calendar(), "the calendar");
  };
  await openCalendar();
  await userEvent.keyboard("{Escape}");
  await waitUntil(() => !calendar(), "the calendar closed");
  expect(words()).toBe(scans);
  // A day picked in it is a change, though the calendar stands outside the form.
  await openCalendar();
  await userEvent.keyboard("{ArrowRight}{Enter}");
  await expect.poll(words).not.toBe(scans);

  // Changed by hand, they are what will be saved: hours not typed yet say nothing.
  await userEvent.fill(await found(() => field("everyHours")), "");
  await expect.poll(words).not.toContain("Every");
  await userEvent.fill(await found(() => field("everyHours")), "6");
  await expect.poll(words).toContain("Every 6 hours");
  // With no med times yet it opens on 8:00. A time added or removed by its button alone sends no input event.
  await userEvent.click(page.getByRole("radio", { name: "At set times" }));
  await expect.poll(words).toContain("8:00");
  const one = words();
  await userEvent.click(page.getByRole("button", { name: "Add a time" }));
  await expect.poll(words).not.toBe(one);
  await userEvent.click(page.getByRole("button", { name: "Remove time 2" }));
  await expect.poll(words).toBe(one);
  await userEvent.click(page.getByRole("radio", { name: "As needed" }));
  await expect.poll(words).toContain("As needed");
});
