import type { DeviceRoute } from "../../../../../../test/device";
import type { Fixture } from "../../../../../../test/fixtures";

import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../../../../test/found";
import { renderWithDevice } from "../../../../../../test/device";
import { at, entryMember, fx, medicationPass, newId, recordTag, tag } from "../../../../../../test/fixtures";
import { plain } from "../../medications/medicationWorld";
import * as timeline from "../route";
import { TIMELINE_URL } from "../timelineWorld";
import * as passSheet from "./route";

// A round logged together and the pass sheet (medications.mjs's pass log
// steps): one row on the dose filter that expands to each medication; the
// sheet opens from the row's text with each dose, saves a status and an
// amount together, adds a forgotten medication in the same round, and
// heads each dose by its medication; viewers and a deleted log's URL land on the
// timeline. The device never connects, so every write here is the offline
// one too. The sheet's form rules are passSheet.test.ts's; the fold is
// passLogs.test.ts's; the row's look is timelineStrips.browser.test.tsx's.
// The row's ⋯ menu is the entries' (Edit, Copy link, Delete for writers;
// Copy link for viewers): Edit opens the sheet, Delete removes the round with
// no confirm (every dose of the round, even under a filter showing only
// some), and its toast's Undo brings the same doses back.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/pass/:passLogId/edit", module: passSheet }],
  },
];

const LOG_PASS = medicationPass({ name: "Log", time: "06:00" });
const med = (name: string, slots: object[]) =>
  fx.medication({
    name,
    strength: "5 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots } as never,
  });
const QA = med("Qa", [{ passId: LOG_PASS.id }]);
const QB = med("Qb", [{ passId: LOG_PASS.id }]);
const QC = med("Qc", [{ passId: LOG_PASS.id }]);
const QD = med("Qd", [{ time: "13:00" }]);
const LOG = newId();
const roundDose = (m: Fixture, status: "given" | "refused") =>
  fx.dose({
    medicationId: m.id,
    status,
    occurredAt: at(new Date(Date.now() - 3 * 60_000)),
    details: JSON.stringify({
      medicationId: m.id,
      status,
      amount: "1 tablet",
      scheduledFor: "06:00",
      passId: LOG_PASS.id,
      passLogId: LOG,
    }),
  });
const DA = roundDose(QA, "given");
const DB = roundDose(QB, "given");
const DC = roundDose(QC, "refused");
const ROUND = [LOG_PASS, QA, QB, QC, QD, DA, DB, DC];

const DOSE_URL = `${TIMELINE_URL}?kind=dose`;
const SHEET_URL = `${TIMELINE_URL}/pass/${LOG}/edit`;
const row = () => document.querySelector<HTMLElement>(`main [data-pass-log="${LOG}"]`);
const rowText = () => row()?.querySelector("[data-pass-log-text]")?.textContent ?? null;
const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");
const FORM = () => SHEET()?.querySelector<HTMLFormElement>("[data-pass-log-form]") ?? null;
const fieldsets = () => FORM()?.querySelectorAll("fieldset[data-pass-dose]").length ?? 0;
const logRows = (device: { query: <T>(sql: string, p?: unknown[]) => Promise<T[]> }) =>
  device.query<{ medicationId: string; status: string; amount: string | null; live: number }>(
    "SELECT json_extract(details, '$.medicationId') AS medicationId, json_extract(details, '$.status') AS status, json_extract(details, '$.amount') AS amount, deleted_at IS NULL AS live FROM timeline_entry WHERE kind = 'dose' AND json_extract(details, '$.passLogId') = ?",
    [LOG],
  );

const open = async (role: "caretaker" | "viewer" = "caretaker", url = DOSE_URL) => {
  const device = await renderWithDevice({ route: ROUTES, url, role, fixtures: ROUND });
  if (url === DOSE_URL) await expect.poll(rowText).toBe("Log: 2 given, 1 refused");
  return device;
};
/** Tap the row's text (the open target lies over it), and wait for the sheet. */
const openSheet = async (device: Awaited<ReturnType<typeof open>>) => {
  await userEvent.click(await found(() => row()?.querySelector("[data-pass-log-text]")), { force: true });
  await expect.poll(() => device.location()).toBe(`${SHEET_URL}?kind=dose`);
  await expect.poll(fieldsets).toBeGreaterThanOrEqual(3);
};

