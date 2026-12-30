import type { DeviceRoute } from "../../../test/device";
import type { Fixtures } from "../../../test/fixtures";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { LIST, MEDICATION_ROUTES, world } from "~/routes/app/groups/medications/medicationWorld";
import { renderWithDevice } from "../../../test/device";
import { fx } from "../../../test/fixtures";
import { found } from "../../../test/found";

// Lab results typed into Jot: `labs:` makes one entry of every result on the line, dated in the recipient's zone,
// with the listed tests offered as a name is typed. Every result is made up.

/** Stands in for the entry's page. */
function EntryProbe() {
  return <h1>Entry page</h1>;
}
const ROUTES: DeviceRoute[] = [
  ...MEDICATION_ROUTES,
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: EntryProbe } },
];

const open = async (fixtures: Fixtures = [world()]) => {
  const device = await renderWithDevice({
    route: ROUTES,
    url: LIST,
    frame: true,
    role: "caretaker",
    fixtures,
  });
  await userEvent.click(page.getByRole("button", { name: "Jot", exact: true }));
  await expect.element(page.getByRole("dialog", { name: "Jot" })).toBeVisible();
  const labs = () =>
    device.query<{
      details: string;
      time_zone: string;
      occurred_at: string;
      all_day: number;
      documents: number;
    }>(
      `SELECT details, time_zone, occurred_at, all_day,
          (SELECT count(*) FROM note_document d WHERE d.entry_id = e.id) AS documents
        FROM timeline_entry e WHERE kind = 'labResults' AND deleted_at IS NULL ORDER BY created_at DESC`,
    );
  return { device, labs, before: (await labs()).length };
};
const field = () => found(() => document.querySelector<HTMLTextAreaElement>("[name=quickEntry]"));
const type = async (line: string) => userEvent.fill(page.elementLocator(await field()), line);
const card = () => document.querySelector<HTMLElement>("[data-quick-card]");
const LINE = "labs: sodium 131, potassium 4.1";
const RESULTS = [
  { name: "sodium", value: 131 },
  { name: "potassium", value: 4.1 },
];

afterEach(() => {
  vi.useRealTimers();
  clearRecentActions();
  closeQuickEntry();
});

describe("lab results typed into Jot", () => {
  test("a line saves as one entry with each result, opens it, and Undo removes it", async () => {
    const { labs, before } = await open();
    await type(LINE);
    await expect.poll(() => card()?.dataset.quickCard).toBe("labResults");
    expect(card()?.querySelector("[data-quick-title]")?.textContent).toMatch(/sodium 131.*potassium 4\.1/);
    await userEvent.click(
      page.elementLocator(await found(() => card()?.querySelector("[data-quick-save-card]"))),
    );
    await expect.element(page.getByRole("heading", { name: "Entry page" })).toBeVisible();
    const saved = await labs();
    expect(saved).toHaveLength(before + 1);
    expect(JSON.parse(saved[0]?.details ?? "null")).toEqual({ results: RESULTS });
    expect(saved[0]).toMatchObject({ all_day: 1, documents: 1 });
    await userEvent.click(page.getByRole("button", { name: "Undo", exact: true }));
    await expect.poll(async () => (await labs()).length).toBe(before);
  });

  test("with the phone in another time zone, it is today where the recipient lives", async () => {
    // Their 28th, and still the 27th on the phone.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-27T20:00:00Z") });
    const { labs, before } = await open([fx.recipient({ timeZone: "Asia/Tokyo" })]);
    await type(LINE);
    await expect.poll(() => card()?.dataset.quickCard).toBe("labResults");
    await userEvent.click(
      page.elementLocator(await found(() => card()?.querySelector("[data-quick-save-card]"))),
    );
    await expect.poll(async () => (await labs()).length).toBe(before + 1);
    const [saved] = await labs();
    expect(saved).toMatchObject({ time_zone: "Asia/Tokyo", all_day: 1 });
    expect(new Date(saved?.occurred_at ?? "").toISOString()).toBe("2026-12-27T15:00:00.000Z");
  });

  test("Edit saves it and opens the entry", async () => {
    const { labs, before } = await open();
    await type(LINE);
    await userEvent.click(page.getByRole("button", { name: /^Edit/ }));
    await expect.element(page.getByRole("heading", { name: "Entry page" })).toBeVisible();
    expect(await labs()).toHaveLength(before + 1);
  });

  test("a name being typed is offered from the listed tests, and picking one completes it", async () => {
    await open();
    await type("labs: sodium 131, pot");
    await userEvent.click(page.getByRole("button", { name: "Potassium", exact: true }));
    await expect.poll(async () => (await field()).value).toBe("labs: sodium 131, Potassium ");
  });
});
