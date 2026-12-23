import type { GroupRole } from "../../../../../test/fixtures";

import { entryMembers as words, entrySections as bands, tags as tagWords } from "@caretook/data/i18n";
import { applyLanguage } from "~/lib/i18n/language";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { entryMember, entryNeed, fx, hoursAgo, TEST_USER } from "../../../../../test/fixtures";
import { fixClock, found, waitUntil } from "../../../../../test/found";
import { expectGhostHover } from "../../../../../test/ghostHover";
import { CARDIOLOGY, itemEl, NOW, openPlanner } from "../planner/plannerWorld";
import {
  CORNERSTONE,
  directory,
  entryUrl,
  openSection,
  PATEL,
  PROVIDER_ROUTES,
  sectionToggle,
  suggested,
} from "../providers/providerWorld";

// The entry page's header: the title row (Share and ⋯ beside the title), then
// the details (the People sheet is the ⋯ menu's Manage caretakers), then
// who's on it in sections (Seeing or About, Assigned to, and Needs someone on
// events), each only when it holds someone; Assigned to by role, Needs someone
// the roles nobody fills; each closed to a summary line (Needs someone open
// while one is needed); and "I'll take it" as a button by role, here and on a
// Planner row. What the sheet does is people/'s; claims in depth are
// entryClaims'. The device is offline throughout. Every name is made up.

const { sections, claim, roles, stack } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");