describe("a pass log", () => {
  test("a round logged together is one row on the dose filter; expanding it lists each medication and what happened", async () => {
    await open();
    const named = [...document.querySelectorAll("main ol > li")].filter((li) =>
      ["Qa", "Qb", "Qc"].some((n) => li.textContent?.includes(n)),
    );
    expect(named).toHaveLength(1);
    await userEvent.click(await found(() => row()?.querySelector("[data-pass-log-toggle]")));
    await expect
      .poll(() => row()?.querySelector("[data-pass-log-doses]")?.hasAttribute("data-open"))
      .toBe(true);
    const lines = [...row()!.querySelectorAll("[data-pass-log-doses] li")].map(plain);
    expect(lines).toHaveLength(3);
    expect(lines).toEqual(expect.arrayContaining(["Qc 5 mg: Refused", "Qa 5 mg: Given 1 tablet"]));
    const list = row()!.querySelector("[data-pass-log-doses]")!;
    expect(list.querySelector("a")).toBeNull();
  });

  test("the pass sheet saves a status and an amount together, and the row says so", async () => {
    const device = await open();
    await openSheet(device);
    await userEvent.click(
      await found(() =>
        FORM()?.querySelector<HTMLInputElement>(`input[name="status:${DB.id}"][value="skipped"]`),
      ),
    );
    await userEvent.fill(
      await found(() => FORM()?.querySelector<HTMLInputElement>(`[name="amount:${DA.id}"]`)),
      "3 tablets",
    );
    await userEvent.click(
      await found(() => FORM()?.querySelector<HTMLButtonElement>('button[type="submit"]')),
    );
    await expect.poll(() => device.location()).toBe(DOSE_URL);
    await expect.poll(rowText).toBe("Log: 1 given, 1 skipped, 1 refused");
    const saved = await logRows(device);
    expect(saved).toEqual(
      expect.arrayContaining([
        { medicationId: QA.id, status: "given", amount: "3 tablets", live: 1 },
        { medicationId: QB.id, status: "skipped", amount: "1 tablet", live: 1 },
      ]),
    );
  });

  test("Add a medication logs it in the same round at once, a double click too; a deleted log's sheet URL is the timeline", async () => {
    const device = await open();
    await openSheet(device);
    const select = SHEET()!.querySelector<HTMLSelectElement>("[data-pass-log-add] select")!;
    await userEvent.selectOptions(select, QD.id);
    // A double click still logs one.
    await userEvent.dblClick(
      await found(() => SHEET()?.querySelector<HTMLElement>('[data-pass-log-add] button[type="submit"]')),
    );
    await expect.poll(fieldsets).toBe(4);
    expect(await logRows(device)).toEqual(
      expect.arrayContaining([{ medicationId: QD.id, status: "given", amount: "1 tablet", live: 1 }]),
    );

    await device.screen.unmount();

    // A log whose doses are all deleted: its sheet's URL is the timeline.
    const deleted = [DA, DB, DC].map((d) => ({ ...d, row: { ...d.row, deleted_at: at() } }));
    const again = await renderWithDevice({
      route: ROUTES,
      url: SHEET_URL,
      fixtures: [LOG_PASS, QA, QB, QC, QD, deleted],
    });
    await expect.poll(() => again.location()).toBe(TIMELINE_URL);
    expect(SHEET()).toBeNull();
  });

  test("each dose is headed by its medication's link; a note shows open, else folds, and saving it folded changes nothing", async () => {
    const noted = {
      ...DB,
      row: { ...DB.row, details: String(DB.row.details).replace("{", '{"note":"Took it with food",') },
    };
    const device = await renderWithDevice({
      route: ROUTES,
      url: DOSE_URL,
      fixtures: [LOG_PASS, QA, QB, QC, QD, DA, noted, DC],
    });
    // Parsed: a save may write the same details with its keys in another order.
    const stored = async () =>
      (
        await device.query<{ id: string; details: string }>(
          "SELECT id, details FROM timeline_entry WHERE kind = 'dose' ORDER BY id",
        )
      ).map(({ id, details }) => ({ id, details: JSON.parse(details) as unknown }));
    const before = await stored();
    await openSheet(device);
    const dose = (id: string) => FORM()!.querySelector<HTMLElement>(`[data-pass-dose="${id}"]`)!;
    const [first, second] = [dose(DA.id), dose(DB.id)];
    expect(first.querySelector("h3 a")?.getAttribute("href")).toContain(`/medications/${QA.id}`);
    expect(second.querySelector("textarea")?.value).toBe("Took it with food");
    expect(first.querySelector("textarea")).toBeNull();
    const sheet = SHEET()!;
    expect(
      [...sheet.querySelectorAll("button")].filter((b) =>
        /delete/i.test(`${b.textContent} ${b.getAttribute("aria-label") ?? ""}`),
      ),
    ).toEqual([]);

    await userEvent.click(
      await found(() => FORM()?.querySelector<HTMLButtonElement>('button[type="submit"]')),
    );
    await expect.poll(() => device.location()).toBe(DOSE_URL);
    expect(await stored()).toEqual(before);

    await openSheet(device);
    await userEvent.click(await found(() => dose(DA.id).querySelector<HTMLElement>("[data-pass-add-note]")));
    await expect.poll(() => document.activeElement).toBe(dose(DA.id).querySelector("textarea"));
  });

  test("a deleted medication in the round reads Removed medication, in the row and on the sheet", async () => {
    // Scrubbed as a delete leaves it: no name or strength.
    const gone = { ...QC, row: { ...QC.row, name: "", strength: null, deleted_at: at() } };
    const device = await renderWithDevice({
      route: ROUTES,
      url: DOSE_URL,
      fixtures: [LOG_PASS, QA, QB, gone, QD, DA, DB, DC],
    });
    await expect.poll(rowText).toBe("Log: 2 given, 1 refused");
    await userEvent.click(await found(() => row()?.querySelector("[data-pass-log-toggle]")));
    await expect
      .poll(() => [...row()!.querySelectorAll("[data-pass-log-doses] li")].map((li) => li.textContent))
      .toContain("Removed medication: Refused");
    await openSheet(device);
    const headings = [...FORM()!.querySelectorAll("fieldset[data-pass-dose] h3")];
    const removed = headings.find((h) => h.textContent === "Removed medication");
    expect(removed).toBeDefined();
    expect(removed?.querySelector("a")).toBeNull();
    expect(headings.some((h) => h.textContent?.includes("(removed)"))).toBe(false);
  });

  test("a viewer sees the row but no sheet link; the sheet's URL is the timeline, filters kept", async () => {
    const device = await open("viewer");
    await expect.poll(() => row()?.querySelector('a[aria-label^="Edit"]')).toBeNull();
    await userEvent.click(await found(() => row()?.querySelector("[data-pass-log-toggle]")));
    await expect
      .poll(() => row()?.querySelectorAll("[data-pass-log-doses] a[data-medication]").length)
      .toBe(3);
    await device.screen.unmount();
    const sheet = await open("viewer", `${SHEET_URL}?kind=dose`);
    await expect.poll(() => sheet.location()).toBe(DOSE_URL);
    expect(SHEET()).toBeNull();
  });
});

