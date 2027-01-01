import { describe, expect, test, afterEach } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import type { DeviceRoute } from "../../../../../test/device";
import {
  at,
  condition,
  fx,
  TEST_GROUP,
  conditionChangeEntry,
  todo,
  TEST_TIME_ZONE,
  TEST_USER,
  hoursAgo,
} from "../../../../../test/fixtures";
import type { GroupRole } from "../../../../../test/fixtures";
import { waitUntil, found } from "../../../../../test/found";
import { holdAnswers } from "../../../../../test/holdAnswers";
import { getByCss } from "../../../../../test/locators";
import * as search from "./route";
import * as searchRoute from "./route";
import { conditionStatus } from "@caretook/data/labels/conditions";
import * as profile from "../profile/route";
import * as viewCondition from "../profile/conditions/view/route";
import { formatTime } from "~/lib/core/format";
import { plain } from "../medications/medicationWorld";
import { TIMELINE_ROUTES } from "../timeline/timelineWorld";
import * as todoRoute from "../todo/route";
import { addDays, localDate } from "@caretook/data/domain";
import { applyLanguage } from "~/lib/i18n/language";

describe("easy result sheet", () => {
  // The easy roles' read-only sheet over search (EasyResultSheet) reads the
  // opened row live (B-469): another member's edit synced in while it's open
  // shows the new values, and a synced delete (or the row leaving the device)
  // says it's gone. Opening the sheets at all is easyRolePages.browser.test.tsx's.

  const url = `/app/groups/${TEST_GROUP.id}/search?q=lark`;
  const LARK_VALUES = { name: "Dr. Mira Lark", phones: [{ label: "Office", number: "555-0100" }] };
  const LARK = fx.provider(LARK_VALUES);
  const DROPS_VALUES = { name: "Larkspur drops", dose: "2 drops" };
  const DROPS = fx.medication(DROPS_VALUES);
  const KNEE_VALUES = { name: "Lark knee", note: "Worse on stairs" };
  const KNEE = condition(KNEE_VALUES);

  const open = () =>
    renderWithDevice({
      route: { path: "/app/groups/:groupId/search", module: search },
      url,
      role: "easy_helper",
      search: true,
      fixtures: [LARK, DROPS, KNEE],
    });

  const sheet = () => document.querySelector<HTMLElement>("[role=dialog] [data-easy-sheet]");
  const dialogText = () => plain(document.querySelector("[role=dialog]")) ?? "";
  const openSheet = async (type: string) => {
    await userEvent.click(getByCss(`[data-result="${type}"] button[data-opens-sheet]`));
    await waitUntil(() => sheet()?.dataset.easySheet === type, `the ${type}'s sheet`);
  };
  const fact = (line: string) => plain(sheet()?.querySelector(`[data-easy-fact="${line}"]`)) ?? "";

  describe("an open easy sheet", () => {
    test("each shows a synced change, then says it's gone: a provider's edit and delete, a medication's dose change and leaving the device, a condition's note and delete", async () => {
      const device = await open();
      await openSheet("provider");
      expect(dialogText()).toContain("555-0100");
      // The one provider icon (B-2510).
      expect(sheet()?.querySelector("[data-provider-type]")).not.toBeNull();

      // Renamed so it no longer matches "lark": the open sheet still follows it.
      await device.sync([
        fx.provider({
          id: LARK.id,
          name: "Dr. Mira Wren",
          phones: [{ label: "Office", number: "555-0199" }],
        }),
      ]);
      await device.settle();
      await expect.poll(dialogText).toContain("555-0199");
      expect(dialogText()).toContain("Dr. Mira Wren");
      expect(sheet()?.hasAttribute("data-gone")).toBe(false);

      await device.sync([fx.provider({ ...LARK_VALUES, id: LARK.id, deletedAt: at() })]);
      await device.settle();
      await expect.poll(() => sheet()?.hasAttribute("data-gone")).toBe(true);
      expect(dialogText()).not.toContain("Dr. Mira Wren");
      expect(dialogText()).not.toContain("555-0100");
      await userEvent.click(page.getByRole("button", { name: "Done" }));
      await waitUntil(() => !sheet(), "the sheet closing");

      await openSheet("medication");
      expect(fact("schedule")).toContain("2 drops");
      // The one medication icon (B-2510).
      expect(sheet()?.querySelector("[data-medication-icon]")).not.toBeNull();

      await device.sync([fx.medication({ ...DROPS_VALUES, id: DROPS.id, dose: "3 drops" })]);
      await device.settle();
      await expect.poll(() => fact("schedule")).toContain("3 drops");

      await device.unsync([DROPS]);
      await device.settle();
      await expect.poll(() => sheet()?.hasAttribute("data-gone")).toBe(true);
      expect(fact("schedule")).toBe("");
      await userEvent.click(page.getByRole("button", { name: "Done" }));
      await waitUntil(() => !sheet(), "the sheet closing");

      await openSheet("condition");
      expect(fact("note")).toContain("Worse on stairs");

      await device.sync([condition({ ...KNEE_VALUES, id: KNEE.id, note: "Better since the brace" })]);
      await device.settle();
      await expect.poll(() => fact("note")).toContain("Better since the brace");

      await device.sync([condition({ ...KNEE_VALUES, id: KNEE.id, deletedAt: at() })]);
      await device.settle();
      await expect.poll(() => sheet()?.hasAttribute("data-gone")).toBe(true);
      expect(fact("note")).toBe("");
    });
  });
});

