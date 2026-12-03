import { common, frame, tags as tagText } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import * as tagSettings from "~/routes/app/groups/settings/tags/route";
import { renderWithDevice } from "../../../../../../../test/device";
import { allergy, condition, TEST_GROUP, tag } from "../../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../../test/found";
import { openProfile, PROFILE_URL } from "../../profileWorld";

// The shared edit Undo (`recordEdit`) on the profile's allergy and condition
// sheets and on a tag's rename and color: each save shows "Saved: <name>"
// with Undo, which writes the old values back through the same save. A
// condition's Undo writes its own change entry, as any edit does; a tag's
// rename back to a name another tag took since fails with the store's error.
// The device is offline throughout, so every write is a local one. Every
// name is made up.

const UNDO = common.text.kit.undo;
const savedAs = (name: string) => frame.text.saved.replace("{{name}}", name);
const toast = (message: string) => page.getByRole("alertdialog", { name: message });
const undo = (message: string) => toast(message).getByRole("button", { name: UNDO, exact: true });
const labels = () => recentActions(TEST_GROUP.id).map((a) => a.label);

const SHEET = () => document.querySelector<HTMLElement>("[role=dialog]");

afterEach(() => clearRecentActions());

describe("an allergy's edit", () => {
  const PENICILLIN = allergy({ substance: "Penicillin", reaction: "hives", severity: "severe" });
  const EDIT = () => SHEET()?.querySelector<HTMLFormElement>('[data-allergy-form="edit"]') ?? null;
  const stored = async (device: { query: <T>(sql: string, params?: unknown[]) => Promise<T[]> }) =>
    (
      await device.query<{ reaction: string | null; severity: string }>(
        "SELECT reaction, severity FROM recipient_allergy WHERE id = ?",
        [PENICILLIN.id],
      )
    )[0];

  test("Saved: <substance> with Undo, which puts the old reaction back", async () => {
    const device = await openProfile({ url: `${PROFILE_URL}/allergies`, fixtures: [PENICILLIN] });
    await userEvent.click(
      await found(() => SHEET()?.querySelector<HTMLButtonElement>('button[aria-label="Edit Penicillin"]')),
    );
    await userEvent.fill(await found(() => EDIT()?.querySelector("[name=reaction]")), "a rash");
    await userEvent.keyboard("{Tab}");
    await userEvent.click(await found(() => EDIT()?.querySelector('button[type="submit"]')));
    await waitUntil(() => !EDIT(), "the edit form to close");

    await expect.element(undo(savedAs("Penicillin"))).toBeVisible();
    expect(await stored(device)).toEqual({ reaction: "a rash", severity: "severe" });
    expect(labels()).toEqual([savedAs("Penicillin")]);
    await userEvent.click(undo(savedAs("Penicillin")));
    await expect.poll(() => stored(device)).toEqual({ reaction: "hives", severity: "severe" });
    expect(labels()).toEqual([]);
  });
});

describe("a condition's edit", () => {
  const ASTHMA = condition({ name: "Asthma", sinceYear: 2010 });
  const FORM = () => SHEET()?.querySelector<HTMLFormElement>("form[data-condition-form]") ?? null;
  const nameInput = () =>
    FORM()?.querySelector<HTMLInputElement>('[data-condition-name-field] input[role="combobox"]');
  type Device = Awaited<ReturnType<typeof openProfile>>;
  const stored = async (device: Device) =>
    (
      await device.query<{ name: string; since_year: number | null }>(
        "SELECT name, since_year FROM recipient_condition WHERE id = ?",
        [ASTHMA.id],
      )
    )[0];
  const changeEntries = async (device: Device) =>
    (
      await device.query<{ n: number }>(
        `SELECT count(*) AS n FROM timeline_entry
         WHERE kind = 'conditionChange' AND json_extract(details, '$.conditionId') = ?`,
        [ASTHMA.id],
      )
    )[0]?.n;

  test("Saved: <name> with Undo, which puts the old name back with its own change entry", async () => {
    const device = await openProfile({
      url: `${PROFILE_URL}/conditions/${ASTHMA.id}/edit`,
      fixtures: [ASTHMA],
    });
    await userEvent.fill(await found(nameInput), "Chronic bronchitis");
    await userEvent.keyboard("{Tab}");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(SHEET).toBeNull();

    await expect.element(undo(savedAs("Chronic bronchitis"))).toBeVisible();
    expect(await stored(device)).toEqual({ name: "Chronic bronchitis", since_year: 2010 });
    const entries = await changeEntries(device);
    await userEvent.click(undo(savedAs("Chronic bronchitis")));
    await expect.poll(() => stored(device)).toEqual({ name: "Asthma", since_year: 2010 });
    expect(await changeEntries(device)).toBe(Number(entries) + 1);
  });

  test("a save that changes nothing records nothing", async () => {
    const device = await openProfile({
      url: `${PROFILE_URL}/conditions/${ASTHMA.id}/edit`,
      fixtures: [ASTHMA],
    });
    await found(nameInput);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(SHEET).toBeNull();
    await device.settle();
    expect(labels()).toEqual([]);
  });
});

