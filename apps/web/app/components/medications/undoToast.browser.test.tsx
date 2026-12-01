import { DEFAULT_UNITS } from "@caretook/data/schema";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { QuickEntryBox } from "~/components/quick-entry";
import { savedText } from "~/components/quick-entry/quickEntryCards";
import { dismissToast, toast } from "~/components/ui";
import { clearRecentActions, recentActions, recordAction } from "~/lib/app-shell/recentActions";
import { endUndo, isOffered, offerUndo, UNDO_MS, undoSnapshot } from "~/lib/medications/passUndo";
import { renderWithDevice } from "../../../test/device";
import { fixClock, waitUntil } from "../../../test/found";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import { offerUndoToast } from ".";

// A dose's Undo toast beside the offers made after it, shown as toasts or
// lines: each keeps its own Undo, which takes back only its own rows.

const MEDICATION = fx.medication({ name: "Donepezil" });
const DOSE = fx.dose({ medicationId: MEDICATION.id });
const LABEL = "Donepezil logged";

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

const toasts = () => [...document.querySelectorAll<HTMLElement>("[data-undo-toast]")];
const undoIn = (message: string) =>
  page.getByRole("alertdialog", { name: message }).getByRole("button", { name: "Undo" });
const undoButton = () => undoIn(LABEL);
const deleted = async (device: Device, kind: string) =>
  (
    await device.query<{ deleted_at: string | null }>(
      "SELECT deleted_at FROM timeline_entry WHERE kind = ?",
      [kind],
    )
  ).map((row) => row.deleted_at !== null);

/** The quick entry box on a group page, and the dose's Undo toast; returns its offer's key. */
const open = async () => {
  const device = await renderWithDevice({
    element: <QuickEntryBox groupId={TEST_GROUP.id} units={DEFAULT_UNITS} />,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    fixtures: [MEDICATION, DOSE],
  });
  offerUndoToast(TEST_GROUP.id, LABEL, [DOSE.id]);
  await expect.element(undoButton()).toBeVisible();
  return { device, key: undoSnapshot()?.key ?? "" };
};

afterEach(() => clearRecentActions());

describe("a dose's Undo toast", () => {
  test("stays when a quick entry line is saved, and each Undo takes back only its own", async () => {
    const { device } = await open();
    await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), "bp 120/80");
    await waitUntil(() => !!document.querySelector("[data-quick-card=vital]"), "the card");
    await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));

    await expect.poll(() => document.querySelector("[data-pass-undo-label]")?.textContent).toBe(savedText(1));
    await expect.element(undoButton()).toBeVisible();

    await userEvent.click(page.getByCss("[data-pass-undo-button]"));
    await expect.poll(() => deleted(device, "vital")).toEqual([true]);
    expect(await deleted(device, "dose")).toEqual([false]);
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
  });

  test("an offer shown as a line, and it, each stay beside the other", async () => {
    const { device } = await open();
    offerUndo({ groupId: TEST_GROUP.id, label: "Morning logged", doseIds: ["x"], place: "quickEntry" });
    await expect.element(page.getByText("Morning logged")).toBeVisible();
    offerUndoToast(TEST_GROUP.id, "Second", ["y"]);
    await expect.element(page.getByRole("alertdialog", { name: "Second" })).toBeVisible();
    await expect.element(page.getByText("Morning logged")).toBeVisible();
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
    await expect.element(page.getByText("Morning logged")).toBeVisible();
  });

  test("its time up and no newer offer (hover held it), it stays and its Undo works", async () => {
    const { device, key } = await open();
    endUndo(key);
    await device.settle();
    expect(toasts().map((el) => el.hasAttribute("data-exiting"))).toEqual([false]);
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
  });

  test("two doses' toasts show together; each Undo takes back only its own", async () => {
    const { device } = await open();
    const second = fx.dose({ medicationId: MEDICATION.id });
    await device.sync(second);
    offerUndoToast(TEST_GROUP.id, "Second", [second.id]);
    await expect.element(undoIn("Second")).toBeVisible();
    await expect.element(undoButton()).toBeVisible();
    const gone = async () =>
      (
        await device.query<{ id: string }>(
          "SELECT id FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NOT NULL",
        )
      ).map(({ id }) => id);
    await userEvent.click(undoButton());
    await expect.poll(gone).toEqual([DOSE.id]);
    await expect.poll(() => toasts().length).toBe(1);
    await userEvent.click(undoIn("Second"));
    await expect.poll(async () => (await gone()).sort()).toEqual([DOSE.id, second.id].sort());
  });

  test("a dose's, then a quick entry line's: each Undo takes back only its own rows", async () => {
    const { device } = await open();
    const note = fx.note({ text: "Slept well" });
    await device.sync(note);
    offerUndoToast(TEST_GROUP.id, "Saved", [], [note.id]);
    await expect.element(undoIn("Saved")).toBeVisible();
    await expect.element(undoButton()).toBeVisible();
    await userEvent.click(undoIn("Saved"));
    await expect.poll(() => deleted(device, "note")).toEqual([true]);
    expect(await deleted(device, "dose")).toEqual([false]);
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
  });

  test("a line's toast that waited behind newer ones still undoes it past its first 20 s", async () => {
    const { device } = await open();
    const note = fx.note({ text: "Slept well" });
    await device.sync(note);
    fixClock();
    offerUndoToast(TEST_GROUP.id, "Saved", [], [note.id]);
    const newer = ["One", "Two", "Three"].map((message) => toast({ message, timeout: null }));
    await expect.element(page.getByRole("alertdialog", { name: "Three" })).toBeVisible();
    expect(undoIn("Saved").query()).toBeNull();
    await vi.advanceTimersByTimeAsync(UNDO_MS + 1000);
    for (const id of newer) dismissToast(id);
    await expect.element(undoIn("Saved")).toBeVisible();
    await userEvent.click(undoIn("Saved"));
    await expect.poll(() => deleted(device, "note")).toEqual([true]);
  });

  test("a line's offer ends when its toast goes; a dose's stays a recent action", async () => {
    const { key } = await open();
    offerUndoToast(TEST_GROUP.id, "Saved", [], ["n"]);
    const line = undoSnapshot()?.key ?? "";
    for (const name of ["Saved", LABEL])
      await userEvent.click(page.getByRole("alertdialog", { name }).getByRole("button", { name: "Dismiss" }));
    await expect.poll(() => toasts()).toEqual([]);
    expect([isOffered(line), isOffered(key)]).toEqual([false, true]);
  });

  test("another kind of action's toast shows beside it", async () => {
    const { device } = await open();
    recordAction({ groupId: TEST_GROUP.id, label: "Other", undo: () => Promise.resolve({ ok: true }) });
    await expect.element(undoIn("Other")).toBeVisible();
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).toEqual(["Other", LABEL]);
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
    await expect.element(undoIn("Other")).toBeVisible();
  });

  test("goes when the recent actions are cleared (sign-out)", async () => {
    await open();
    clearRecentActions();
    await expect.poll(() => toasts()).toEqual([]);
  });
});
