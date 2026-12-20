import { page, userEvent } from "vitest/browser";
import { waitUntil } from "./found";

// An add form's Tags row (`HeldTags`): pick from its picker, and read what
// the saved record carries.

const picker = () => document.querySelector("[data-tag-picker]");

/** Open the form's picker, tick the group's tags `picked` and add the new names `added`, then Done. */
export const holdTags = async ({ picked = [], added = [] }: { picked?: string[]; added?: string[] }) => {
  await userEvent.click(page.getByCss("[data-held-tags] [data-quick-tag-add]"));
  await waitUntil(() => !!picker(), "the tag picker");
  for (const name of picked) await userEvent.click(page.getByRole("checkbox", { name, exact: true }));
  for (const name of added) {
    await userEvent.fill(page.getByCss("[data-tag-filter]"), name);
    await userEvent.click(page.getByCss("[data-tag-add]"));
  }
  await userEvent.click(page.getByCss("[data-tag-picker]").getByRole("button", { name: "Done" }));
  await waitUntil(() => !picker(), "the tag picker to close");
};

/** The chips on the form's row. */
export const heldChips = () =>
  [...document.querySelectorAll("[data-held-tags] [data-tag-chip]")].map((c) => c.textContent?.trim());

/** The stored links as "<record id>: <tag name>", A to Z by tag. */
export const storedTags = async (
  device: { query: <T>(sql: string) => Promise<T[]> },
  column: "entry_id" | "medication_id" | "provider_id" | "todo_id",
) =>
  (
    await device.query<{ record: string; name: string }>(
      `SELECT r.${column} AS record, t.name FROM record_tag r JOIN tag t ON t.id = r.tag_id ORDER BY t.name_key, r.id`,
    )
  ).map(({ record, name }) => `${record}: ${name}`);