const VISIT = fx.event({ title: "Heart check", occurredAt: hoursAgo(-24) });
const NOTE = fx.note({ text: "Quiet morning", occurredAt: hoursAgo(4) });
const QUIET = fx.note({ text: "Slept well", occurredAt: hoursAgo(3) });
const LABS = fx.labResults({ text: "All normal", occurredAt: hoursAgo(5) });
const FILLED = fx.event({ title: "Eye exam", occurredAt: hoursAgo(-48) });
const NOBODY = fx.event({ title: "Lab draw", occurredAt: hoursAgo(-72) });
const ROSA = fx.user({ id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b61", name: "Rosa Delgado" });
const ON_IT = [
  ROSA,
  fx.member({ userId: ROSA.id }),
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
    fixtures: [directory(), VISIT, NOTE, QUIET, LABS, fx.link(LABS.id, PATEL.id), FILLED, NOBODY, ON_IT],
  });

const HEADER = () => document.querySelector<HTMLElement>("main header");
/** A section's name: its heading's title, without the closed section's summary. */
const nameOf = (s: Element) => document.getElementById(s.getAttribute("aria-labelledby") ?? "")?.textContent;
/** The sections in view (an emptied Needs someone is hidden, not gone). */
const sectionEls = () => [...(HEADER()?.querySelectorAll("section[data-region]:not([hidden])") ?? [])];
const headings = () => sectionEls().map(nameOf);
const section = (title: string) => sectionEls().find((s) => nameOf(s) === title) ?? null;
/** The buttons in the sections' headings, but the headings themselves and an empty Tags' or Files band's Add. */
const headingButtons = () =>
  [...(HEADER()?.querySelectorAll("section h2") ?? [])].flatMap((h) => [
    ...(h.parentElement?.querySelectorAll(
      "button:not([data-section-toggle], [data-quick-tag-add], [data-add-document])",
    ) ?? []),
  ]);
/** Whether each section (by `data-region`) is open, by its heading's `aria-expanded` (none: no toggle). */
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
  test("an event: Share and ⋯ beside the title, the details, then Seeing (a type icon each, a pharmacy too), Going to, Assigned to by role and Needs someone", async () => {
    await open(VISIT.id);
    await waitUntil(() => headings().length === 6, "six sections");
    // Tags, then the Files band, come right after People.
    expect(headings()).toEqual([
      sections.seeing,
      bands.text.place.title,
      sections.assigned,
      sections.needsSomeone,
      tagWords.text.chips.label,
      bands.text.files.title,
    ]);

    const title = await found(() => HEADER()?.querySelector("[data-region=title]"));
    const actions = await found(() => HEADER()?.querySelector("[data-region=actions]"));
    expect(actions.parentElement).toBe(title.parentElement);
    expect(actions.querySelector('button[aria-label="Share"]')).not.toBeNull();
    expect(actions.querySelector('button[aria-label^="Actions for"]')).not.toBeNull();
    const time = await found(() => HEADER()?.querySelector("[data-region=time]"));
    const providers = await found(() => section(sections.seeing));
    expect(before(title, time) && before(time, providers)).toBe(true);

    const types = () => {
      const chips = section(sections.seeing)?.querySelectorAll<HTMLElement>("li[data-chip]") ?? [];
      const byId: Record<string, string | undefined> = {};
      for (const li of chips)
        byId[li.dataset.chip ?? ""] =
          li.querySelector<HTMLElement>("[data-provider-type]")?.dataset.providerType;
      return byId;
    };
    await expect.poll(types).toEqual({ [PATEL.id]: "clinician", [CORNERSTONE.id]: "pharmacy" });
    // Assigned to: everyone on it, under each role they hold; nothing needed there.
    const caretakers = section(sections.assigned);
    expect(
      [...(caretakers?.querySelectorAll<HTMLElement>("[data-people-role]") ?? [])].map(
        (r) => r.dataset.peopleRole,
      ),
    ).toEqual(["phoneSupport"]);
    expect(caretakers?.querySelector("[data-open-need]")).toBeNull();
    // Needs someone: only the role nobody fills.
    const needs = section(sections.needsSomeone);
    expect(needs?.querySelector("[data-open-need=driver]")).not.toBeNull();
    expect(needs?.querySelector("[data-people-role]")).toBeNull();
  });

  test("lab results: the linked contacts are under About, and there's no Going to", async () => {
    await open(LABS.id);
    await waitUntil(() => !!section(sections.about), "About");
    await openSection("with");
    expect(section(sections.about)?.querySelector(`[data-chip="${PATEL.id}"]`)).not.toBeNull();
    expect(headings()).not.toContain(sections.seeing);
    expect(headings()).not.toContain(bands.text.place.title);
  });

  test("a note: About and With, no Needs someone, each closed (an adder's empty Events and Files no toggle): None and how many suggested, and who it was with", async () => {
    const device = await open(QUIET.id);
    await waitUntil(() => headings().length === 5, "five sections");
    await device.settle();
    expect(headings()).toEqual([
      sections.about,
      roles.with,
      tagWords.text.chips.label,
      bands.text.entryEvents.title,
      bands.text.files.title,
    ]);
    expect(opened()).toEqual({
      with: "false",
      caretakers: "false",
      tags: undefined,
      events: undefined,
      files: undefined,
    });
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

  test("with none of either, Tags and Files end in buttons with the same resting fill and border", async () => {
    await open(NOBODY.id);
    const resting = async (selector: string) => {
      const button = await found(() => HEADER()?.querySelector<HTMLElement>(selector));
      const { backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(button);
      return { backgroundColor, borderTopColor, borderTopWidth };
    };
    const tags = await resting("[data-quick-tag-add]");
    expect(await resting("[data-add-document]")).toEqual(tags);
  });

  test("an event with nobody on it: no Assigned to or Needs someone, even for a writer", async () => {
    const device = await open(NOBODY.id);
    await found(() => HEADER()?.querySelector("[data-entry-actions]"));
    await device.settle();
    expect(section(sections.assigned)).toBeNull();
    expect(section(sections.needsSomeone)).toBeNull();
  });
});

describe("closed sections", () => {
  test("a role needed: Seeing and Assigned to closed to their summaries, Needs someone open, an adder's empty Files no toggle; no buttons in the headings", async () => {
    const device = await open(VISIT.id);
    await waitUntil(() => headings().length === 6, "six sections");
    await device.settle();
    expect(opened()).toEqual({
      with: "false",
      place: "true",
      caretakers: "false",
      needs: "true",
      tags: undefined,
      files: undefined,
    });
    expect(bodyClosed("with") && bodyClosed("caretakers") && !bodyClosed("needs")).toBe(true);
    expect(summary("with")).toMatchObject({ count: "2", types: ["clinician", "pharmacy"] });
    expect(summaryOf("with")?.textContent).toContain("Dr. Samuel Patel");
    // Rosa holds two roles: one person.
    expect(summary("caretakers")).toMatchObject({ count: "1", people: [ROSA.id] });
    expect(summaryOf("needs")).toBeNull();
    expect(headingButtons()).toEqual([]);
    // Hovered, a section's heading takes the kit's ghost fill (B-1574).
    await expectGhostHover(
      await found(() => section(sections.assigned)?.querySelector<HTMLElement>("[data-section-toggle]")),
    );

    await userEvent.click(page.getByRole("button", { name: sections.needsSomeone, exact: true }));
    await waitUntil(() => opened().needs === "false", "Needs someone, closed");
    expect(summary("needs")).toMatchObject({ needed: fill(stack.needed_one, { count: "1" }), people: [] });

    await userEvent.click(page.getByRole("button", { name: sections.seeing, exact: true }));
    await waitUntil(() => opened().with === "true", "Seeing, open");
    expect(summaryOf("with")).toBeNull();
    expect(bodyClosed("with")).toBe(false);
    expect(headingButtons()).toEqual([]);
  });

  test("a closed heading's summary stays clear of the right edge, by at least the chevron's gap on the left", async () => {
    const device = await open(VISIT.id);
    await waitUntil(() => headings().length === 6, "six sections");
    await device.settle();
    for (const region of ["with", "caretakers"]) {
      const toggle = await found(() =>
        HEADER()?.querySelector<HTMLElement>(`[data-region="${region}"] [data-section-toggle]`),
      );
      const box = toggle.getBoundingClientRect();
      // The chevron's drawn line, not its box: the glyph's own inset is the left gap.
      const glyph = await found(() => toggle.querySelector("[data-chevron] path"));
      const left = glyph.getBoundingClientRect().left - box.left;
      const right = box.right - (summaryOf(region)?.getBoundingClientRect().right ?? box.right);
      expect(left).toBeGreaterThan(0);
      expect(right, region).toBeGreaterThanOrEqual(left);
    }
  });

  test("every role filled: no Needs someone; Assigned to closed with its people, each role under it when opened, with no buttons in a viewer's headings", async () => {
    const device = await open(FILLED.id, "viewer");
    await waitUntil(() => headings().length === 1, "Assigned to");
    await device.settle();
    expect(headings()).toEqual([sections.assigned]);
    expect(opened()).toEqual({ caretakers: "false" });
    expect(summary("caretakers")).toMatchObject({ count: "1", people: [ROSA.id] });
    await openSection("caretakers");
    const caretakers = section(sections.assigned);
    expect(caretakers?.textContent).toContain("Rosa Delgado");
    expect(
      [...(caretakers?.querySelectorAll<HTMLElement>("[data-people-role]") ?? [])].map(
        (r) => r.dataset.peopleRole,
      ),
    ).toEqual(["driver"]);
    expect(headingButtons()).toEqual([]);
  });
});

describe("I'll take it", () => {
  afterEach(() => vi.useRealTimers());

  test("on the entry page: a button, which takes the role; the last one taken, Needs someone hides and focus is on the chip in Assigned to", async () => {
    const device = await open(VISIT.id, "viewer");
    await userEvent.click(claimButton());
    await waitUntil(() => !section(sections.needsSomeone), "Needs someone hidden");
    // Assigned to opens with the role taken, and focus is on its ×.
    const x = () => section(sections.assigned)?.querySelector("[data-people-role=driver] [data-chip] button");
    await waitUntil(() => !!x() && document.activeElement === x(), "focus on the chip's ×");
    expect(sectionToggle("caretakers")?.getAttribute("aria-expanded")).toBe("true");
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

describe("in Spanish", () => {
  test("a stored event: the Seeing and Going to rows, linked todos and the ⋯ menu's visit prep are in Spanish", async () => {
    await applyLanguage("es");
    await open(VISIT.id);
    await waitUntil(() => headings().length === 6, "six sections");
    expect(headings().slice(0, 3)).toEqual(["Con quién", "Adónde", "Asignado a"]);
    await expect.element(page.getByRole("heading", { name: "Tareas", exact: true })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Vincular una tarea" })).toBeVisible();
    await userEvent.click(await found(() => HEADER()?.querySelector("[data-entry-actions]")));
    await expect.element(page.getByRole("menuitem", { name: "Preparar esta visita" })).toBeVisible();
  });

  test("a new event: the repeat button says whether it repeats", async () => {
    await applyLanguage("es");
    await open("new?kind=event");
    await expect.element(page.getByRole("button", { name: "Repetir: No se repite" })).toBeVisible();
  });
});
