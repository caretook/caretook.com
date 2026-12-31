import type { ScannedMedication } from "@caretook/data/domain";
import type { DeviceOptions, DeviceRoute } from "../../../../../test/device";
import type { ListedMedications } from "~/components/medications/MedicationListReview";

import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { MedicationLabelCheck } from "~/components/medications/MedicationLabelCheck";
import { listedMedications } from "~/components/medications/MedicationListReview";
import { appUrls } from "~/lib/app-shell/appUrls";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { dropWaitingScans, scansNow } from "~/lib/scan/waitingScans";
import { undoAction } from "~/lib/app-shell/recentActions";
import { SHEET_LINK_STATE } from "~/lib/timeline/timelineSheet";
import { renderWithDevice } from "../../../../../test/device";
import { at, fx } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { capture, onPhone } from "../../../../../test/standInCapture";
import { scanClock } from "../../../../../test/scanClock";
import { fieldsRead, turnLabel } from "../../../../../test/turnLabel";
import { SCAN_LABELS } from "@caretook/data/scan-labels";
import { GROUP, LIST, MEDICATION_ROUTES, RECIPIENT, world } from "./medicationWorld";

vi.mock("@capacitor/core", () => import("../../../../../test/standInCapture"));
vi.mock("@capacitor/app", () => ({
  App: { addListener: () => Promise.resolve({ remove: () => Promise.resolve() }) },
}));
vi.mock("capacitor-secure-storage-plugin", () => import("../../../../../test/emptyKeychain"));
vi.mock("@powersync/capacitor", async () => ({
  PowerSyncDatabase: (await import("@powersync/web")).PowerSyncDatabase,
}));

// A dose logged from the check of a scanned label, in the apps. Everything is made up.

const SCANNED: ScannedMedication = {
  name: "Ibuprofen",
  nameRead: null,
  strength: "200 mg",
  form: null,
  directions: null,
  quantity: null,
  refillsLeft: null,
  rxNumber: null,
  lastFilledOn: null,
  type: "otc",
  schedule: null,
  prescriberName: null,
  pharmacyName: null,
};
const hoursAgo = (hours: number) => {
  // eslint-disable-next-line caretook/no-wall-clock -- the limits count back from the device's own clock
  const time = new Date();
  time.setTime(time.getTime() - hours * 3_600_000);
  return at(time);
};
const ibuprofen = (more: Partial<Parameters<typeof fx.medication>[0]> = {}) =>
  fx.medication({
    name: "Ibuprofen",
    strength: "200 mg",
    dose: "1 tablet",
    schedule: { type: "asNeeded", maxPerDay: 4, minMinutes: 360 },
    ...more,
  });

const saved = vi.fn();
const shown = vi.fn();
let scanned = SCANNED;
let inJot = false;
/** The check as its scanner opens it, with what the group has now. */
function Check() {
  const [current, setCurrent] = useState<ListedMedications["current"] | null>(null);
  const [open, setOpen] = useState(true);
  const navigate = useNavigate();
  useEffect(() => void listedMedications(GROUP, []).then((now) => setCurrent(now.current)), []);
  if (!current || !open) return null;
  return (
    <MedicationLabelCheck
      scanned={scanned}
      current={current}
      providers={[]}
      shown={inJot ? shown : undefined}
      onDoseSheet={(id) => void navigate(appUrls.medicationListDose(GROUP, id), { state: SHEET_LINK_STATE })}
      onSaved={() => {
        saved();
        setOpen(false);
      }}
      onMore={vi.fn()}
      onCancel={() => setOpen(false)}
    />
  );
}
const ROUTES: DeviceRoute[] = [
  ...MEDICATION_ROUTES,
  { path: "/app/groups/:groupId/label-check", module: { default: Check } },
];
const open = async (fixtures: DeviceOptions["fixtures"], options: Partial<DeviceOptions> = {}) => {
  const device = await renderWithDevice({
    route: ROUTES,
    url: `/app/groups/${GROUP}/label-check`,
    role: "caretaker",
    fixtures: [RECIPIENT, fixtures!],
    ...options,
  });
  await found(() => one("[data-scan-foot]"));
  return device;
};
const one = (css: string) => document.querySelector<HTMLElement>(css);
const press = async (css: string) => userEvent.click(await found(() => one(css)));
const LOG = "[data-log-as-needed]";
const correctRefills = async () => {
  await press("[data-scan-also] summary");
  await press('[data-scan-row-field="refillsLeft"] button');
  await userEvent.fill(await found(() => one('[data-scan-box="refillsLeft"]')), "7");
  await press("[data-scan-done]");
};
/** The refills each waiting label's check was left with. */
const refillsKept = () =>
  scansNow().flatMap(({ kept }) => kept?.medicationLabel?.map(({ values }) => values.refillsLeft) ?? []);