describe("search conditions", () => {
  // The recipient's conditions on the search page: a
  // condition is found by its name and its note, sits after medications and
  // before todos and entries, is marked when resolved, opens its sheet over
  // the profile (closing it comes back here), and drops out once deleted; its
  // changes on the timeline are found by its name. What a document holds is
  // `conditionSearchDocument`'s unit test.

  const P = "/app/groups/:groupId/profile";
  const ROUTES: DeviceRoute[] = [
    { path: "/app/groups/:groupId/search", module: searchRoute },
    { path: P, module: profile, children: [{ path: `${P}/conditions/:conditionId`, module: viewCondition }] },
  ];
  const searchUrl = (q: string) => `/app/groups/${TEST_GROUP.id}/search?q=${encodeURIComponent(q)}`;

  const DIABETES = condition({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c01",
    name: "Type 2 diabetes",
    sinceYear: 2015,
    note: "Diet-controlled",
  });
  const PREDIABETES = condition({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c02",
    name: "Prediabetes",
    status: "resolved",
  });
  const GONE = condition({
    id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7c03",
    name: "Diabetes insipidus",
    deletedAt: at(),
  });
  const ADDED = conditionChangeEntry({ conditionId: DIABETES.id, conditionName: "Type 2 diabetes" });
  const world = () => [
    DIABETES,
    PREDIABETES,
    GONE,
    ADDED,
    fx.medication({ name: "Metformin", reason: "Diabetes" }),
    fx.note({ text: "Asked about the diet" }),
  ];

  const open = (url: string) =>
    renderWithDevice({ route: ROUTES, url, fixtures: world(), search: true, role: "caretaker" });

  const sectionOrder = () =>
    [...document.querySelectorAll<HTMLElement>("[data-section]")].map((s) => s.dataset.section);
  const results = (type: string) =>
    [...document.querySelectorAll<HTMLElement>(`[data-result="${type}"]`)].map((r) => r.dataset.resultId);
  const result = (id: string) => document.querySelector<HTMLElement>(`[data-result-id="${id}"]`);

  /** Type `text` into the page's field and wait for its results. */
  const searchFor = async (text: string) => {
    const field = await found(() => document.querySelector<HTMLInputElement>("[data-search-field]"));
    await userEvent.fill(field, text);
    await expect
      .poll(() => {
        const status = document.querySelector<HTMLElement>("[data-search-status]");
        return status?.dataset.for === text && !status.textContent.startsWith("Preparing");
      })
      .toBe(true);
  };

  describe("search: conditions", () => {
    test('"diabetes" finds the conditions after medications and the change entry; a condition matches by its note and a resolved one is marked; one opens its sheet over the profile and closing it comes back to the search', async () => {
      const device = await open(searchUrl("diabetes"));
      await expect.poll(sectionOrder).toEqual(["medication", "condition", "entry"]);
      // Prediabetes is a different word; the deleted one has no document.
      expect(results("condition")).toEqual([DIABETES.id]);
      expect(results("entry")).toEqual([ADDED.id]);
      await expect.element(page.getByRole("heading", { name: /Conditions/ })).toBeVisible();
      expect(result(DIABETES.id)?.textContent).toContain("since 2015 · Diet-controlled");
      expect(result(ADDED.id)?.querySelector("[data-condition-entry]")?.textContent).toBe(
        "Added Type 2 diabetes",
      );
      expect(document.querySelector("[data-search-status]")?.textContent).toBe(
        "1 medication, 1 condition and 1 entry",
      );

      await searchFor("diet");
      expect(results("condition")).toEqual([DIABETES.id]);
      await searchFor("prediabetes");
      expect(results("condition")).toEqual([PREDIABETES.id]);
      expect(result(PREDIABETES.id)?.hasAttribute("data-resolved")).toBe(true);
      expect(result(PREDIABETES.id)?.querySelector("[data-marker]")?.textContent).toBe(
        conditionStatus.resolved,
      );

      await searchFor("diabetes");
      await userEvent.click(page.getByRole("link", { name: "Type 2 diabetes" }));
      await expect
        .poll(() => device.location())
        .toBe(`/app/groups/${TEST_GROUP.id}/profile/conditions/${DIABETES.id}`);
      await expect.element(page.getByRole("dialog", { name: "Type 2 diabetes" })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.poll(() => device.location()).toBe(searchUrl("diabetes"));
    });
  });
});

describe("search rows", () => {
  // Search's entries and todos are the shared rows:
  // an entry is the timeline's row (`TimelineEntryRow`, `elsewhere`): kind
  // icon, day over time, the author's avatar, a ⋯ with Copy link and no
  // Delete, opening as on the timeline; a todo is the Todos page's row
  // (`TodoRow`, `list`, with its tick): due line, assignee chip, repeat mark, its
  // title's match marked and a line from its notes.

  const G = TEST_GROUP.id;
  const ROUTES: DeviceRoute[] = [
    { path: "/app/groups/:groupId/search", module: searchRoute },
    ...TIMELINE_ROUTES,
    { path: "/app/groups/:groupId/todos/:todoId", module: todoRoute },
  ];
  const searchUrl = (q: string) => `/app/groups/${G}/search?q=${encodeURIComponent(q)}`;

  // The test clock's day is Wednesday 2027-06-09 (Los Angeles).
  const YESTERDAY_AT = "2027-06-08T17:30:00.000Z";
  const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
  const WRIST = fx.symptom({ name: "Wrist pain", occurredAt: at(new Date(YESTERDAY_AT)), createdBy: SAM.id });
  const BRACE = fx.note({
    occurredAt: at(new Date(YESTERDAY_AT)),
    text: "Wrist brace fitted",
    createdBy: SAM.id,
  });

  const today = localDate(new Date(), TEST_TIME_ZONE);
  const FORM_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f7d11";
  const FORM = todo({
    id: FORM_ID,
    title: "Insurance form",
    dueOn: addDays(today, 1),
    assigneeId: SAM.id,
    repeatRule: "FREQ=WEEKLY;INTERVAL=1",
    repeatStartsOn: addDays(today, 1),
    repeatId: FORM_ID,
  });
  const FORM_NOTES = fx.document({
    ownerId: FORM.id,
    subject: "todo",
    text: "Ask the front desk for the claim number.",
  });

  const open = (q: string, role: GroupRole = "owner") =>
    renderWithDevice({
      route: ROUTES,
      url: searchUrl(q),
      role,
      fixtures: [SAM, WRIST, BRACE, FORM, FORM_NOTES],
      search: true,
    });

  const row = (id: string) => document.querySelector<HTMLLIElement>(`[data-result-id="${id}"]`);
  const openLink = (id: string) => row(id)?.querySelector<HTMLAnchorElement>("a[aria-label]");

  /** Type `text` into the page's field and wait for its results. */
  const searchFor = async (text: string) => {
    const field = await found(() => document.querySelector<HTMLInputElement>("[data-search-field]"));
    await userEvent.fill(field, text);
    await expect
      .poll(() => {
        const status = document.querySelector<HTMLElement>("[data-search-status]");
        return status?.dataset.for === text && !status.textContent.startsWith("Preparing");
      })
      .toBe(true);
  };

  const box = (el: Element) => el.getBoundingClientRect();
  /** Where the element's text is drawn: its own box would include its padding. */
  const textBox = (el: Element) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect();
  };
  const within1px = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1);
  /** A group's heading starts at the box's left edge, its count and links end at the right. */
  const headingLinesUp = async (type: string) => {
    const section = await found(() => document.querySelector(`[data-section="${type}"]`));
    const heading = await found(() => section.querySelector("h2"));
    const list = await found(() => heading.nextElementSibling);
    within1px(box(heading.firstElementChild!).left, box(list).left);
    within1px(box(heading.lastElementChild!).right, box(list).right);
    // Only entries offer a link here: "See all N in timeline".
    if (type === "entry") {
      const link = await found(() => section.querySelector("[data-see-timeline]"));
      within1px(box(link).right, box(list).right);
    }
  };

  describe("search's rows are the shared ones", () => {
    test("an author has their name from the first render, before the members' live rows answer", async () => {
      const release = holdAnswers("SELECT m.user_id, m.role, u.name");
      await open("wrist");
      const author = (await found(() => row(WRIST.id))).querySelector(`[data-author="${SAM.id}"]`);
      expect(author?.textContent).toContain("Sam Okafor");
      expect(release()).toBeGreaterThan(0);
    });

    test("an entry: kind icon, day over time, the author's avatar, no filter links, a ⋯ with Copy link and no Delete; a todo: due line, assignee chip, repeat mark, its match marked and a line from its notes, its tick; a writer's symptom opens its edit sheet; each group's heading starts at the box's left edge, its count and links end at the right", async () => {
      const device = await open("wrist");
      const wrist = await found(() => row(WRIST.id));
      expect(wrist.dataset.result).toBe("entry");
      expect(wrist.querySelector("[data-icon-chip]")).not.toBeNull();
      expect(wrist.querySelector("[data-row-day]")?.textContent).toBe("Yesterday");
      expect(wrist.querySelector("time")?.textContent).toBe(`Yesterday${formatTime(YESTERDAY_AT)}`);
      const author = wrist.querySelector(`[data-row-footer] [data-author="${SAM.id}"]`);
      expect(author?.textContent).toContain("Sam Okafor");
      expect(wrist.querySelector('a[aria-label^="Show only"]')).toBeNull();
      // Its match is marked, as on the timeline.
      expect(wrist.querySelector("mark")?.textContent).toBe("Wrist");
      await headingLinesUp("entry");

      await userEvent.click(await found(() => wrist.querySelector('button[aria-label^="Actions for"]')));
      await expect.element(page.getByRole("menuitem", { name: "Copy link" })).toBeVisible();
      const items = [...document.querySelectorAll("[role=menuitem]")].map((m) => m.textContent?.trim());
      expect(items).not.toContain("Delete");
      expect(items).not.toContain("Edit");
      await userEvent.keyboard("{Escape}");

      await searchFor("insurance");
      const form = await found(() => row(FORM.id));
      expect(form.dataset.result).toBe("todo");
      await headingLinesUp("todo");
      expect(form.querySelector("[data-todo-look]")?.getAttribute("data-todo-look")).toBe("list");
      expect(form.querySelector("[data-todo-due]")?.textContent).toBe("Due tomorrow");
      expect(form.querySelector("[data-todo-assignee]")?.getAttribute("aria-label")).toBe("Sam Okafor");
      expect(form.querySelector("[data-repeat-mark]")).not.toBeNull();
      expect(form.querySelector("[data-todo-title] mark")?.textContent).toBe("Insurance");
      expect(form.querySelector("[data-snippet]")).toBeNull();
      expect(form.querySelector<HTMLInputElement>("[data-todo-tick]")?.checked).toBe(false);

      // A match only in its notes shows a line from them, under the due line.
      await searchFor("claim");
      const snippet = await found(() => row(FORM.id)?.querySelector("[data-snippet]"));
      expect(snippet.querySelector("mark")?.textContent).toBe("claim");
      const due = row(FORM.id)?.querySelector("[data-todo-due]");
      expect(
        due && snippet && due.compareDocumentPosition(snippet) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      await searchFor("wrist");
      expect((await found(() => row(WRIST.id))).dataset.opens).toBe("sheet");
      await userEvent.click(await found(() => openLink(WRIST.id)));
      await expect.poll(() => device.location()).toMatch(new RegExp(`/timeline/${WRIST.id}/edit`));
      await expect.element(device.screen.getByRole("dialog")).toBeVisible();
    });

    test("a viewer's note opens its page; their symptom opens nothing", async () => {
      const device = await open("wrist", "viewer");
      await found(() => row(BRACE.id));
      expect(row(WRIST.id)?.dataset.opens).toBe("none");
      expect(row(WRIST.id)?.querySelector("a")).toBeNull();
      expect(row(BRACE.id)?.dataset.opens).toBe("page");
      await userEvent.click(await found(() => openLink(BRACE.id)));
      await expect.poll(() => device.location()).toBe(`/app/groups/${G}/entries/${BRACE.id}`);
    });
  });

  describe("search's headings line up with their boxes", () => {
    test("with nothing typed: the Recent searches heading and the tip start at the list's left edge", async () => {
      localStorage.setItem(`caretook:recentSearches:${TEST_USER.id}`, JSON.stringify(["wrist"]));
      await open("");
      const recent = await found(() => document.querySelector("[data-recent-searches]"));
      const list = await found(() => recent.querySelector("ul"));
      within1px(textBox(recent.querySelector("h2")!).left, box(list).left);
      within1px(textBox(document.querySelector("[data-search-tips]")!).left, box(list).left);
    });
  });
});

