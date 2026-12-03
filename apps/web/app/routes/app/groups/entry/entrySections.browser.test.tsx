import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, entryNeed, fx, hoursAgo, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { CARDIOLOGY, itemEl, NOW, openPlanner } from "../planner/plannerWorld";
import {
  closeSheet,
  CORNERSTONE,
  directory,
  entryUrl,
  PATEL,
  PROVIDER_ROUTES,
  SHEET,
} from "../providers/providerWorld";

// The entry page's header: the title row (Share and ⋯ beside the title), then
// the details, then who's on it in sections (Providers, Caretakers, and Roles
// on events), each heading with its own button to the People sheet for
// writers; and "I'll take it" as a button by role, here and on a Planner row.
// What the sheet does is people/'s; claims in depth are entryClaims'. The
// device is offline throughout. Every name is made up.

const { sections, sheet, claim, roles } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(-24) });
const NOTE = fx.note({ text: "Quiet morning", occurredAt: hoursAgo(4) });
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b61", name: "Rosa Delgado" });
const ON_IT = [
  ROSA,
  fx.member({ userId: ROSA.id }),
  fx.link(VISIT.id, PATEL.id),
  fx.link(VISIT.id, CORNERSTONE.id),
  fx.link(NOTE.id, PATEL.id),
  entryMember(VISIT.id, "going", { userId: ROSA.id }),
  entryMember(NOTE.id, "with", { userId: ROSA.id }),
  entryNeed(VISIT.id, "driver"),
];

const open = (id: string, role: GroupRole = "caretaker") =>
  renderWithDevice({
    route: PROVIDER_ROUTES,
    url: entryUrl(id),
    role,
    fixtures: [directory(), VISIT, NOTE, ON_IT],
  });

const HEADER = () => document.querySelector<HTMLElement>("main header");
const headings = () => [...(HEADER()?.querySelectorAll("section h2") ?? [])].map((h) => h.textContent.trim());
const section = (title: string) =>
  [...(HEADER()?.querySelectorAll("section") ?? [])].find(
    (s) => s.querySelector("h2")?.textContent.trim() === title,
  ) ?? null;
/** The buttons in the sections' headings. */
const headingButtons = () =>
  [...(HEADER()?.querySelectorAll("section h2") ?? [])].flatMap((h) => [
    ...(h.parentElement?.querySelectorAll("button") ?? []),
  ]);
const before = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const claimButton = () =>
  page.getByRole("button", { name: fill(claim.label, { role: roles.driver }), exact: true });

describe("the header", () => {
  test("an event: Share and ⋯ beside the title, the details, then Providers (a type icon each), Caretakers and Roles", async () => {
    await open(VISIT.id);
    await waitUntil(() => headings().length === 3, "three sections");
    expect(headings()).toEqual([sections.providers, sections.caretakers, sections.roles]);

    const title = await found(() => HEADER()?.querySelector("[data-region=title]"));
    const actions = await found(() => HEADER()?.querySelector("[data-region=actions]"));
    expect(actions.parentElement).toBe(title.parentElement);
    expect(actions.querySelector('button[aria-label="Share"]')).not.toBeNull();
    expect(actions.querySelector('button[aria-label^="Actions for"]')).not.toBeNull();
    const time = await found(() => HEADER()?.querySelector("[data-region=time]"));
    const providers = await found(() => section(sections.providers));
    expect(before(title, time) && before(time, providers)).toBe(true);

    const types = () => {
      const chips = section(sections.providers)?.querySelectorAll<HTMLElement>("li[data-chip]") ?? [];
      const byId: Record<string, string | undefined> = {};
      for (const li of chips)
        byId[li.dataset.chip ?? ""] =
          li.querySelector<HTMLElement>("[data-provider-type]")?.dataset.providerType;
      return byId;
    };
    await expect.poll(types).toEqual({ [PATEL.id]: "clinician", [CORNERSTONE.id]: "pharmacy" });
    expect(section(sections.caretakers)?.textContent).toContain("Rosa Delgado");
    expect(section(sections.roles)?.querySelector("[data-open-need=driver]")).not.toBeNull();
  });

  test("a note: Providers and Caretakers, no Roles", async () => {
    const device = await open(NOTE.id);
    await waitUntil(() => headings().length === 2, "two sections");
    await device.settle();
    expect(headings()).toEqual([sections.providers, sections.caretakers]);
    expect(section(sections.caretakers)?.textContent).toContain("Rosa Delgado");
  });
});

describe("each heading's button", () => {
  test("a writer: each opens the People sheet, Edit roles on its Roles needed tab", async () => {
    await open(VISIT.id);
    for (const { name, tab } of [
      { name: sections.linkProvider, tab: sheet.list.title },
      { name: sections.addCaretaker, tab: sheet.list.title },
      { name: sections.editRoles, tab: sheet.needs.title },
    ]) {
      await userEvent.click(page.getByRole("button", { name, exact: true }));
      await expect.element(page.getByRole("dialog", { name: sheet.list.title })).toBeVisible();
      expect(SHEET()?.querySelector('[role=tab][aria-selected="true"]')?.textContent.trim()).toBe(tab);
      await closeSheet();
    }
    expect(headingButtons()).toHaveLength(3);
  });

  test("a viewer: the sections with someone in them, and no buttons", async () => {
    const device = await open(VISIT.id, "viewer");
    await waitUntil(() => headings().length === 3, "three sections");
    await device.settle();
    expect(headingButtons()).toEqual([]);
  });
});

describe("I'll take it", () => {
  afterEach(() => vi.useRealTimers());

  test("on the entry page: a button, which takes the role", async () => {
    const device = await open(VISIT.id, "viewer");
    await userEvent.click(claimButton());
    await waitUntil(() => !section(sections.roles)?.querySelector("[data-open-need]"), "the need taken");
    const rows = await device.query<{ role: string; user_id: string }>(
      "SELECT role, user_id FROM timeline_entry_member WHERE entry_id = ? AND role = 'driver'",
      [VISIT.id],
    );
    expect(rows).toEqual([{ role: "driver", user_id: TEST_USER.id }]);
  });

  test("on a Planner row: a button, which takes the role", async () => {
    fixClock(NOW);
    const device = await openPlanner({ role: "viewer", extra: [entryNeed(CARDIOLOGY.id, "driver")] });
    await found(() => itemEl(CARDIOLOGY.id)?.querySelector("[data-claim]"));
    await userEvent.click(claimButton());
    await waitUntil(() => !itemEl(CARDIOLOGY.id)?.querySelector("[data-open-need]"), "the need taken");
    const rows = await device.query<{ user_id: string }>(
      "SELECT user_id FROM timeline_entry_member WHERE entry_id = ? AND role = 'driver'",
      [CARDIOLOGY.id],
    );
    expect(rows).toEqual([{ user_id: TEST_USER.id }]);
  });
});
