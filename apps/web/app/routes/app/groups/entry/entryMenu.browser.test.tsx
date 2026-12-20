import type { GroupRole } from "../../../../../test/fixtures";

import { entries, entryMembers, entrySections } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fx, hoursAgo } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { closeSheet, directory, entryUrl, PROVIDER_ROUTES, SHEET } from "../providers/providerWorld";
import { ADD_LINK, addLink } from "./entrySectionsWorld";

// The entry page's providers sheet, People sheet and visit prep open from its
// ⋯ menu (Manage providers, then Manage caretakers; Prepare for this visit, upcoming events only), never from buttons
// on the page, and only for whoever may use them. Every name is made up.

const { menu } = entries.text;
const VISIT = fx.event({ title: "Knee follow-up", occurredAt: hoursAgo(-24) });
const NOTE = fx.note({ text: "Slept through", occurredAt: hoursAgo(3) });

const open = (id: string, role: GroupRole = "caretaker") =>
  renderWithDevice({ route: PROVIDER_ROUTES, url: entryUrl(id), role, fixtures: [directory(), VISIT, NOTE] });

/** What the page's own buttons would say to do what the menu's Manage items or Prepare does. */
const MANAGE: readonly string[] = [menu.manageProviders, menu.manageCaretakers];
const managing = (names: string[]) => names.filter((name) => MANAGE.includes(name));
const INLINE: readonly string[] = [...MANAGE, menu.prepare, entryMembers.text.sheet.list.title];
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
  test("an upcoming event: no inline Prepare or Manage items; the ⋯ has all three, and each opens its sheet", async () => {
    const device = await open(VISIT.id);
    await addLink();
    await device.settle();
    expect(inline()).toEqual([]);
    const now = await menuItems();
    expect(managing(now)).toEqual(MANAGE);
    expect(now).toContain(menu.prepare);

    await choose(menu.manageProviders);
    await expect
      .element(page.getByRole("dialog", { name: entryMembers.text.sheet.providers.title }))
      .toBeVisible();
    await closeSheet();
    await expect.poll(() => document.activeElement === ADD_LINK()).toBe(true);

    await choose(menu.manageCaretakers);
    await expect
      .element(page.getByRole("dialog", { name: entryMembers.text.sheet.list.title }))
      .toBeVisible();
    await closeSheet();
    await expect.poll(() => document.activeElement === ADD_LINK()).toBe(true);

    await choose(menu.prepare);
    await found(() => document.querySelector("[data-visit-prep-sheet]"), { message: "the visit prep sheet" });
    expect(SHEET()).not.toBeNull();
    expect(await device.queued()).toEqual([]);
  });

  test("a note: Manage providers then Manage caretakers, and no Prepare", async () => {
    const device = await open(NOTE.id);
    await addLink();
    await device.settle();
    expect(inline()).toEqual([]);
    const now = await menuItems();
    expect(managing(now)).toEqual(MANAGE);
    expect(now).not.toContain(menu.prepare);
  });

  test("deleted by someone else while open: no ⋯ menu and no Share", async () => {
    const device = await open(VISIT.id);
    await addLink();
    const share = page.getByRole("button", { name: entrySections.text.share.label });
    await expect.element(share).toBeVisible();
    await device.sync({ ...VISIT, with: [], row: { ...VISIT.row, deleted_at: hoursAgo(0) } });
    await expect.element(device.screen.getByRole("alert")).toBeVisible();
    expect(ADD_LINK()).toBeNull();
    expect(share.query()).toBeNull();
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
});
