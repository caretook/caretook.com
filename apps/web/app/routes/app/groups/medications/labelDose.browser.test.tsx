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
] as const)("no dose is offered %s", async ([, options, on, strength]) => {
  if (on === "phone") onPhone();
  scanned = { ...SCANNED, strength };
  await open([ibuprofen()], options);
  await found(() => one("[data-scan-refill], [data-scan-here-line]"));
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
  await press("[data-label-dose] [data-log-dose]");
  await expect.poll(() => device.location()).toContain("/list/dose?medication=");
  await waitUntil(() => !one("[data-scan-foot]"), "the check closed");
  await userEvent.click(page.getByRole("button", { name: "Cancel" }));
  await expect.poll(() => device.location()).toBe(LIST);
});

test("from Jot, over a form it was scanned from, the Dose sheet is where it ends up, and the label's update still waits in Jot", async () => {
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
  await press("[data-label-dose] [data-log-dose]");
  await expect.poll(() => device.location()).toContain("/list/dose?medication=");
  await waitUntil(() => !one("[data-scan-foot]"), "the check closed");
  await found(() => one("[role=dialog]"));
  expect(device.location()).toContain("/list/dose?medication=");
  expect(scansNow().filter((line) => line.found && !line.added)).toHaveLength(2);
});