const given = (device: Awaited<ReturnType<typeof open>>, medicationId: string) =>
  device.query<{ id: string }>(
    `SELECT id FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL
     AND json_extract(details, '$.medicationId') = ?`,
    [medicationId],
  );

beforeEach(() => {
  vi.clearAllMocks();
  capture.reset();
  scanned = SCANNED;
  inJot = false;
});

test("a label with nothing new logs one dose with one tap on the check's own button, closes, and Undo takes it back", async () => {
  onPhone();
  const medication = ibuprofen();
  const device = await open([
    medication,
    fx.dose({ medicationId: medication.id, occurredAt: hoursAgo(30 * 24) }),
  ]);
  // Older than the days the due doses are read from.
  await expect.poll(() => one("[data-label-dose-last]")?.textContent).toMatch(/\d/);
  // A scan logs nothing by itself.
  expect(await given(device, medication.id)).toHaveLength(1);
  await press(`[data-scan-foot] ${LOG}`);
  await expect.poll(() => given(device, medication.id)).toHaveLength(2);
  await expect.poll(() => saved.mock.calls.length).toBe(1);
  await userEvent.click(page.getByRole("button", { name: "Undo" }));
  await expect.poll(() => given(device, medication.id)).toHaveLength(1);
});

test("too soon after the last one, it asks over the check first, and logs only on the yes", async () => {
  onPhone();
  const medication = ibuprofen();
  const device = await open([medication, fx.dose({ medicationId: medication.id, occurredAt: hoursAgo(1) })]);
  await press(`[data-scan-foot] ${LOG}`);
  const anyway = page.getByRole("button", { name: "Log anyway" });
  await expect.element(anyway).toBeVisible();
  expect(await given(device, medication.id)).toHaveLength(1);
  await userEvent.click(anyway);
  await expect.poll(() => given(device, medication.id)).toHaveLength(2);
});

test("with an update waiting, the check stays after the dose with its Undo inside, and Update still writes", async () => {
  onPhone();
  scanned = { ...SCANNED, refillsLeft: 2 };
  const medication = ibuprofen({ refillsLeft: 3 });
  const device = await open([medication]);
  await press(`[data-label-dose] ${LOG}`);
  await expect.poll(() => given(device, medication.id)).toHaveLength(1);
  await press("[data-label-dose-undo]");
  await expect.poll(() => given(device, medication.id)).toHaveLength(0);
  // Until the screen counts it gone, a second dose would be too soon.
  await device.settle();
  await press(`[data-label-dose] ${LOG}`);
  await found(() => one("[data-label-dose-undo]"));
  expect(saved).not.toHaveBeenCalled();
  await press("[data-scan-update]");
  await expect
    .poll(() => device.query("SELECT refills_left FROM medication WHERE id = ?", [medication.id]))
    .toEqual([{ refills_left: 2 }]);
  expect(await given(device, medication.id)).toHaveLength(1);
});

test("of two alike, the dose is of the one whose button is tapped", async () => {
  onPhone();
  const [first, second] = [
    ibuprofen({ directions: "1 tablet for pain" }),
    ibuprofen({ directions: "2 tablets at night" }),
  ];
  const device = await open([first, second]);
  await press(`[data-label-dose="${second.id}"] ${LOG}`);
  await expect.poll(() => given(device, second.id)).toHaveLength(1);
  expect(await given(device, first.id)).toHaveLength(0);
  // Its Undo is its own: the other still has its button.
  expect(one(`[data-label-dose="${first.id}"] ${LOG}`)).not.toBeNull();
});

test("only an as-needed medicine with neither limit says no warning can come", async () => {
  onPhone();
  await open([ibuprofen({ schedule: { type: "asNeeded" } })]);
  await found(() => one("[data-label-dose-no-limits]"));
});

test("in Jot the dose's Undo is the line's own", async () => {
  onPhone();
  inJot = true;
  const medication = ibuprofen();
  const device = await open([medication]);
  await press(`[data-scan-foot] ${LOG}`);
  await expect.poll(() => shown.mock.calls.length).toBe(1);
  await undoAction((shown.mock.calls[0]![0] as { id: string }).id);
  await expect.poll(() => given(device, medication.id)).toHaveLength(0);
});