describe("search spanish", () => {
  // The search page in Spanish: its own words and the kinds' names, with matching unchanged (English
  // stemming still joins another form of a word in the note: "gardens" finds "garden").

  afterEach(() => applyLanguage("en"));

  test("the page and its results are in Spanish, and an English-stemmed word still matches", async () => {
    await applyLanguage("es");
    const note = fx.note({ occurredAt: hoursAgo(2), text: "Sat in the garden with tea." });
    await renderWithDevice({
      route: [{ path: "/app/groups/:groupId/search", module: search }],
      url: `/app/groups/${TEST_GROUP.id}/search`,
      fixtures: [note],
      search: true,
    });
    const heading = await found(() => document.querySelector("main h1"));
    expect(heading.textContent).toBe("Búsqueda");
    const field = await found(() => document.querySelector<HTMLInputElement>("[data-search-field]"));
    expect(field.placeholder).toContain("Buscar");
    expect(document.querySelector("[data-search-tips]")?.textContent).toContain("Consejo");

    await userEvent.fill(field, "gardens");
    // The entries' section shows once "gardens" found the note; the line above it then counts it.
    const section = await found(() => document.querySelector("[data-section=entry] h2"));
    expect(section.textContent).toContain("Registros de la cronología");
    const status = document.querySelector<HTMLElement>("[data-search-status]");
    expect(status?.dataset.for).toBe("gardens");
    expect(status?.textContent).toBe("1 registro");
  });
});
