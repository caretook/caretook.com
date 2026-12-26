import type { GroupRole } from "../../../test/fixtures";

import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { fx, recordTag, tag, TEST_GROUP } from "../../../test/fixtures";
import { heldChips, holdTags, storedTags } from "../../../test/heldTags";
import { HELD_TAGS_FIELD } from "~/lib/tags/heldTags";
import { deleteTag, renameTag, tagNewRecords } from "~/lib/tags/tags.sync";
import { HeldTags } from "./HeldTags";

// An add form's Tags row: it holds its picks in the form and writes nothing
// until the record is saved, and what the save then writes.

const URGENT = tag("Urgent");
const REFILL = tag("Refill");

const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
const onInput = vi.fn();
const onKeyDown = vi.fn();

/** A form with handlers of its own, as the dose and symptom forms have. */
function AddForm() {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- stands in for the dose form's
    <form onSubmit={onSubmit} onInput={onInput} onKeyDown={onKeyDown}>
      <HeldTags target="todo" />
      <button type="submit">Save</button>
    </form>
  );
}

const open = (role: GroupRole = "caretaker") =>
  renderWithDevice({
    route: { path: "/app/groups/:groupId/add", module: { default: AddForm } },
    url: `/app/groups/${TEST_GROUP.id}/add`,
    role,
    fixtures: [URGENT, REFILL],
  });

const posted = () => document.querySelector<HTMLInputElement>(`[name="${HELD_TAGS_FIELD}"]`)?.value ?? "";
const row = () => page.getByRole("group", { name: "Tags" });

describe("the held Tags row", () => {
  test("a pick, a new name and a removal change the posted field and write nothing; the form around hears none of it", async () => {
    const device = await open();
    await expect.element(row()).toHaveTextContent("TagsNone");
    expect(posted()).toBe("");
    onSubmit.mockClear();
    onInput.mockClear();
    onKeyDown.mockClear();

    await holdTags({ picked: ["Urgent"], added: ["Bring the list"] });
    await expect.poll(heldChips).toEqual(["Urgent", "Bring the list"]);
    expect(JSON.parse(posted())).toEqual([{ id: URGENT.id }, { name: "Bring the list" }]);

    // Enter adds the typed name, too, and isn't the form's.
    await userEvent.click(row().getByRole("button", { name: "Add tag" }));
    // A held new name is listed, ticked, with nothing to rename yet.
    await expect.element(page.getByRole("checkbox", { name: "Bring the list" })).toBeChecked();
    expect(page.getByRole("button", { name: "Rename Bring the list" }).query()).toBeNull();
    await userEvent.fill(page.getByCss("[data-tag-filter]"), "Follow up");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("checkbox", { name: "Follow up" })).toBeChecked();
    await userEvent.click(page.getByRole("checkbox", { name: "Bring the list" }));
    await userEvent.click(page.getByRole("button", { name: "Done" }));
    expect([onSubmit, onInput, onKeyDown].map((f) => f.mock.calls.length)).toEqual([0, 0, 0]);

    await userEvent.click(row().getByRole("button", { name: "Remove tag Urgent" }));
    await expect.poll(heldChips).toEqual(["Follow up"]);
    await userEvent.click(row().getByRole("button", { name: "Remove tag Follow up" }));
    await expect.poll(posted).toBe("");
    await expect.element(row()).toHaveTextContent("TagsNone");
    await device.settle();
    expect(await device.queued()).toEqual([]);
  });

  test("a held tag renamed meanwhile shows its new name, and a deleted one drops out", async () => {
    const device = await open("owner");
    await holdTags({ picked: ["Urgent", "Refill"] });
    await renameTag(device.db, URGENT.id, "Today");
    await deleteTag(device.db, REFILL.id);
    await expect.poll(heldChips).toEqual(["Today"]);
    expect(JSON.parse(posted())).toEqual([{ id: URGENT.id }]);
  });

  test("nobody who couldn't tag the record sees it", async () => {
    await open("viewer");
    await expect.element(page.getByRole("button", { name: "Save" })).toBeVisible();
    expect(row().query()).toBeNull();
  });
});

describe("tagging what a form has just saved", () => {
  const ONE = fx.note({ text: "One" });
  const TWO = fx.note({ text: "Two" });
  const openWith = (role: GroupRole = "caretaker") =>
    renderWithDevice({
      route: { path: "/app/groups/:groupId/add", module: { default: AddForm } },
      url: `/app/groups/${TEST_GROUP.id}/add`,
      role,
      fixtures: [URGENT, ONE, TWO, recordTag(URGENT.id, ONE.id)],
    });

  test("links every record, reuses a tag by name in any case, keeps a link it has and skips a deleted tag", async () => {
    const device = await openWith();
    const gone = "3c5f0c1e-6a0b-4d52-9d3f-1c2b3a495867";
    const held = [{ name: "URGENT" }, { id: gone }, { name: "Refill" }];
    const put = await tagNewRecords(device.db, TEST_GROUP.id, "entry", [ONE.id, TWO.id], held);
    const [refill] = await device.query<{ id: string }>("SELECT id FROM tag WHERE name = 'Refill'");
    // What it put on, and which of them it made: what an Undo of the add takes back.
    expect({ ...put, tagIds: [...(put.tagIds ?? [])].sort() }).toEqual({
      ok: true,
      tagIds: [URGENT.id, refill!.id].sort(),
      newTagIds: [refill!.id],
    });
    const links = await storedTags(device, "entry_id");
    expect(links.sort()).toEqual(
      [`${ONE.id}: Refill`, `${ONE.id}: Urgent`, `${TWO.id}: Refill`, `${TWO.id}: Urgent`].sort(),
    );
  });

  test("a refused new name doesn't keep the other tags off", async () => {
    const device = await openWith();
    const held = [{ name: "Refill" }, { name: "x".repeat(500) }, { id: URGENT.id }];
    expect(await tagNewRecords(device.db, TEST_GROUP.id, "entry", [TWO.id], held)).toMatchObject({
      ok: false,
      some: true,
    });
    const links = await storedTags(device, "entry_id");
    expect(links.filter((l) => l.startsWith(TWO.id)).sort()).toEqual([
      `${TWO.id}: Refill`,
      `${TWO.id}: Urgent`,
    ]);
  });

  test("a refusal adds no name", async () => {
    const device = await openWith("viewer");
    const result = await tagNewRecords(device.db, TEST_GROUP.id, "entry", [ONE.id], [{ name: "Refill" }]);
    expect(result.ok).toBe(false);
    expect(await device.queued()).toEqual([]);
  });
});