test.for([
  ["on the website", {}, "web", "200 mg"],
  ["to someone who can't log", { role: "viewer" }, "phone", "200 mg"],
  ["of another strength", {}, "phone", "400 mg"],
  ["of a medicine not on the list", {}, "phone", "200 mg", "Naproxen"],
] as const)("no dose is offered %s", async ([, options, on, strength, name = "Ibuprofen"]) => {
  if (on === "phone") onPhone();
  scanned = { ...SCANNED, name, strength };
  await open([ibuprofen()], options);
  await found(() => one("[data-scan-save]"));
  expect(one("[data-label-doses]")).toBeNull();
  expect(one(LOG)).toBeNull();
});

test("nor while its name is still to check", async () => {
  onPhone();
  scanned = { ...SCANNED, doubt: ["name"] };
  await open([ibuprofen()]);
  await found(() => one('[data-scan-ask="name"]'));
  expect(one("[data-label-doses]")).toBeNull();
});

test("a scheduled medicine scanned from Add medication opens the Dose sheet on it, and closing that is back at the list", async () => {
  onPhone();
  scanClock();
  onTestFinished(dropWaitingScans);
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    role: "caretaker",
    fixtures: [world()],
  });
  await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(
    8,
    SCAN_LABELS.find(({ id }) => id === "A")!,
  );
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  // Corrected in the check: the label waits in Jot with it, for the update still to be made.
  await correctRefills();
  await press("[data-label-dose] [data-log-dose]");
  await expect.poll(() => device.location()).toContain("/list/dose?medication=");
  await waitUntil(() => !one("[data-scan-foot]"), "the check closed");
  await userEvent.click(page.getByRole("button", { name: "Cancel" }));
  await expect.poll(() => device.location()).toBe(LIST);
  expect(refillsKept()).toEqual(["7"]);
});

test("nor of a medicine renamed on another device while the check is open", async () => {
  onPhone();
  const medication = ibuprofen();
  const device = await open([medication]);
  await found(() => one(`[data-scan-foot] ${LOG}`));
  await device.sync(ibuprofen({ id: medication.id, name: "Naproxen" }));
  await waitUntil(() => !one(LOG), "Log a dose went");
});

test("nor while an answered strength is opened again", async () => {
  onPhone();
  scanned = { ...SCANNED, doubt: ["strength"] };
  await open([ibuprofen()]);
  await userEvent.click(page.getByRole("button", { name: "200 mg" }));
  await found(() => one(`[data-scan-foot] ${LOG}`));
  await userEvent.click(page.getByRole("button", { name: /strength/i }));
  await waitUntil(() => !one(LOG), "Log a dose went");
});

/** Two bottles scanned from Add medication, the scheduled one's check open in Jot over the form. */
const jotOver = async (typed?: string) => {
  onPhone();
  scanClock();
  onTestFinished(dropWaitingScans);
  onTestFinished(closeQuickEntry);
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
  });
  if (typed) {
    await userEvent.fill(await found(() => one('[data-medication-form] [name="name"]')), typed);
    // Out of the box: its suggestions cover the Scan button.
    await userEvent.tab();
  }
  const inScan = (name: string) =>
    page.elementLocator(one("[data-scan-screen]")!).getByRole("button", { name, exact: true });
  await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(
    8,
    SCAN_LABELS.find(({ id }) => id === "A")!,
  );
  await userEvent.click(inScan("Done, scan another"));
  await expect.poll(() => document.querySelectorAll("[data-scan-kept]").length).toBe(1);
  await expect
    .poll(() => (capture.show(SCAN_LABELS.find(({ id }) => id === "B")), fieldsRead()))
    .toBeGreaterThan(5);
  await userEvent.click(inScan("Done"));
  const all = await found(() => one("[data-scan-review]") ?? one("[data-quick-check-all]"));
  if (all.matches("[data-quick-check-all]")) await userEvent.click(all);
  // The newest first: the other bottle's check is left for later.
  await press("[data-scan-skip]");
  return device;
};

