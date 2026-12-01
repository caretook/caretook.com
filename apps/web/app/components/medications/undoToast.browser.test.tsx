import { DEFAULT_UNITS } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { QuickEntryBox } from "~/components/quick-entry";
import { savedText } from "~/components/quick-entry/quickEntryCards";
import { dismissToast, queue } from "~/components/ui/toastQueue";
import { clearRecentActions, recentActions, recordAction } from "~/lib/app-shell/recentActions";
import { endUndo, isOffered, offerUndo, undoSnapshot } from "~/lib/medications/passUndo";
import { renderWithDevice } from "../../../test/device";
import { waitUntil } from "../../../test/found";
import { fx, TEST_GROUP } from "../../../test/fixtures";
import { offerUndoToast } from ".";

// A dose's Undo toast beside the offers made after it: a newer offer shown
// elsewhere (the quick entry box's line, a Given all's) takes it down, the
// dose still recorded; without one it stays and its Undo works.

const MEDICATION = fx.medication({ name: "Donepezil" });
const DOSE = fx.dose({ medicationId: MEDICATION.id });
const LABEL = "Donepezil logged";

type Device = Awaited<ReturnType<typeof renderWithDevice>>;

const toasts = () => [...document.querySelectorAll<HTMLElement>("[data-undo-toast]")];
const undoButton = () => page.getByRole("alertdialog", { name: LABEL }).getByRole("button", { name: "Undo" });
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
  test("goes when a quick entry line is saved; the dose stays, and the line has its own Undo", async () => {
    const { device, key } = await open();
    await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), "bp 120/80");
    await waitUntil(() => !!document.querySelector("[data-quick-card=vital]"), "the card");
    await userEvent.click(page.getByRole("button", { name: "Save", exact: true }));

    await expect.poll(() => toasts()).toEqual([]);
    await expect.poll(() => document.querySelector("[data-pass-undo-label]")?.textContent).toBe(savedText(1));
    expect(await deleted(device, "dose")).toEqual([false]);
    // Still a recent action.
    expect(isOffered(key)).toBe(true);

    await userEvent.click(page.getByRole("button", { name: "Undo", exact: true }));
    await expect.poll(() => deleted(device, "vital")).toEqual([true]);
    expect(await deleted(device, "dose")).toEqual([false]);
  });

  test("can't be undone from the moment a newer offer is made", async () => {
    const { device } = await open();
    const button = undoButton().element() as HTMLElement;
    offerUndo({ groupId: TEST_GROUP.id, label: "Morning logged", doseIds: ["x"] });
    // The same tick: still fading, or gone.
    button.click();
    await expect.poll(() => toasts()).toEqual([]);
    await device.settle();
    expect(await deleted(device, "dose")).toEqual([false]);
  });

  test("its time up and no newer offer (hover held it), it stays and its Undo works", async () => {
    const { device, key } = await open();
    endUndo(key);
    await device.settle();
    expect(toasts().map((el) => el.hasAttribute("data-exiting"))).toEqual([false]);
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
  });

  test("its time up, a newer offer then takes it down", async () => {
    const { key } = await open();
    endUndo(key);
    offerUndo({ groupId: TEST_GROUP.id, label: "Morning logged", doseIds: ["x"] });
    await expect.poll(() => toasts()).toEqual([]);
  });

  test("another kind of action leaves it: it comes back once that one's toast goes", async () => {
    const { device } = await open();
    recordAction({ groupId: TEST_GROUP.id, label: "Other", undo: () => Promise.resolve({ ok: true }) });
    await expect.poll(() => toasts()).toEqual([]);
    expect(recentActions(TEST_GROUP.id).map((a) => a.label)).toEqual(["Other", LABEL]);
    dismissToast(queue.visibleToasts[0]?.key ?? "");
    await userEvent.click(undoButton());
    await expect.poll(() => deleted(device, "dose")).toEqual([true]);
  });

  test("waiting behind another toast, a newer offer takes it down there", async () => {
    await open();
    recordAction({ groupId: TEST_GROUP.id, label: "Other", undo: () => Promise.resolve({ ok: true }) });
    await expect.poll(() => toasts()).toEqual([]);
    offerUndo({ groupId: TEST_GROUP.id, label: "Morning logged", doseIds: ["x"] });
    dismissToast(queue.visibleToasts[0]?.key ?? "");
    await expect.poll(() => queue.visibleToasts).toEqual([]);
  });

  test("a newer toast replaces it, and it doesn't come back", async () => {
    const { device } = await open();
    offerUndoToast(TEST_GROUP.id, "Second", ["x"]);
    await expect.poll(() => toasts().map((el) => el.getAttribute("data-exiting"))).toEqual([null]);
    await expect.element(page.getByRole("alertdialog", { name: "Second" })).toBeVisible();
    dismissToast(queue.visibleToasts[0]?.key ?? "");
    await expect.poll(() => queue.visibleToasts).toEqual([]);
    expect(await deleted(device, "dose")).toEqual([false]);
  });

  test("goes when the recent actions are cleared (sign-out)", async () => {
    await open();
    clearRecentActions();
    await expect.poll(() => toasts()).toEqual([]);
  });
});
