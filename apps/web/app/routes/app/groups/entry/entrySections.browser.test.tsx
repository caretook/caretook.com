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
  openSection,
  PATEL,
  PROVIDER_ROUTES,
  sectionToggle,
  SHEET,
  suggested,
} from "../providers/providerWorld";

// The entry page's header: the title row (Share and ⋯ beside the title), then
// the details, then who's on it in sections (Providers, Caretakers, and Roles
// on events), each heading with its own button to the People sheet for
// writers; each section closed to a summary line (Roles open while one is
// needed); and "I'll take it" as a button by role, here and on a Planner row.
// What the sheet does is people/'s; claims in depth are entryClaims'. The
// device is offline throughout. Every name is made up.

const { sections, sheet, claim, roles, stack, remove } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(-24) });
const NOTE = fx.note({ text: "Quiet morning", occurredAt: hoursAgo(4) });
const QUIET = fx.note({ text: "Slept well", occurredAt: hoursAgo(3) });
const FILLED = fx.event({ title: "Eye exam", occurredAt: hoursAgo(-48) });
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b61", name: "Rosa Delgado" });
const ROSA_MEMBER = fx.member({ userId: ROSA.id });
const ON_IT = [
  ROSA,
  ROSA_MEMBER,
  fx.link(VISIT.id, PATEL.id),
  fx.link(VISIT.id, CORNERSTONE.id),
  fx.link(NOTE.id, PATEL.id),
  entryMember(VISIT.id, "going", { userId: ROSA.id }),
  entryMember(NOTE.id, "with", { userId: ROSA.id }),
  entryMember(QUIET.id, "with", { userId: ROSA.id }),
  entryMember(VISIT.id, "phoneSupport", { userId: ROSA.id }),
  entryNeed(VISIT.id, "driver"),
  entryMember(FILLED.id, "going", { userId: ROSA.id }),
  entryMember(FILLED.id, "driver", { userId: ROSA.id }),
  entryNeed(FILLED.id, "driver"),
];

const open = (id: string, role: GroupRole = "caretaker") =>
  renderWithDevice({
    route: PROVIDER_ROUTES,
    url: entryUrl(id),
    role,
    fixtures: [directory(), VISIT, NOTE, QUIET, FILLED, ON_IT],
  });

const HEADER = () => document.querySelector<HTMLElement>("main header");
/** A section's name: its heading's title, without the closed section's summary. */
const nameOf = (s: Element) => document.getElementById(s.getAttribute("aria-labelledby") ?? "")?.textContent;
const sectionEls = () => [...(HEADER()?.querySelectorAll("section[data-region]") ?? [])];
const headings = () => sectionEls().map(nameOf);
const section = (title: string) => sectionEls().find((s) => nameOf(s) === title) ?? null;
/** The buttons in the sections' headings, but the headings themselves. */
const headingButtons = () =>
  [...(HEADER()?.querySelectorAll("section h2") ?? [])].flatMap((h) => [
    ...(h.parentElement?.querySelectorAll("button:not([data-section-toggle])") ?? []),
  ]);
/** Whether each section (by `data-region`) is open, by its heading's `aria-expanded`. */
const opened = () =>
  Object.fromEntries(
    sectionEls().map((s): [string, string | null | undefined] => [
      s.getAttribute("data-region") ?? "",
      s.querySelector("[data-section-toggle]")?.getAttribute("aria-expanded"),
    ]),
  );
const summaryOf = (region: string) =>
  HEADER()?.querySelector<HTMLElement>(`[data-region="${region}"] [data-section-summary]`) ?? null;
/** What a closed section's summary says: its count, what's needed, its avatars' people and the providers' types. */
const summary = (region: string) => {
  const el = summaryOf(region);
  return {
    count: el?.querySelector("[data-people-count], [data-provider-count] > :last-child")?.textContent,
    needed: el?.querySelector("[data-people-needed]")?.textContent ?? null,
    people: [...(el?.querySelectorAll<HTMLElement>("[data-person]") ?? [])].map((a) => a.dataset.person),
    types: [...(el?.querySelectorAll<HTMLElement>("[data-provider-type]") ?? [])]
      .map((i) => i.dataset.providerType)
      .sort(),
  };
};
/** Whether the section's body is closed: out of view and out of reach. */
const bodyClosed = (region: string) =>
  !!HEADER()?.querySelector<HTMLElement>(`[data-region="${region}"] [data-collapse]:not([data-open])[inert]`);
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

  test("a note: Providers and Caretakers, no Roles, each closed: None and how many suggested, and who it was with", async () => {
    const device = await open(QUIET.id);
    await waitUntil(() => headings().length === 2, "two sections");
    await device.settle();
    expect(headings()).toEqual([sections.providers, sections.caretakers]);
    expect(opened()).toEqual({ with: "false", caretakers: "false" });
    expect(summary("caretakers")).toMatchObject({ count: "1", people: [ROSA.id] });
    await waitUntil(() => !!summaryOf("with")?.textContent.includes(sections.none), "None");
    const hint = summaryOf("with")?.textContent ?? "";
    await openSection("with");
    const n = suggested().length;
    expect(n).toBeGreaterThan(0);
    expect(hint).toContain(
      fill(n === 1 ? sections.suggested_one : sections.suggested_other, { count: `${n}` }),
    );
  });
});

