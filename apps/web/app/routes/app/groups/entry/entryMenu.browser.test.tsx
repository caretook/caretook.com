import type { GroupRole } from "../../../../../test/fixtures";

import { entries, entryMembers } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { dropWaitingScans } from "~/lib/scan/waitingScans";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { directory, entryUrl, PROVIDER_ROUTES, SHEET } from "../providers/providerWorld";
import { addLink } from "./entrySectionsWorld";

// The entry page's providers sheet, People sheet and visit prep open from its
// ⋯ menu (Manage contacts, then Manage people; Prepare for this visit, upcoming events only), never from buttons
// on the page, and only for whoever may use them. Every name is made up.

const { menu } = entries.text;
const VISIT = fx.event({ title: "Knee follow-up", occurredAt: hoursAgo(-24) });
const NOTE = fx.note({ text: "Slept through", occurredAt: hoursAgo(3) });

const open = (id: string, role: GroupRole = "caretaker", frame = false) =>
  renderWithDevice({
    route: PROVIDER_ROUTES,
    url: entryUrl(id),
    role,
    frame,
    fixtures: [directory(), VISIT, NOTE],
  });

/** What the page's own buttons would say to do what the menu's Manage items or Prepare does. */
const MANAGE: readonly string[] = [menu.manageProviders, menu.manageCaretakers];
const managing = (names: string[]) => names.filter((name) => MANAGE.includes(name));
const INLINE: readonly string[] = [...MANAGE, menu.prepare, entryMembers.text.sections.assigned];
/** The page's buttons that do so beside its ⋯ menu. */
const inline = () =>
  [...document.querySelectorAll<HTMLElement>("main button")].filter((b) =>
    INLINE.includes(b.textContent.trim()),
  );
const items = () => [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent.trim());
/** The ⋯ menu's items, the menu opened and closed again. */
const menuItems = async () => {
  await userEvent.click(await addLink());
  await waitUntil(() => items().length > 0, "the ⋯ menu");
  const now = items();
  await userEvent.keyboard("{Escape}");
  await waitUntil(() => items().length === 0, "the ⋯ menu, closed");
  return now;
};
const choose = async (name: string) => {
  await userEvent.click(await addLink());
  await userEvent.click(page.getByRole("menuitem", { name, exact: true }));
};

describe("the entry page's ⋯ menu", () => {
  test("an upcoming event: no inline Prepare or Manage items; the ⋯ has all three, and Prepare opens its sheet", async () => {
    const device = await open(VISIT.id);
    await addLink();
    await device.settle();
    expect(inline()).toEqual([]);
    const now = await menuItems();
    expect(managing(now)).toEqual(MANAGE);
    expect(now).toContain(menu.prepare);

    await choose(menu.prepare);
    await found(() => document.querySelector("[data-visit-prep-sheet]"), { message: "the visit prep sheet" });
    expect(SHEET()).not.toBeNull();
    expect(await device.queued()).toEqual([]);
  });

  test("a note: Manage contacts then Manage people, and no Prepare", async () => {
    const device = await open(NOTE.id);
    await addLink();
    await device.settle();
    expect(inline()).toEqual([]);
    const now = await menuItems();
    expect(managing(now)).toEqual(MANAGE);
    expect(now).not.toContain(menu.prepare);
  });

  test("a note's Read as opens Jot on its words; the note stays as it is", async () => {
    // Jot is the app frame's.
    const device = await open(NOTE.id, "caretaker", true);
    const stored = () => device.query("SELECT * FROM timeline_entry WHERE id = ?", [NOTE.id]);
    const before = await stored();
    await choose(menu.readAs);
    await found(() => document.querySelector("[data-quick-line]"));
    expect(await stored()).toEqual(before);
    expect(await device.queued()).toEqual([]);
    dropWaitingScans();
    closeQuickEntry();
  });

  test("a viewer of an upcoming event: neither, inline or in the ⋯", async () => {
    const device = await open(VISIT.id, "viewer");
    await addLink();
    await device.settle();
    expect(inline()).toEqual([]);
    const now = await menuItems();
    expect(managing(now)).toEqual([]);
    expect(now).not.toContain(menu.prepare);
  });

  test("a viewer of a note has no Read as", async () => {
    await open(NOTE.id, "viewer", true);
    expect(await menuItems()).not.toContain(menu.readAs);
  });
});