const actions = () => row()?.querySelector<HTMLButtonElement>('button[aria-label^="Actions for"]') ?? null;
const menuItems = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
const openMenu = async () => {
  await userEvent.click(await found(actions));
  await waitUntil(() => menuItems().length > 0, "the round's ⋯ menu");
};
/** The round's dose rows by id: who logged each, and whether it's live. */
const authors = (device: { query: <T>(sql: string, p?: unknown[]) => Promise<T[]> }) =>
  device.query<{ id: string; created_by: string | null; live: number }>(
    "SELECT id, created_by, deleted_at IS NULL AS live FROM timeline_entry WHERE kind = 'dose' AND json_extract(details, '$.passLogId') = ? ORDER BY id",
    [LOG],
  );
const REMOVED_TOAST = () => document.querySelector<HTMLElement>(`[data-pass-log-removed="${LOG}"]`);

describe("a pass log's ⋯ menu", () => {
  test("a writer's has Edit, Manage tags, Copy link and Delete; a viewer's has Copy link only", async () => {
    const device = await open();
    expect(actions()?.getAttribute("aria-label")).toMatch(/^Actions for Log log at /);
    await openMenu();
    expect(menuItems()).toEqual(["Edit", "Manage tags", "Copy link", "Delete"]);
    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !document.querySelector("[role=menu]"), "the menu closed");
    await device.screen.unmount();

    await open("viewer");
    await openMenu();
    expect(menuItems()).toEqual(["Copy link"]);
  });

  test("Edit opens the round's pass sheet", async () => {
    const device = await open();
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Edit" }));
    await expect.poll(() => device.location()).toBe(`${SHEET_URL}?kind=dose`);
    await expect.poll(fieldsets).toBe(3);
  });

  test("Delete removes every dose in the round with no confirm; the toast's Undo brings them back", async () => {
    const device = await open();
    const before = await authors(device);
    expect(before.map((r) => r.id).sort()).toEqual([DA.id, DB.id, DC.id].sort());
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    await expect.poll(row).toBeNull();
    expect(document.querySelector("dialog[open]")).toBeNull();
    const gone = await logRows(device);
    expect(gone).toHaveLength(3);
    expect(gone.every((d) => d.live === 0)).toBe(true);

    const toast = await found(REMOVED_TOAST);
    expect(toast.textContent).toContain("Log log deleted");
    await userEvent.click(
      await found(() =>
        [...(REMOVED_TOAST()?.querySelectorAll("button") ?? [])].find(
          (b) => b.textContent?.trim() === "Undo",
        ),
      ),
    );
    await expect.poll(rowText).toBe("Log: 2 given, 1 refused");
    const back = (await logRows(device)).filter((d) => d.live === 1);
    expect(back).toEqual(
      expect.arrayContaining([
        { medicationId: QA.id, status: "given", amount: "1 tablet", live: 1 },
        { medicationId: QB.id, status: "given", amount: "1 tablet", live: 1 },
        { medicationId: QC.id, status: "refused", amount: "1 tablet", live: 1 },
      ]),
    );
    expect(back).toHaveLength(3);

    // The same rows came back (no new doses), each its author's, and the
    // upload is their restore: a PATCH clearing deleted_at with the words the
    // delete scrubbed, never a new PUT.
    const ids = [DA.id, DB.id, DC.id];
    expect(await authors(device)).toEqual(before);
    const ops = (await device.queued()).filter((op) => ids.includes(op.id));
    expect(ops.some((op) => op.op === "PUT")).toBe(false);
    const undone = ops.filter((op) => op.data && "deleted_at" in op.data && op.data.deleted_at === null);
    expect(undone.map((op) => op.id).sort()).toEqual([...ids].sort());
    for (const op of undone)
      expect(JSON.parse(String(op.data?.details))).toMatchObject({ amount: "1 tablet" });
  });

  test("Undo puts the typed names on its doses back", async () => {
    const judy = entryMember(DA.id, "gave", { name: "Judy Lark" });
    const mark = entryMember(DB.id, "with", { name: "Mark Lark" });
    const device = await renderWithDevice({ route: ROUTES, url: DOSE_URL, fixtures: [...ROUND, judy, mark] });
    await expect.poll(rowText).toBe("Log: 2 given, 1 refused");
    const nameOps = async () =>
      (await device.queued())
        .filter((op) => op.id === judy.id || op.id === mark.id)
        .map((op) => ({ op: op.op, id: op.id, data: op.data }));
    const patch = (id: string, name: string) => ({ op: "PATCH", id, data: { name } });
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    await expect.poll(row).toBeNull();
    const blanked = [patch(judy.id, ""), patch(mark.id, "")];
    expect(await nameOps()).toHaveLength(2);
    expect(await nameOps()).toEqual(expect.arrayContaining(blanked));

    await userEvent.click(
      await found(() =>
        [...(REMOVED_TOAST()?.querySelectorAll("button") ?? [])].find(
          (b) => b.textContent?.trim() === "Undo",
        ),
      ),
    );
    await expect.poll(rowText).toBe("Log: 2 given, 1 refused");
    expect(await nameOps()).toHaveLength(4);
    expect(await nameOps()).toEqual(
      expect.arrayContaining([...blanked, patch(judy.id, "Judy Lark"), patch(mark.id, "Mark Lark")]),
    );
  });

  test("under a filter that shows part of the round, Delete still removes every dose in it, and Undo brings them all back", async () => {
    const AM = tag("Morning");
    const device = await renderWithDevice({
      route: ROUTES,
      url: `${DOSE_URL}&tag=${AM.id}`,
      fixtures: [...ROUND, AM, recordTag(AM.id, DA.id), recordTag(AM.id, DC.id)],
    });
    await expect.poll(rowText).toBe("Log: 1 given, 1 refused");
    await openMenu();
    await userEvent.click(page.getByRole("menuitem", { name: "Delete" }));
    await expect.poll(row).toBeNull();
    const gone = await logRows(device);
    expect(gone).toHaveLength(3);
    expect(gone.every((d) => d.live === 0)).toBe(true);

    await userEvent.click(
      await found(() =>
        [...(REMOVED_TOAST()?.querySelectorAll("button") ?? [])].find(
          (b) => b.textContent?.trim() === "Undo",
        ),
      ),
    );
    await expect.poll(async () => (await logRows(device)).filter((d) => d.live === 1).length).toBe(3);
    expect((await logRows(device)).filter((d) => d.live === 1)).toEqual(
      expect.arrayContaining([
        { medicationId: QA.id, status: "given", amount: "1 tablet", live: 1 },
        { medicationId: QB.id, status: "given", amount: "1 tablet", live: 1 },
        { medicationId: QC.id, status: "refused", amount: "1 tablet", live: 1 },
      ]),
    );
  });
});