describe("closed sections", () => {
  test("a role needed: Providers and Caretakers closed to their summaries, Roles open; a heading toggles its section and its button", async () => {
    const device = await open(VISIT.id);
    await waitUntil(() => headings().length === 3, "three sections");
    await device.settle();
    expect(opened()).toEqual({ with: "false", caretakers: "false", roles: "true" });
    expect(bodyClosed("with") && bodyClosed("caretakers") && !bodyClosed("roles")).toBe(true);
    expect(summary("with")).toMatchObject({ count: "2", types: ["clinician", "pharmacy"] });
    expect(summaryOf("with")?.textContent).toContain("Dr. Samuel Patel");
    expect(summary("caretakers")).toMatchObject({ count: "1", people: [ROSA.id] });
    expect(summaryOf("roles")).toBeNull();
    expect(headingButtons().map((b) => b.getAttribute("aria-label"))).toEqual([sections.editRoles]);

    await userEvent.click(page.getByRole("button", { name: sections.roles, exact: true }));
    await waitUntil(() => opened().roles === "false", "Roles, closed");
    expect(summary("roles")).toEqual({
      count: fill(stack.filled, { filled: "1", total: "2" }),
      needed: fill(stack.needed_one, { count: "1" }),
      people: [ROSA.id],
      types: [],
    });
    expect(headingButtons()).toEqual([]);

    await userEvent.click(page.getByRole("button", { name: sections.providers, exact: true }));
    await waitUntil(() => opened().with === "true", "Providers, open");
    expect(summaryOf("with")).toBeNull();
    expect(bodyClosed("with")).toBe(false);
    expect(headingButtons().map((b) => b.getAttribute("aria-label"))).toEqual([sections.linkProvider]);
  });

  test("every role filled: all three closed, Roles with its holders and how many filled; a viewer opening one gets no button", async () => {
    const device = await open(FILLED.id, "viewer");
    await waitUntil(() => headings().length === 2, "Caretakers and Roles");
    await device.settle();
    expect(opened()).toEqual({ caretakers: "false", roles: "false" });
    expect(summary("roles")).toMatchObject({
      count: fill(stack.filled, { filled: "1", total: "1" }),
      needed: null,
      people: [ROSA.id],
    });
    await openSection("roles");
    expect(section(sections.roles)?.textContent).toContain("Rosa Delgado");
    expect(headingButtons()).toEqual([]);
  });
});

describe("each heading's button", () => {
  test("a writer: each opens the People sheet, Edit roles on its Roles needed tab", async () => {
    await open(VISIT.id);
    for (const { name, tab, region } of [
      { name: sections.linkProvider, tab: sheet.list.title, region: "with" },
      { name: sections.addCaretaker, tab: sheet.list.title, region: "caretakers" },
      { name: sections.editRoles, tab: sheet.needs.title, region: "roles" },
    ]) {
      await openSection(region);
      await userEvent.click(page.getByRole("button", { name, exact: true }));
      await expect.element(page.getByRole("dialog", { name: sheet.list.title })).toBeVisible();
      expect(SHEET()?.querySelector('[role=tab][aria-selected="true"]')?.textContent.trim()).toBe(tab);
      await closeSheet();
    }
    expect(headingButtons()).toHaveLength(3);
  });

  test("an Undo refused once the sheet and its section are closed says so under the heading, until the sheet opens again", async () => {
    const device = await open(VISIT.id);
    await openSection("caretakers");
    await userEvent.click(page.getByRole("button", { name: sections.addCaretaker, exact: true }));
    const name = String(ROSA.row.name);
    const removeRosa = page
      .getByRole("dialog")
      .getByRole("button", { name: fill(sheet.list.remove, { name }), exact: true });
    await userEvent.click(removeRosa);
    await expect.element(removeRosa).not.toBeInTheDocument();
    await closeSheet();
    await userEvent.click(await found(() => sectionToggle("caretakers")));
    await waitUntil(() => bodyClosed("caretakers"), "Caretakers, closed");
    // No longer a member, she can't be put back.
    await device.unsync([ROSA_MEMBER]);
    const toast = page.getByRole("alertdialog", { name: fill(remove.removed, { name }) });
    await userEvent.click(toast.getByRole("button", { name: "Undo" }));
    const ERROR = () => section(sections.caretakers)?.querySelector('[role="alert"]:not(:empty)') ?? null;
    await found(ERROR);
    await openSection("caretakers");
    await userEvent.click(page.getByRole("button", { name: sections.addCaretaker, exact: true }));
    await expect.poll(ERROR).toBeNull();
  });

  test("a viewer: the sections with someone in them, and no buttons", async () => {
    const device = await open(VISIT.id, "viewer");
    await waitUntil(() => headings().length === 3, "three sections");
    await device.settle();
    await openSection("caretakers");
    expect(headingButtons()).toEqual([]);
  });
});

describe("I'll take it", () => {
  afterEach(() => vi.useRealTimers());

  test("on the entry page: a button, which takes the role; Roles stays open", async () => {
    const device = await open(VISIT.id, "viewer");
    await userEvent.click(claimButton());
    await waitUntil(() => !section(sections.roles)?.querySelector("[data-open-need]"), "the need taken");
    expect(sectionToggle("roles")?.getAttribute("aria-expanded")).toBe("true");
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
    // The card's one open role: its button says the role it takes.
    await userEvent.click(
      page.getByRole("button", { name: fill(claim.one, { role: roles.driver }), exact: true }),
    );
    await waitUntil(() => !itemEl(CARDIOLOGY.id)?.querySelector("[data-open-need]"), "the need taken");
    const rows = await device.query<{ user_id: string }>(
      "SELECT user_id FROM timeline_entry_member WHERE entry_id = ? AND role = 'driver'",
      [CARDIOLOGY.id],
    );
    expect(rows).toEqual([{ user_id: TEST_USER.id }]);
  });
});