/** A bottle the group has all of, kept in Add medication's scanner and opened from its list. */
const keptBottle = async () => {
  onPhone();
  scanClock();
  onTestFinished(dropWaitingScans);
  onTestFinished(closeQuickEntry);
  // All the label says, the group has.
  const medication = ibuprofen({
    name: "Lisinopril",
    strength: "10 mg",
    quantity: "30",
    refillsLeft: 2,
    rxNumber: "6104427",
    lastFilledOn: "2026-12-04",
  });
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: `${LIST}/new`,
    frame: true,
    role: "caretaker",
    fixtures: [RECIPIENT, medication],
  });
  await userEvent.click(page.getByRole("button", { name: "Scan", exact: true }));
  await expect.poll(() => capture.running).toBe(true);
  await turnLabel(
    8,
    SCAN_LABELS.find(({ id }) => id === "A")!,
  );
  await userEvent.click(page.getByRole("button", { name: "Done, scan another", exact: true }));
  await press("[data-scan-kept]");
  return { device, medication };
};

test("a kept bottle opened from the form's scanner stays open after the dose, with its Undo in it", async () => {
  const { device, medication } = await keptBottle();
  await press(`[data-scan-foot] ${LOG}`);
  await expect.poll(() => given(device, medication.id)).toHaveLength(1);
  await press("[data-label-dose-undo]");
  await expect.poll(() => given(device, medication.id)).toHaveLength(0);
  await device.settle();
  await press(`[data-label-dose] ${LOG}`);
  await found(() => one("[data-label-dose-undo]"));
  // Left with its dose given, the label waits for nothing more.
  await press("[data-scan-foot] [data-scan-save]");
  await expect.poll(() => scansNow().filter((line) => !line.added)).toHaveLength(0);
});

test("one corrected after its dose waits with the correction", async () => {
  const { device, medication } = await keptBottle();
  await press(`[data-scan-foot] ${LOG}`);
  await expect.poll(() => given(device, medication.id)).toHaveLength(1);
  await found(() => one("[data-label-dose-undo]"));
  await press('[data-scan-row-field="refillsLeft"] button');
  await userEvent.fill(await found(() => one('[data-scan-box="refillsLeft"]')), "7");
  await press("[data-scan-done]");
  await press("[data-scan-foot] button");
  await expect.poll(refillsKept).toEqual(["7"]);
  expect(scansNow().filter((line) => !line.added)).toHaveLength(1);
});

test("one looked at before its dose, with nothing changed either time, waits for nothing more", async () => {
  const { device, medication } = await keptBottle();
  await found(() => one(`[data-scan-foot] ${LOG}`));
  await press("[data-scan-foot] button");
  await press("[data-scan-kept]");
  await press(`[data-scan-foot] ${LOG}`);
  await expect.poll(() => given(device, medication.id)).toHaveLength(1);
  await found(() => one("[data-label-dose-undo]"));
  await press("[data-scan-foot] [data-scan-save]");
  await expect.poll(() => scansNow().filter((line) => !line.added)).toHaveLength(0);
});

test("one to be added as a new one after its dose, and left at its question, still waits", async () => {
  const { device, medication } = await keptBottle();
  await press(`[data-scan-foot] ${LOG}`);
  await expect.poll(() => given(device, medication.id)).toHaveLength(1);
  await found(() => one("[data-label-dose-undo]"));
  await press("[data-scan-add-new]");
  await found(() => one("[data-scan-ask]"));
  await press("[data-scan-foot] button");
  await waitUntil(() => !one("[data-scan-foot]"), "the check closed");
  expect(scansNow().filter((line) => !line.added)).toHaveLength(1);
});

test("from Jot, over a form it was scanned from, the Dose sheet is where it ends up, and the label's update still waits in Jot", async () => {
  const device = await jotOver();
  await correctRefills();
  await press("[data-label-dose] [data-log-dose]");
  await expect.poll(() => device.location()).toContain("/list/dose?medication=");
  await waitUntil(() => !one("[data-scan-foot]"), "the check closed");
  await found(() => one("[role=dialog]"));
  expect(device.location()).toContain("/list/dose?medication=");
  expect(scansNow().filter((line) => line.found && !line.added)).toHaveLength(2);
  expect(refillsKept()).toContain("7");
});

test("from Jot, over a form with words typed in it, the form asks before it is left, and keeps them", async () => {
  const device = await jotOver("Typed by hand");
  await press("[data-label-dose] [data-log-dose]");
  await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
  expect(one('[data-medication-form] [name="name"]')).toHaveProperty("value", "Typed by hand");
  expect(device.location()).toBe(`${LIST}/new`);
});
