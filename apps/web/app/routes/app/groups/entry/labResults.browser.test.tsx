import { FUTURE_DATE_MESSAGE } from "@caretook/data/domain";
import { entryPage, entrySections, events } from "@caretook/data/i18n";
import { entryKind } from "@caretook/data/labels/timeline";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { found, TEST_NOW, waitUntil } from "../../../../../test/found";
import { fx, hoursAgo, TEST_GROUP } from "../../../../../test/fixtures";
import * as entryRoute from "./route";

// The lab results page on the test device: a note's page with its own words.
// The draft, its time (past only, all day), its first save with no title, its
// sections and a todo added there; and what a viewer gets. What the page does
// for every kind is entry.browser.test.tsx's. The report is made up.

const ROUTE = { path: "/app/groups/:groupId/entries/:entryId", module: entryRoute };
const entryUrl = (id: string) => `/app/groups/${TEST_GROUP.id}/entries/${id}`;
const { heading, editorLabel, actionsLabel } = entryPage.text;

/** Named in the text typed, so the With section suggests it. */
const QUILL = fx.provider({ name: "Quill Lab", type: "lab" });

const h1 = () => document.querySelector("h1")?.textContent;
const region = (name: string) => document.querySelector(`main header [data-region="${name}"]`);
const EDITOR = () => document.querySelector<HTMLElement>(".ProseMirror");
const TIME = () => document.querySelector<HTMLTimeElement>("main header time");
const CHIP_DIALOG = () =>
  document.querySelector<HTMLElement>(`[role=dialog][aria-label="${entrySections.text.time.dialog}"]`);
const DAY = () => CHIP_DIALOG()?.querySelector<HTMLElement>('[data-type="day"]');
const TODOS = () => document.querySelector<HTMLElement>("[data-entry-todos]");

test("a draft: past days only, all day, no repeat, end or place, nothing written until text; then saved untitled as Lab results, with Files, With and Todos", async () => {
  const device = await renderWithDevice({
    route: ROUTE,
    url: entryUrl("new?kind=labResults"),
    fixtures: [QUILL],
  });
  await found(EDITOR);
  expect(h1()).toBe(heading.newLabResults);
  expect(region("place")).toBeNull();
  expect(document.querySelector("[data-repeat-button]")).toBeNull();

  // A day ahead is refused, and Done stays open; the day before is taken, as a day alone.
  await userEvent.click(page.getByRole("button", { name: entrySections.text.time.change }));
  (await found(DAY)).focus();
  await userEvent.keyboard("{ArrowUp}");
  await waitUntil(() => !!CHIP_DIALOG()?.textContent.includes(FUTURE_DATE_MESSAGE), "the message");
  await expect
    .element(page.getByRole("button", { name: events.text.schedule.addEnd }))
    .not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await device.settle();
  expect(CHIP_DIALOG()).not.toBeNull();
  (await found(DAY)).focus();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}");
  await userEvent.click(await found(() => CHIP_DIALOG()?.querySelector("input[type=checkbox]")));
  await userEvent.click(page.getByRole("button", { name: "Done" }));
  await waitUntil(() => !CHIP_DIALOG(), "the time, closed");
  const day = TIME()?.dateTime;
  expect(Date.parse(day ?? "")).toBeLessThan(TEST_NOW);
  expect(await device.queued()).toEqual([]);

  await userEvent.click(await found(EDITOR));
  await userEvent.keyboard("Quill Lab says iron is a little low");
  await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
  await expect.poll(h1).toBe(entryKind.labResults);
  const rows = await device.query<{ id: string; occurred_at: string }>(
    `SELECT e.id, e.kind, e.title, e.all_day, e.occurred_at, d.id = e.id AS documented
     FROM timeline_entry e LEFT JOIN note_document d ON d.entry_id = e.id`,
  );
  expect(rows).toMatchObject([{ kind: "labResults", title: null, all_day: 1, documented: 1 }]);
  expect(Date.parse(rows[0]?.occurred_at ?? "")).toBe(Date.parse(day ?? ""));

  await waitUntil(() => !!region("files") && !!region("with") && !!TODOS(), "Files, With and Todos");
  await expect.element(page.getByRole("button", { name: actionsLabel.labResults })).toBeVisible();
  const field = await found(() => TODOS()?.querySelector<HTMLInputElement>("[data-todo-quick-add] input"));
  await userEvent.click(field);
  await userEvent.keyboard("Ask about the iron{Enter}");
  await waitUntil(() => !!TODOS()?.querySelector("[data-todo-title]"), "the todo, listed");
  expect(await device.query("SELECT entry_id FROM timeline_entry_todo")).toEqual([{ entry_id: rows[0]?.id }]);
});

test("a viewer reads the text and gets no controls", async () => {
  const lab = fx.note({ kind: "labResults", text: "Iron is a little low", occurredAt: hoursAgo(4) });
  const device = await renderWithDevice({
    route: ROUTE,
    url: entryUrl(lab.id),
    role: "viewer",
    fixtures: [lab],
  });
  await waitUntil(() => !!EDITOR()?.textContent.includes("Iron is a little low"), "the text");
  await device.settle();
  expect(h1()).toBe(entryKind.labResults);
  expect(EDITOR()?.getAttribute("contenteditable")).toBe("false");
  expect(document.querySelector(`[aria-label="${editorLabel.labResults}"]`)).not.toBeNull();
  expect(
    document.querySelector(
      `main header input, main header button[aria-label="${entrySections.text.time.change}"], [data-add-file], [data-todo-quick-add], [role=toolbar]`,
    ),
  ).toBeNull();
});
