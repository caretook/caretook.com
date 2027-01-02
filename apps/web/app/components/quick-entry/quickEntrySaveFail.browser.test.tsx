import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";

// The phone's own database refuses a write (full, or closed under it): Jot says so, and the line can be saved again.
const store = vi.hoisted(() => ({ fails: true }));
vi.mock("~/lib/assistant/quickEntry.sync", async (original) => {
  const real = await original<{ runActions: (...args: unknown[]) => Promise<unknown> }>();
  const runActions = (...args: unknown[]) =>
    store.fails ? Promise.reject(new Error("The disk is full")) : real.runActions(...args);
  return { ...real, runActions };
});

beforeEach(() => void (store.fails = true));

test("a save the device fails says so, and the same line saves on the next try", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures: [world()],
  });
  const notes = () => device.query("SELECT id FROM timeline_entry WHERE kind = 'note'");
  await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  const sheet = page.getByRole("dialog", { name: "Jot" });
  const box = sheet.getByRole("textbox", { name: "What happened?" });
  await userEvent.fill(box, "Sat on the porch a while");
  const save = sheet.getByRole("button", { name: "Save", exact: true });
  await userEvent.click(save);
  await expect.poll(() => document.querySelector("[data-quick-status]")?.textContent).not.toBe("");
  await expect.element(box).toHaveValue("Sat on the porch a while");
  await expect.element(save).toBeEnabled();
  expect(await notes()).toEqual([]);
  store.fails = false;
  await userEvent.click(save);
  await expect.poll(async () => (await notes()).length).toBe(1);
});