describe("a tag's rename and color", () => {
  const TAGS_URL = `/app/groups/${TEST_GROUP.id}/settings/tags`;
  const URGENT = tag("Urgent", { color: "coral" });
  type Device = Awaited<ReturnType<typeof renderWithDevice>>;
  const open = () =>
    renderWithDevice({
      route: { path: "/app/groups/:groupId/settings/tags", module: tagSettings },
      url: TAGS_URL,
      fixtures: [URGENT],
    });
  const stored = async (device: Device) =>
    (
      await device.query<{ name: string; color: string | null }>("SELECT name, color FROM tag WHERE id = ?", [
        URGENT.id,
      ])
    )[0];
  const rowButton = (attr: string) =>
    found(() => document.querySelector<HTMLButtonElement>(`[${attr}="${URGENT.id}"]`));
  // The row's rename button by the name it shows now: the store's write lands before the row
  // re-renders, and a click on the button still naming the old name would wait on a label that is gone.
  const rename = async (from: string, name: string) => {
    await userEvent.click(
      page.getByRole("button", { name: tagText.text.settings.rename.replace("{{name}}", from), exact: true }),
    );
    await userEvent.fill(await found(() => document.querySelector("[data-tag-rename]")), name);
    await userEvent.click(await found(() => document.querySelector("[data-tag-save]")));
    await waitUntil(() => !document.querySelector("[data-tag-editor]"), "the editor to close");
  };

  test("Saved: <name> with Undo, which puts the old name back; a rename's Undo fails when another tag took the old name since", async () => {
    const device = await open();
    await rename("Urgent", "Pressing");
    await expect.element(undo(savedAs("Pressing"))).toBeVisible();
    expect(await stored(device)).toEqual({ name: "Pressing", color: "coral" });
    await userEvent.click(undo(savedAs("Pressing")));
    await expect.poll(() => stored(device)).toEqual({ name: "Urgent", color: "coral" });

    await rename("Urgent", "Pressing");
    await expect.element(undo(savedAs("Pressing"))).toBeVisible();
    await device.sync([tag("Urgent", { id: "6f0b3c1e-7d2a-4e8b-9c51-2a4d6e8f0b13", color: "sky" })]);
    await userEvent.click(undo(savedAs("Pressing")));
    await expect.element(toast(frame.text.undoFailed)).toBeVisible();
    expect(await stored(device)).toEqual({ name: "Pressing", color: "coral" });
  });

  test("a color change's Undo puts the old color back; picks while the toast is up are one action", async () => {
    const device = await open();
    await userEvent.click(await rowButton("data-tag-recolor"));
    await userEvent.click(page.getByTitle(tagText.text.settings.color.sky, { exact: true }));
    await expect.poll(() => stored(device)).toEqual({ name: "Urgent", color: "sky" });
    await userEvent.click(page.getByTitle(tagText.text.settings.color.violet, { exact: true }));
    await expect.poll(() => stored(device)).toEqual({ name: "Urgent", color: "violet" });
    await expect.element(undo(savedAs("Urgent"))).toBeVisible();
    expect(labels()).toEqual([savedAs("Urgent")]);
    await userEvent.click(undo(savedAs("Urgent")));
    await expect.poll(() => stored(device)).toEqual({ name: "Urgent", color: "coral" });
  });
});
