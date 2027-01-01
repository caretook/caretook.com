import {
  at,
  fx,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
  todo,
  entryTodo,
  hoursAgo,
  contactShare,
  recipientDetails,
  symptomType,
  medicationPass,
  pgJson,
} from "../../../../../test/fixtures";
import type { Fixtures, GroupRole, Fixture } from "../../../../../test/fixtures";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, test, vi } from "vitest";
import { commands, page as browserPage, userEvent } from "vitest/browser";
import * as booklet from "./route";
import { page as todosPage } from "./pages/todos";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { documentHandlers, documentRows, newDocumentStore, sealDocument } from "../profile/documentsWorld";
import { getByCss } from "../../../../../test/locators";
import { PRINT_WAIT_MS } from "~/components/print/controls";
import { activeWords } from "~/lib/i18n/useWords";
import * as Y from "yjs";
import {
  addDays,
  clockText,
  encodeNoteDoc,
  localDate,
  NOTE_FRAGMENT,
  NOTE_PHOTO_NODE,
  zonedInstant,
} from "@caretook/data/domain";
import { formatDate, REMOVED_PASS } from "@caretook/data/schema";
import type { ScheduleSlot } from "@caretook/data/schema";
import { page as visitNotesPage, visitWhen } from "./pages/visitNotes";
import { VISIT_PREP_HEADING } from "../../../../lib/appointments/visitPrep";
import { page as labResultsPage } from "./pages/labResults";
import { page as providersPage } from "./pages/providers";
import { providerTypes } from "@caretook/data/labels/providers";
import { page as contactsPage } from "./pages/contacts";
import { cacheSettings } from "~/lib/app-shell/me";
import { HANDOFF_FIELDS, TIMELINE_COLUMNS, TIMELINE_ROWS, page as timelinePage } from "./pages/timeline";
import { page as schedulePage } from "./pages/schedule";
import { applyLanguage } from "~/lib/i18n/language";

describe("todos page", () => {
  // The booklet's todo sheet: the open todos in the Todos tab's order (a
  // subtask indented under its parent), each with a tick box, title, due,
  // assignee and initials box, then eight blank rows to write in, under the
  // page's marks line. Every role gets it.

  const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=todos`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const today = localDate(new Date(), TEST_TIME_ZONE);
  const id = (n: number) => `7c1d2e30-5a6b-4c7d-8e9f-0a1b2c3d${String(n).padStart(4, "0")}`;
  const SAM = id(90);

  const WORLD = [
    fx.person({ id: SAM, name: "Sam Okafor" }),
    todo({ id: id(1), title: "Book the eye exam", dueOn: addDays(today, 3), assigneeId: SAM }),
    todo({ id: id(2), title: "Refill the pill organizer", dueOn: addDays(today, -2) }),
    todo({
      id: id(3),
      title: "Call the pharmacy",
      dueOn: today,
      dueTime: "23:59",
      assigneeName: "Aunt Rosa",
    }),
    todo({ id: id(4), title: "Plan the birthday" }),
    todo({ id: id(5), title: "Order the cake", parentId: id(4) }),
    todo({ id: id(6), title: "Pick up the walker", doneAt: at(new Date()), doneBy: TEST_USER.id }),
    todo({ id: id(7), title: "Return the library books", deletedAt: at(new Date()) }),
  ];

  const open = (role: GroupRole = "owner", world: Fixtures = WORLD) =>
    renderWithDevice({
      route: ROUTE,
      url: URL,
      role,
      bareDevice: true,
      fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
    });

  const sheet = () => document.querySelector("main [data-booklet-page=todos]");
  const rows = () =>
    [...(sheet()?.querySelectorAll<HTMLElement>("[data-booklet-todo]") ?? [])].map((row) => ({
      title: row.querySelector("[data-todo-field=title]")?.textContent?.trim(),
      due: row.querySelector("[data-todo-field=due]")?.textContent?.trim(),
      assignee: row.querySelector("[data-todo-field=assignee]")?.textContent?.trim(),
      depth: Number(row.dataset.todoDepth),
      boxes:
        row.querySelectorAll("[data-todo-box]").length + row.querySelectorAll("[data-todo-initials]").length,
    }));
  const writeIns = () => [...(sheet()?.querySelectorAll("[data-booklet-write-in]") ?? [])];

  const CHAIN = [20, 21, 22, 23];
  const LONG = "Ask about the walker, the ramp for the porch and the rails by the stairs ".repeat(4).trim();

  /** A tree four rows deep (one past the cap, as a row can arrive), the third title long enough to wrap. */
  const DEEP = CHAIN.map((n, depth) =>
    todo({
      id: id(n),
      title: depth === 2 ? LONG : `Step ${depth}`,
      dueOn: addDays(today, -2),
      assigneeName: "Aunt Rosa",
      ...(depth ? { parentId: id(n - 1) } : {}),
    }),
  );

  /** Where a row's tick box starts, and the left edge of each line of its title. */
  const lefts = (row: Element) => {
    const text = document.createTreeWalker(row, NodeFilter.SHOW_TEXT).nextNode();
    const range = document.createRange();
    if (text) range.selectNodeContents(text);
    return {
      box: row.querySelector("[data-todo-box]")?.getBoundingClientRect().left ?? NaN,
      lines: text ? [...range.getClientRects()].map((line) => line.left) : [],
    };
  };

  afterEach(() => commands.media(null));

  describe("the booklet's todo sheet", () => {
    test.each([
      { media: "screen", width: 420 },
      { media: "print", width: 816 }, // Letter paper
    ] as const)(
      "every depth is one equal step further in, its box under its parent's text ($media, $width px)",
      async ({ media, width }) => {
        await open("owner", DEEP);
        await browserPage.viewport(width, 900);
        await commands.media(media);
        await expect.poll(() => rows().map((row) => row.depth)).toEqual([0, 1, 2, 3]);

        const all = [...(sheet()?.querySelectorAll("[data-booklet-todo]") ?? [])].map(lefts);
        const boxes = all.map((row) => row.box);
        const titles = all.map((row) => row.lines[0] ?? NaN);
        // A subtask's box starts where its parent's title does, and its title as far along.
        for (const depth of [1, 2, 3]) {
          expect(boxes[depth]).toBeCloseTo(titles[depth - 1] ?? NaN, 0);
          expect((boxes[depth] ?? NaN) - (boxes[depth - 1] ?? NaN)).toBeCloseTo(40, 0);
          expect((titles[depth] ?? NaN) - (titles[depth - 1] ?? NaN)).toBeCloseTo(40, 0);
        }
        // A wrapped title's lines share one edge.
        expect(all[2]?.lines.length).toBeGreaterThan(1);
        for (const left of all[2]?.lines ?? []) expect(left).toBeCloseTo(titles[2] ?? NaN, 0);
        // The write-in rows' boxes line up with the top level's.
        expect(writeIns().length).toBe(8);
        for (const row of writeIns()) expect(lefts(row).box).toBeCloseTo(boxes[0] ?? NaN, 0);
        // Nothing pushes the page itself wider than the screen or the paper.
        expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
      },
    );

    test("open todos only, overdue and today first, then by due, undated last, each with its boxes; a subtask under its parent; eight blank write-in rows follow, each with its boxes, under the marks line", async () => {
      await open();
      await expect.element(getByCss("main [data-booklet-page=todos]")).toBeInTheDocument();
      await expect.poll(rows).toEqual([
        {
          title: "Refill the pill organizer",
          due: `Overdue · ${formatDate(addDays(today, -2))}`,
          assignee: "",
          depth: 0,
          boxes: 2,
        },
        {
          title: "Call the pharmacy",
          due: `${formatDate(today)} ${clockText("23:59", activeWords())}`,
          assignee: "Aunt Rosa",
          depth: 0,
          boxes: 2,
        },
        {
          title: "Book the eye exam",
          due: formatDate(addDays(today, 3)),
          assignee: "Sam Okafor",
          depth: 0,
          boxes: 2,
        },
        { title: "Plan the birthday", due: "", assignee: "", depth: 0, boxes: 2 },
        { title: "Order the cake", due: "", assignee: "", depth: 1, boxes: 2 },
      ]);
      const left = (n: number) =>
        sheet()?.querySelector(`[data-booklet-todo="${id(n)}"] [data-todo-field=title]`) as HTMLElement;
      const indent = (n: number) => parseFloat(getComputedStyle(left(n)).paddingLeft);
      expect(indent(5)).toBeGreaterThan(indent(4));

      // Eight blank write-in rows follow, each with a tick box and an initials box, and the header shows the marks line.
      expect(writeIns()).toHaveLength(8);
      for (const row of writeIns()) {
        expect(row.querySelector("[data-todo-box]")).not.toBeNull();
        expect(row.querySelector("[data-todo-initials]")).not.toBeNull();
        expect(row.textContent?.trim()).toBe("");
      }
      // The write-ins come after the last todo.
      const all = [...(sheet()?.querySelectorAll("tbody tr") ?? [])];
      expect(all.slice(-8)).toEqual(writeIns());
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(todosPage.title);
      expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(todosPage.marks);
    });

    test("a viewer gets the page; with no open todos it shows the write-in rows alone", async () => {
      await open("viewer", [
        todo({ title: "Pick up the walker", doneAt: at(new Date()), doneBy: TEST_USER.id }),
      ]);
      await expect.poll(() => writeIns().length).toBe(8);
      expect(rows()).toEqual([]);
      expect(document.querySelector<HTMLInputElement>("main [data-booklet-pick=todos]")?.checked).toBe(true);
    });
  });
});

describe("visit notes page", () => {
  // The booklet's visit notes: a sheet per Event in the next 14 days (not
  // cancelled), soonest first, each with the Event's title, day and time,
  // place and providers; "Since your last visit" when visit prep has something
  // to say; its open linked todos as questions; its own notes. Nothing to
  // write in, and a part with nothing in it is left out. With no Events, one
  // line says so.

  const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const H = 3_600_000;
  const ahead = (hours: number) => new Date(Date.now() + hours * H);

  const LARK = fx.provider({ name: "Dr. Mira Lark" });
  const ORTIZ = fx.provider({ name: "Dr. Ben Ortiz", address: "40 Harbor Rd, Springfield" });
  const LAST_VISIT = fx.event({ title: "Checkup with Dr. Lark", occurredAt: hoursAgo(20 * 24) });
  const LISINOPRIL = fx.medication();
  // Since the last visit with Dr. Lark: in that Event's summary.
  const STARTED = fx.medicationChange({ medicationId: LISINOPRIL.id, occurredAt: hoursAgo(5 * 24) });

  const SOON_AT = ahead(2 * 24);
  const SOON_ENDS = ahead(2 * 24 + 1);
  const SOON = fx.event({
    title: "Visit with Dr. Lark",
    occurredAt: at(SOON_AT),
    endsAt: at(SOON_ENDS),
    place: "Lark Clinic, 12 Elm St",
  });
  const LATER_AT = ahead(6 * 24);
  // No place typed: the provider's address prints.
  const LATER = fx.event({ title: "Heart check", occurredAt: at(LATER_AT) });
  const CANCELLED = fx.event({ title: "Dentist", occurredAt: at(ahead(4 * 24)), cancelledAt: hoursAgo(1) });
  const FAR = fx.event({ title: "Eye exam", occurredAt: at(ahead(20 * 24)) });

  const OPEN_TODO = todo({ title: "Ask about the dizzy spells" });
  const DONE_TODO = todo({ title: "Bring the pill box", doneAt: hoursAgo(2), doneBy: TEST_USER.id });

  const SOON_NOTES = fx.document({
    ownerId: SOON.id,
    text: "Bring the blood pressure log\n• Park at the back",
  });
  // Opened once and left empty.
  const LATER_NOTES = fx.document({ ownerId: LATER.id, text: "" });

  const base = (role: GroupRole): Fixture[] => [
    fx.group(),
    fx.recipient(),
    fx.member({ userId: TEST_USER.id, role }),
  ];

  const world = (): Fixture[] => [
    SOON_NOTES,
    LATER_NOTES,
    LARK,
    ORTIZ,
    LAST_VISIT,
    fx.link(LAST_VISIT.id, LARK.id),
    LISINOPRIL,
    STARTED,
    // Later first, so the order comes from the sheet, not the seed.
    LATER,
    fx.link(LATER.id, ORTIZ.id),
    SOON,
    fx.link(SOON.id, LARK.id),
    CANCELLED,
    fx.link(CANCELLED.id, LARK.id),
    FAR,
    OPEN_TODO,
    DONE_TODO,
    entryTodo(SOON.id, OPEN_TODO.id),
    entryTodo(SOON.id, DONE_TODO.id),
  ];

  const open = (fixtures: Fixture[], role: GroupRole = "owner", url = `${BASE}?pages=${visitNotesPage.id}`) =>
    renderWithDevice({ route: ROUTE, url, role, bareDevice: true, fixtures: [...base(role), ...fixtures] });

  const sheet = () => document.querySelector(`main [data-booklet-page="${visitNotesPage.id}"]`);
  const sections = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-visit-notes]") ?? [])];
  const section = (id: string) => sheet()?.querySelector<HTMLElement>(`[data-visit-notes="${id}"]`);
  const field = (el: Element | null | undefined, name: string) =>
    el?.querySelector(`[data-visit-field="${name}"]`)?.textContent?.trim();
  const ready = async () => {
    await expect.element(getByCss(`main [data-booklet-page="${visitNotesPage.id}"]`)).toBeInTheDocument();
  };
  /** Anything on the sheet to write on or tick. */
  const writeIns = () =>
    sheet()?.querySelectorAll("[data-booklet-write-line], [data-booklet-marks], input, table").length;

  describe("the booklet's visit notes", () => {
    test("a sheet per upcoming Event, soonest first, each with its title, day and time, place and providers; cancelled and far-off ones get none; what's changed since a past visit, open linked todos as questions and the Event's notes; nothing to write in", async () => {
      await open(world());
      await ready();
      expect(sections().map((s) => s.dataset.visitNotes)).toEqual([SOON.id, LATER.id]);

      const soon = section(SOON.id);
      expect(field(soon, "title")).toBe("Visit with Dr. Lark");
      expect(field(soon, "when")).toBe(
        visitWhen(
          {
            id: SOON.id,
            occurredAt: SOON_AT.toISOString(),
            endsAt: SOON_ENDS.toISOString(),
            timeZone: TEST_TIME_ZONE,
          },
          TEST_TIME_ZONE,
        ),
      );
      expect(field(soon, "place")).toBe("Lark Clinic, 12 Elm St");
      expect(field(soon, "providers")).toBe("With Dr. Mira Lark");

      const later = section(LATER.id);
      expect(field(later, "title")).toBe("Heart check");
      expect(field(later, "when")).toBe(
        visitWhen(
          { id: LATER.id, occurredAt: LATER_AT.toISOString(), timeZone: TEST_TIME_ZONE },
          TEST_TIME_ZONE,
        ),
      );
      expect(field(later, "place")).toBe("40 Harbor Rd, Springfield");
      expect(field(later, "providers")).toBe("With Dr. Ben Ortiz");

      // Each sheet but the first starts a new sheet of paper, under the booklet's header.
      expect(sections().map((s) => s.classList.contains("print:break-before-page"))).toEqual([false, true]);
      for (const s of sections()) {
        expect(field(s, "title")).toBeTruthy();
        expect(s.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(visitNotesPage.title);
      }
      expect(writeIns()).toBe(0);
      expect(visitNotesPage.marks).toBeNull();

      // An open linked todo is a question; a done one isn't printed.
      const questions = [...(soon?.querySelectorAll<HTMLElement>("[data-visit-question]") ?? [])];
      expect(questions.map((q) => [q.dataset.visitQuestion, q.textContent?.trim()])).toEqual([
        [OPEN_TODO.id, "Ask about the dizzy spells"],
      ]);

      // The Event's own notes, formatted.
      const notes = soon?.querySelector("[data-visit-event-notes]");
      expect(notes?.textContent).toContain("Bring the blood pressure log");
      expect(notes?.querySelector("li")?.textContent?.trim()).toBe("Park at the back");

      // The other Event has no linked todos and an empty document: neither part prints.
      expect(later?.querySelector("[data-visit-questions]")).toBeNull();
      expect(later?.querySelector("[data-visit-event-notes]")).toBeNull();

      // An Event whose provider had a past visit shows what's changed since.
      const summary = () => section(SOON.id)?.querySelector("[data-visit-summary]")?.textContent ?? "";
      await expect.poll(summary).toContain(VISIT_PREP_HEADING);
      expect(summary()).toContain("Medication changes");
      expect(summary()).toContain("Lisinopril");
    });

    test("with nothing logged, an Event's sheet has no summary", async () => {
      const quiet = fx.event({ title: "Quiet visit", occurredAt: at(ahead(3 * 24)) });
      await open([quiet]);
      await ready();
      expect(sections().map((s) => s.dataset.visitNotes)).toEqual([quiet.id]);
      expect(section(quiet.id)?.querySelector("[data-visit-summary]")).toBeNull();
    });

    test("a summary prepared on the Event prints once, in its notes", async () => {
      const visit = fx.event({ title: "Checkup", occurredAt: at(ahead(3 * 24)) });
      await open([
        visit,
        LISINOPRIL,
        STARTED,
        fx.document({
          ownerId: visit.id,
          text: `${VISIT_PREP_HEADING} · May 10 – Jun 9\nSymptoms\n• Slept badly`,
        }),
      ]);
      await ready();
      expect(section(visit.id)?.querySelector("[data-visit-event-notes]")?.textContent).toContain(
        "Slept badly",
      );
      expect(section(visit.id)?.querySelector("[data-visit-summary]")).toBeNull();
    });

    test("a summary prepared before the latest entries prints in the notes, under the live one", async () => {
      const visit = fx.event({ title: "Checkup", occurredAt: at(ahead(3 * 24)) });
      const labs = fx.labResults({
        occurredAt: hoursAgo(48),
        details: pgJson({ results: [{ name: "Sodium", value: 131, unit: "mmol/L" }] }),
      });
      await open([
        visit,
        labs,
        fx.document({ ownerId: visit.id, text: `${VISIT_PREP_HEADING} · May 5 – Jun 1\n• Slept badly` }),
      ]);
      await ready();
      const parts = [
        ...(section(visit.id)?.querySelectorAll("[data-visit-summary], [data-visit-event-notes]") ?? []),
      ].map((el) => el.textContent);
      expect(parts).toEqual([
        expect.stringContaining("Sodium 131 mmol/L"),
        expect.stringContaining("Slept badly"),
      ]);
    });

    describe("notes that hold only a photo", () => {
      const picture = (id: string) =>
        section(id)?.querySelector<HTMLImageElement>("[data-visit-event-notes] img[data-note-photo]");
      const printButton = () =>
        [...document.querySelectorAll<HTMLButtonElement>("[data-booklet-controls] button")].find((b) =>
          b.textContent?.includes("Print"),
        );

      /** The booklet with the note's photo on the Event, its preview's link held until `release`. */
      const openPhoto = async () => {
        const visit = fx.event({ title: "Checkup", occurredAt: at(ahead(3 * 24)) });
        const doc = new Y.Doc();
        // Its own each time: a preview once read is kept, by the photo's id.
        const photoId = crypto.randomUUID();
        const photo = new Y.XmlElement(NOTE_PHOTO_NODE);
        doc.getXmlFragment(NOTE_FRAGMENT).push([photo]);
        photo.setAttribute("id", photoId);
        const store = newDocumentStore();
        store.documents.push(
          await sealDocument(store, { id: photoId, kind: "entry", entryId: visit.id, name: "Rash" }),
        );
        const api = documentHandlers(store, "owner", () => Promise.resolve());
        let release = () => undefined as void;
        const asked = vi.fn();
        const up = new Promise<void>((resolve) => (release = resolve));
        await renderWithDevice({
          route: ROUTE,
          url: `${BASE}?pages=${visitNotesPage.id}`,
          role: "owner",
          connected: true,
          api: {
            ...api,
            "documents.previewLinks": (input: unknown) => {
              asked();
              return up.then(() => api["documents.previewLinks"](input));
            },
          },
          fixtures: [
            ...base("owner"),
            visit,
            fx.document({ ownerId: visit.id, text: "", snapshot: encodeNoteDoc(doc) }),
            documentRows(store, "owner"),
          ],
        });
        await ready();
        // Its preview is on its way, so Print is held.
        await expect.poll(() => asked.mock.calls.length).toBeGreaterThan(0);
        return { visit, release: () => release() };
      };
      afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
      });

      test("print its picture, and Print pressed before it is read waits for it", async () => {
        const { visit, release } = await openPhoto();
        const drawn: boolean[] = [];
        const print = vi.spyOn(window, "print").mockImplementation(() => {
          drawn.push(!!picture(visit.id)?.naturalWidth);
        });
        await userEvent.click(await found(printButton));
        await expect.poll(() => printButton()?.getAttribute("aria-busy")).toBe("true");
        expect(print).not.toHaveBeenCalled();
        release();
        await expect.poll(() => drawn).toEqual([true]);
        // Ready now: the next press prints at once.
        await userEvent.click(await found(printButton));
        await expect.poll(() => drawn).toEqual([true, true]);
      });

      /** Print pressed while the photo is held, on a clock the test turns. */
      const pressed = async () => {
        await openPhoto();
        const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
        const button = await found(printButton);
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
        flushSync(() => button.click());
        expect(button.getAttribute("aria-busy")).toBe("true");
        return print;
      };

      test("print without a picture that never comes, once the limit is up", async () => {
        const print = await pressed();
        vi.advanceTimersByTime(PRINT_WAIT_MS - 100);
        expect(print).not.toHaveBeenCalled();
        vi.advanceTimersByTime(200);
        expect(print).toHaveBeenCalledOnce();
      });

      test("print nothing once the last page is unticked, the wait dropped", async () => {
        const print = await pressed();
        const tick = await found(() =>
          document.querySelector<HTMLInputElement>("[data-booklet-controls] input[type=checkbox]:checked"),
        );
        flushSync(() => tick.click());
        vi.advanceTimersByTime(PRINT_WAIT_MS * 2);
        expect(print).not.toHaveBeenCalled();
      });
    });

    test("a lab result since the last visit is enough for a summary", async () => {
      const visit = fx.event({ title: "Checkup", occurredAt: at(ahead(3 * 24)) });
      const labs = fx.labResults({
        occurredAt: hoursAgo(48),
        details: pgJson({ results: [{ name: "Sodium", value: 131, unit: "mmol/L" }] }),
      });
      await open([visit, labs]);
      await ready();
      expect(section(visit.id)?.querySelector("[data-visit-summary]")?.textContent).toContain(
        "Sodium 131 mmol/L",
      );
    });

    test("with no upcoming Events, one line says so, with nothing to write in", async () => {
      await open([CANCELLED, FAR]);
      await ready();
      expect(sections()).toEqual([]);
      expect(sheet()?.querySelector("[data-visit-none]")?.textContent).toBe("No Events in the next 14 days.");
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(
        visitNotesPage.title,
      );
      expect(writeIns()).toBe(0);
    });
  });
});

describe("lab results page", () => {
  // The booklet's lab results: each test's latest result from the past 12
  // months, by name, with its flag, range and day; every role gets it.

  const DAY = 24;
  const report = (
    daysAgo: number,
    results: object[],
    rest: Parameters<typeof fx.labResults>[0] = {},
  ): Fixture => fx.labResults({ occurredAt: hoursAgo(daysAgo * DAY), details: pgJson({ results }), ...rest });
  const sodium = (value: number) => ({ name: "Sodium", value, unit: "mmol/L", low: 135, high: 145 });

  const open = (fixtures: Fixture[], role: GroupRole = "viewer") =>
    renderWithDevice({
      route: { path: "/app/groups/:groupId/booklet", module: booklet },
      url: `/app/groups/${TEST_GROUP.id}/booklet?pages=${labResultsPage.id}`,
      role,
      bareDevice: true,
      fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), ...fixtures],
    });
  const sheet = () => document.querySelector(`main [data-booklet-page="${labResultsPage.id}"]`);
  const results = () =>
    [...(sheet()?.querySelectorAll("[data-lab-result]") ?? [])].map((row) =>
      ["name", "value", "flag", "range", "day"].map(
        (part) => row.querySelector(`[data-lab-part="${part}"]`)?.textContent ?? null,
      ),
    );

  test("each test's latest result of the past 12 months, by name; a viewer gets the page", async () => {
    await open([
      report(90, [sodium(138), { name: "Ferritin", text: "<5" }]),
      report(3, [sodium(131), { name: "albumin", value: 4.1 }], {
        // All day on Jun 2 in Auckland, when it was still Jun 1 for the recipient.
        occurredAt: at("2027-06-01T12:00:00Z"),
        allDay: 1,
        timeZone: "Pacific/Auckland",
      }),
      report(396, [{ name: "Vitamin D", value: 30 }]),
      report(1, [sodium(150)], { deletedAt: hoursAgo(1) }),
      report(1, [sodium(151)], { groupId: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f9b01" }),
    ]);
    const range = "Normal range 135 to 145";
    const spring = formatDate(localDate(new Date(hoursAgo(90 * DAY)), TEST_TIME_ZONE));
    await expect.poll(results).toEqual([
      ["albumin", "4.1", null, null, "Jun 2, 2027"],
      ["Ferritin", "<5", null, null, spring],
      ["Sodium", "131 mmol/L", "Low", range, "Jun 2, 2027"],
    ]);
  });

  test("with none in the past 12 months, the empty line alone", async () => {
    await open([report(396, [sodium(140)])]);
    await expect.poll(() => !!sheet()?.querySelector("[data-lab-results-empty]")).toBe(true);
    expect(results()).toEqual([]);
  });
});

describe("providers page", () => {
  // The booklet's providers list: grouped by type in the directory's order,
  // by name within a group, each with its specialty, labelled phones and
  // address; deleted providers left out; every role gets it.

  const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=providers`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const lark = fx.provider({
    name: "Dr. Mira Lark",
    specialty: "Family medicine",
    phones: [
      { label: "Office", number: "(555) 010-2200" },
      { label: "After hours", number: "(555) 010-2299" },
    ],
    address: "12 Example Lane\nSpringfield",
  });
  const alvarez = fx.provider({ name: "Dr. Ana Alvarez", specialty: "Cardiology", phones: [] });
  const clinic = fx.provider({
    type: "practice",
    name: "Maple Street Clinic",
    specialty: null,
    phones: [{ label: "Front desk", number: "(555) 010-3300" }],
  });
  const pharmacy = fx.provider({
    type: "pharmacy",
    name: "Corner Pharmacy",
    specialty: null,
    phones: [{ label: "", number: "(555) 010-4400" }],
    address: "1 Main St",
  });
  const helper = fx.provider({ type: "other", name: "Ride Share Co", specialty: "Transport", phones: [] });
  const gone = fx.provider({ name: "Dr. Gone Away", deletedAt: hoursAgo(24) });

  const PLURALS = ["clinician", "practice", "pharmacy", "other"].map(
    (t) => providerTypes[t as keyof typeof providerTypes],
  );

  const WORLD = [lark, alvarez, clinic, pharmacy, helper, gone];

  const open = ({ role = "owner", world = WORLD }: { role?: GroupRole; world?: Fixtures } = {}) =>
    renderWithDevice({
      route: ROUTE,
      url: URL,
      role,
      bareDevice: true,
      fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
    });

  const sheet = () => document.querySelector("main [data-booklet-page=providers]");
  const groups = () =>
    [...(sheet()?.querySelectorAll<HTMLElement>("[data-providers-group]") ?? [])].map((section) => ({
      title: section.querySelector("h3")?.textContent?.trim(),
      names: [...section.querySelectorAll("[data-providers-field=name]")].map((el) => el.textContent?.trim()),
    }));
  const row = (id: string) => sheet()?.querySelector(`[data-providers-row="${id}"]`);
  const rowField = (id: string, f: string) =>
    row(id)?.querySelector(`[data-providers-field="${f}"]`)?.textContent?.trim();
  const phones = (id: string) =>
    [...(row(id)?.querySelectorAll("[data-providers-phone]") ?? [])].map((el) => el.textContent?.trim());

  describe("the booklet's providers list", () => {
    test("grouped clinicians, practices, pharmacies, other, by name; each with specialty, labelled phones and address; a provider added on another device shows live", async () => {
      const device = await open();
      await expect.poll(groups).toEqual([
        { title: PLURALS[0], names: ["Dr. Ana Alvarez", "Dr. Mira Lark"] },
        { title: PLURALS[1], names: ["Maple Street Clinic"] },
        { title: PLURALS[2], names: ["Corner Pharmacy"] },
        { title: PLURALS[3], names: ["Ride Share Co"] },
      ]);
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent).toBe(providersPage.title);
      expect(rowField(lark.id, "specialty")).toBe("· Family medicine");
      expect(phones(lark.id)).toEqual(["Office: (555) 010-2200", "After hours: (555) 010-2299"]);
      expect(rowField(lark.id, "address")).toBe("12 Example Lane, Springfield");
      expect(phones(alvarez.id)).toEqual([]);
      expect(rowField(clinic.id, "specialty")).toBeUndefined();
      expect(phones(pharmacy.id)).toEqual(["(555) 010-4400"]);
      expect(rowField(pharmacy.id, "address")).toBe("1 Main St");
      // The deleted provider is left out.
      expect(row(gone.id)).toBeNull();
      expect(sheet()?.textContent).not.toContain("Gone Away");

      // It stays live: a provider added on another device shows before printing.
      await device.sync([fx.provider({ name: "Dr. Ben Okafor", specialty: "Neurology" })]);
      await device.settle();
      await expect
        .poll(() => groups()[0]?.names)
        .toEqual(["Dr. Ana Alvarez", "Dr. Ben Okafor", "Dr. Mira Lark"]);
    });

    test("with no providers (or only deleted ones), the empty note alone", async () => {
      await open({ world: [gone] });
      await expect.poll(() => !!sheet()?.querySelector("[data-providers-empty]")).toBe(true);
      expect(groups()).toEqual([]);
    });

    test("a viewer gets the page", async () => {
      await open({ role: "viewer" });
      await expect.poll(() => groups().map((g) => g.title)).toEqual(PLURALS);
    });
  });
});

describe("contacts page", () => {
  // The booklet's care team contacts page, opened alone (`?pages=contacts`):
  // who to call first (members and saved people, in the
  // emergency order with the primary marked), the care team with what they
  // share, providers to call with the after-hours numbers called out, and
  // pharmacies; the same for a viewer, and a section
  // with nothing in it is left out. From `sm` and in print, Call first and Care
  // team are the page's two columns, each list reading down one; on a phone,
  // stacked.

  const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=contacts`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const SAM = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a02", name: "Sam Okafor" };
  const RITA = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6a03", name: "Rita Okafor" };
  const MEMBERSHIP = {
    me: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6d01",
    sam: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6d02",
    rita: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6d03",
  };
  const NORA = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f6e01";

  const MEMBERS = (role: GroupRole) => [
    fx.member({
      id: MEMBERSHIP.me,
      userId: TEST_USER.id,
      role,
      relationship: "Grandson",
      emergencyRank: 2,
      isPrimaryContact: 0,
    }),
    contactShare({
      memberId: MEMBERSHIP.me,
      userId: TEST_USER.id,
      phones: [{ label: "Mobile", number: "(555) 010-7001" }],
    }),
    fx.user({ id: SAM.id, name: SAM.name }),
    fx.member({
      id: MEMBERSHIP.sam,
      userId: SAM.id,
      role: "caretaker",
      relationship: "Aide from Brightside Care",
      emergencyRank: 1,
      isPrimaryContact: 1,
    }),
    contactShare({
      memberId: MEMBERSHIP.sam,
      userId: SAM.id,
      phones: [{ label: "", number: "(555) 010-7002" }],
    }),
    fx.user({ id: RITA.id, name: RITA.name }),
    fx.member({ id: MEMBERSHIP.rita, userId: RITA.id, role: "viewer" }),
  ];

  const DETAILS = recipientDetails({ phones: [{ label: "Home", number: "(555) 010-7100" }] });

  // Third on the list, and one of the saved people the providers' list would have.
  const NURSE = fx.provider({
    id: NORA,
    name: "Nora Example",
    specialty: "Home nurse",
    phones: [{ label: "", number: "(555) 010-7044" }],
    emergencyRank: 3,
  });

  const DOCTOR = fx.provider({
    name: "Dr. Mira Lark",
    specialty: "Family medicine",
    phones: [
      { label: "Office", number: "(555) 010-0100" },
      { label: "After hours", number: "(555) 010-0199" },
    ],
  });
  const PRACTICE = fx.provider({
    type: "practice",
    name: "Hillside Clinic",
    specialty: null,
    phones: [{ label: "Front desk", number: "(555) 010-0300" }],
  });
  const PHARMACY = fx.provider({
    type: "pharmacy",
    name: "Birch Street Pharmacy",
    specialty: null,
    phones: [{ label: "Pharmacy", number: "(555) 010-0400" }],
  });
  const PROVIDERS = [
    DOCTOR,
    PRACTICE,
    PHARMACY,
    NURSE,
    fx.provider({ name: "Dr. Old Example", status: "past" }),
    fx.provider({ name: "Dr. Gone Example", deletedAt: hoursAgo(24) }),
  ];

  const open = ({
    role = "owner",
    members,
    world = [DETAILS, PROVIDERS],
    width,
  }: { role?: GroupRole; members?: Fixtures; world?: Fixtures; width?: number } = {}) =>
    renderWithDevice({
      route: ROUTE,
      url: URL,
      role,
      bareDevice: true,
      width,
      fixtures: [fx.group(), fx.recipient(), members ?? MEMBERS(role), world],
    });

  const contacts = () => document.querySelector("main [data-booklet-page=contacts]");
  const sections = () =>
    [...(contacts()?.querySelectorAll<HTMLElement>("[data-contacts-section]") ?? [])].map(
      (s) => s.dataset.contactsSection,
    );
  const sectionEl = (id: string) => contacts()?.querySelector(`[data-contacts-section=${id}]`);
  /** Each row of a section as "Name · relationship-or-specialty | phones" with "*" for the primary. */
  const rows = (id: string, rowSel = "li") =>
    [
      ...(sectionEl(id)?.querySelectorAll<HTMLElement>(
        `:scope > ul > ${rowSel}, :scope > ol > ${rowSel}, :scope > div > ul > ${rowSel}`,
      ) ?? []),
    ].map(
      (li) =>
        [
          li.querySelector("[data-contacts-name]")?.textContent?.trim(),
          [...li.querySelectorAll("[data-contacts-phone]")].map((p) => p.textContent?.trim()).join(", "),
        ].join(" | ") + (li.hasAttribute("data-primary") ? " *" : ""),
    );
  const text = (id: string) => sectionEl(id)?.textContent ?? "";
  const box = (el: Element | null | undefined) => {
    if (!el) throw new Error("no element");
    return el.getBoundingClientRect();
  };
  /** The left edges of a section's cards, rounded, with no repeats. */
  const cardLefts = (id: string) => [
    ...new Set([...(sectionEl(id)?.querySelectorAll("li") ?? [])].map((li) => Math.round(box(li).left))),
  ];

  describe("the care team contacts page", () => {
    test("an owner's page: call first in order with the primary and a saved person, listed once, the care team, providers with after hours, pharmacies", async () => {
      await open();
      await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
      expect(contacts()?.querySelector("[data-booklet-field=title]")?.textContent).toBe(contactsPage.title);

      expect(rows("callFirst")).toEqual([
        "Sam Okafor | (555) 010-7002 *",
        `${TEST_USER.name} | (555) 010-7001 (Mobile)`,
        "Nora Example | (555) 010-7044",
      ]);
      expect(
        sectionEl("callFirst")?.querySelector("[data-primary] [data-contacts-badge=primary]"),
      ).not.toBeNull();
      expect(text("callFirst")).toContain("Home nurse");

      // By name: Alex, Rita (who shares nothing), Sam.
      expect(rows("careTeam")).toEqual([
        `${TEST_USER.name} | (555) 010-7001 (Mobile)`,
        "Rita Okafor | ",
        "Sam Okafor | (555) 010-7002",
      ]);
      expect(text("careTeam")).toContain("Grandson");
      expect(text("careTeam")).toContain("Aide from Brightside Care");

      // Current, not removed clinicians and practices; the after-hours line again under its heading.
      expect(rows("providers")).toEqual([
        "Dr. Mira Lark | (555) 010-0100 (Office), (555) 010-0199 (After hours)",
        "Hillside Clinic | (555) 010-0300 (Front desk)",
      ]);
      expect(text("providers")).toContain("Family medicine");
      const afterHours = sectionEl("providers")?.querySelector("[data-contacts-after-hours]");
      expect(afterHours?.querySelector("h4")).not.toBeNull();
      expect(
        [...(afterHours?.querySelectorAll("li") ?? [])].map((li) =>
          li.textContent?.replace(/\s+/g, " ").trim(),
        ),
      ).toEqual(["Dr. Mira Lark (555) 010-0199 (After hours)"]);

      expect(rows("pharmacies")).toEqual(["Birch Street Pharmacy | (555) 010-0400 (Pharmacy)"]);

      // The recipient's own details never print here.
      expect(contacts()?.textContent).not.toContain("(555) 010-7100");
    });

    test("a viewer's page has everyone to call first and no recipient details", async () => {
      // The details row is on this device only to show the page doesn't use it for a viewer.
      await open({ role: "viewer" });
      await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
      expect(rows("callFirst")).toEqual([
        "Sam Okafor | (555) 010-7002 *",
        `${TEST_USER.name} | (555) 010-7001 (Mobile)`,
        "Nora Example | (555) 010-7044",
      ]);
      expect(contacts()?.textContent).not.toContain("(555) 010-7100");
      expect(rows("careTeam")).toHaveLength(3);
      expect(rows("providers")).toHaveLength(2);
    });

    test("empty sections are left out", async () => {
      await open({
        world: [fx.provider({ type: "pharmacy", name: "Birch Street Pharmacy", specialty: null })],
      });
      await expect.poll(sections).toEqual(["callFirst", "careTeam", "pharmacies"]);
    });

    describe("call first and the care team", () => {
      afterEach(() => commands.media(null));

      const sideBySide = () => {
        const callFirst = box(sectionEl("callFirst"));
        const careTeam = box(sectionEl("careTeam"));
        expect(callFirst.left).toBeLessThan(careTeam.left);
        expect(callFirst.right).toBeLessThanOrEqual(careTeam.left);
        expect(Math.round(callFirst.top)).toBe(Math.round(careTeam.top));
        expect(cardLefts("callFirst")).toHaveLength(1);
        expect(cardLefts("careTeam")).toHaveLength(1);
      };

      test("on a phone the care team sits below call first, and in print they are the two columns, even at a phone's width; from sm they are the two columns, Call first on the left, each list one column", async () => {
        await open();
        await expect.poll(sections).toEqual(["callFirst", "careTeam", "providers", "pharmacies"]);
        expect(box(sectionEl("careTeam")).top).toBeGreaterThanOrEqual(box(sectionEl("callFirst")).bottom);
        expect(Math.round(box(sectionEl("careTeam")).left)).toBe(
          Math.round(box(sectionEl("callFirst")).left),
        );
        await commands.media("print");
        sideBySide();
        await commands.media(null);
        await browserPage.viewport(1024, 900);
        await expect
          .poll(() => box(sectionEl("careTeam")).top - box(sectionEl("callFirst")).top)
          .toBeCloseTo(0, 0);
        sideBySide();
      });

      test("with nothing to call first, the care team takes the page's width", async () => {
        await open({
          width: 1024,
          members: [
            fx.member({ id: MEMBERSHIP.me, userId: TEST_USER.id, role: "owner", emergencyRank: null }),
          ],
          world: [],
        });
        await expect.poll(sections).toEqual(["careTeam"]);
        expect(contacts()?.querySelector("[data-contacts-columns]")).toBeNull();
        expect(box(sectionEl("careTeam")).width).toBeGreaterThan(box(contacts()).width * 0.75);
      });
    });
  });
});

describe("timeline page", () => {
  // The booklet's Timeline sheet: a landscape write-in table under its header,
  // marks line and key (the group's active symptom names, the pain scale, the
  // account's temperature unit), a row per time with eight columns, then the
  // Shift handoff box. Every role that opens the booklet gets it.

  const BASE = `/app/groups/${TEST_GROUP.id}/booklet`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const open = (role: GroupRole = "owner", url = `${BASE}?pages=${timelinePage.id}`) =>
    renderWithDevice({
      route: ROUTE,
      url,
      role,
      bareDevice: true,
      fixtures: [
        fx.group(),
        fx.recipient(),
        fx.member({ userId: TEST_USER.id, role }),
        symptomType("Nausea"),
        symptomType("dizziness"),
        symptomType("Sore knee", { archivedAt: at(new Date(Date.now() - 3_600_000)) }),
        symptomType("Head ache", { replacedById: symptomType("Headache").id }),
        symptomType("Headache"),
      ],
    });

  const sheet = () => document.querySelector(`main [data-booklet-page="${timelinePage.id}"]`);
  const symptoms = () =>
    [...(sheet()?.querySelectorAll("[data-timeline-symptom]") ?? [])].map((s) =>
      s.textContent?.replace(/^, /, ""),
    );
  const rows = () => [...(sheet()?.querySelectorAll<HTMLElement>("[data-timeline-row]") ?? [])];

  afterEach(async () => {
    await commands.media(null);
  });

  describe("the booklet's Timeline sheet", () => {
    test("its key lists the group's active symptom names A to Z, not an archived or merged one; its header, marks line, rows of the eight columns and the handoff box; printed, it is a landscape page", async () => {
      await open();
      await expect.poll(symptoms).toEqual(["dizziness", "Headache", "Nausea"]);
      expect(sheet()?.querySelector("[data-timeline-scale]")?.textContent).toMatch(/0.*10/);
      await expect.element(getByCss(`main [data-booklet-page="${timelinePage.id}"]`)).toBeInTheDocument();
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent?.trim()).toBe(
        timelinePage.title,
      );
      expect(sheet()?.querySelector("[data-booklet-marks]")?.textContent?.trim()).toBe(timelinePage.marks);
      expect(timelinePage.marks).not.toBeNull();

      expect(rows()).toHaveLength(TIMELINE_ROWS);
      const ids = TIMELINE_COLUMNS.map((c) => c.id);
      expect(ids).toHaveLength(8);
      for (const row of rows()) {
        const cells = [...row.querySelectorAll<HTMLElement>("[data-timeline-cell]")];
        expect(cells.map((c) => c.dataset.timelineCell)).toEqual(ids);
        for (const cell of cells) expect(cell.textContent).toBe("");
      }
      const heads = [...(sheet()?.querySelectorAll("[data-timeline-table] thead th") ?? [])].map((th) =>
        th.textContent?.trim(),
      );
      expect(heads).toHaveLength(8);
      expect(heads[0]).toBe("Time");
      expect(heads.at(-1)).toBe("Initials");

      const handoff = sheet()?.querySelector("[data-timeline-handoff]");
      expect(handoff).not.toBeNull();
      expect(
        [...(handoff?.querySelectorAll<HTMLElement>("[data-timeline-handoff-field]") ?? [])].map(
          (f) => f.dataset.timelineHandoffField,
        ),
      ).toEqual(HANDOFF_FIELDS.map((f) => f.id));
      expect(handoff?.querySelectorAll("[data-booklet-write-line]").length).toBeGreaterThan(0);

      expect(timelinePage.orientation).toBe("landscape");
      await commands.media("print");
      const wrapper = sheet() as HTMLElement | null;
      await expect
        .poll(() => (wrapper ? getComputedStyle(wrapper).getPropertyValue("page") : null))
        .toBe("weekly");
    });

    test("temperature reads in the account's unit", async () => {
      cacheSettings(TEST_USER.id, { units: { temperature: "c" } });
      await open();
      await expect
        .poll(() => sheet()?.querySelector("[data-timeline-unit]")?.getAttribute("data-timeline-unit"))
        .toBe("c");
      expect(sheet()?.querySelector("[data-timeline-unit]")?.textContent).toContain("°C");
      expect(sheet()?.querySelector("[data-timeline-table] thead")?.textContent).toContain(
        "Temperature (°C)",
      );
    });
  });
});

describe("schedule page", () => {
  // The booklet's schedule sheet: the Med times in time order with their
  // current medications and amounts, times of their own, then every few hours
  // and as needed in words; then the next 14 days' Events by day, all-day
  // first, with time, place and providers; cancelled and later ones left out.
  // The test clock is Wednesday, Jun 9, 2027, 12:00 in Los Angeles, the
  // recipient's zone, in which the sheet lists days and times whatever the
  // device's zone (New York in the second-zone run).

  const URL = `/app/groups/${TEST_GROUP.id}/booklet?pages=schedule`;
  const ROUTE = { path: "/app/groups/:groupId/booklet", module: booklet };

  const pad = (n: number) => String(n).padStart(2, "0");
  /** `hour`:`minute` on June `day`, 2027, in the recipient's zone (an all-day Event's midnight there). */
  const june = (day: number, hour = 0, minute = 0) =>
    at(zonedInstant(`2027-06-${pad(day)}`, `${pad(hour)}:${pad(minute)}`, TEST_TIME_ZONE));

  // Evening is made first: the sheet orders by time, not by insertion.
  const EVENING = medicationPass({ name: "Evening", time: "20:00", sortOrder: 1 });
  const MORNING = medicationPass({ name: "Morning", time: "08:00", sortOrder: 0 });

  const LISINOPRIL = fx.medication({
    name: "Lisinopril",
    strength: "10 mg",
    dose: "1 tablet",
    schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
  });
  const METFORMIN = fx.medication({
    name: "Metformin",
    strength: "500 mg",
    dose: "1 tablet",
    schedule: {
      type: "scheduled",
      slots: [{ passId: MORNING.id, amount: "2 tablets" }, { passId: EVENING.id }],
    },
  });
  const VITAMIN_D = fx.medication({
    name: "Vitamin D",
    strength: "1000 IU",
    dose: "1 capsule",
    type: "supplement",
    schedule: { type: "scheduled", slots: [{ time: "14:00" }] },
  });
  const ACETAMINOPHEN = fx.medication({
    name: "Acetaminophen",
    strength: "500 mg",
    dose: "2 tablets",
    type: "otc",
    schedule: { type: "interval", everyMinutes: 360, from: "given", startsAt: "2027-06-01T15:00:00.000Z" },
  });
  const ONDANSETRON = fx.medication({
    name: "Ondansetron",
    strength: "4 mg",
    dose: "1 tablet",
    schedule: { type: "asNeeded", maxPerDay: 3 },
  });
  const AMOXICILLIN = fx.medication({
    name: "Amoxicillin",
    strength: "250 mg",
    status: "completed",
    stoppedOn: "2027-06-01",
    schedule: { type: "scheduled", slots: [{ passId: MORNING.id }] },
  });

  const TRAN = fx.provider({ name: "Dr. Ana Tran", specialty: "Cardiology" });
  const CARDIOLOGY = fx.event({
    title: "Cardiology follow-up",
    occurredAt: june(10, 10, 30),
    endsAt: june(10, 11, 15),
    place: "48 Harbor Way",
  });
  const HOSPICE = fx.event({ title: "Hospice intake visit", occurredAt: june(10), allDay: 1 });
  const RIDE = fx.event({ title: "Ride to the senior center", occurredAt: june(12, 9) });
  const DENTIST = fx.event({ title: "Dental cleaning", occurredAt: june(11, 11), cancelledAt: june(8, 9) });
  const LATER = fx.event({ title: "Eye doctor", occurredAt: june(29, 13) });
  const PAST = fx.event({ title: "Blood draw", occurredAt: june(8, 8) });

  const MEDICATIONS = [
    EVENING,
    MORNING,
    LISINOPRIL,
    METFORMIN,
    VITAMIN_D,
    ACETAMINOPHEN,
    ONDANSETRON,
    AMOXICILLIN,
  ];
  const EVENTS = [TRAN, CARDIOLOGY, fx.link(CARDIOLOGY.id, TRAN.id), HOSPICE, RIDE, DENTIST, LATER, PAST];

  const open = ({
    role = "owner",
    world = [MEDICATIONS, EVENTS],
  }: { role?: GroupRole; world?: Fixtures } = {}) =>
    renderWithDevice({
      route: ROUTE,
      url: URL,
      role,
      bareDevice: true,
      fixtures: [fx.group(), fx.recipient(), fx.member({ userId: TEST_USER.id, role }), world],
    });

  const sheet = () => document.querySelector("main [data-booklet-page=schedule]");
  const text = (root: Element | null | undefined, field: string) =>
    root?.querySelector(`[data-schedule-field="${field}"]`)?.textContent?.trim() ?? null;
  const medicationsOf = (slot: Element) =>
    [...slot.querySelectorAll("[data-schedule-medication]")].map((row) => row.textContent?.trim());
  /** A stored time as the sheet writes it: the clock of the language in use. */
  const clockAs = (time: string) => clockText(time, activeWords());
  const slots = () =>
    [...(sheet()?.querySelectorAll<HTMLElement>("[data-schedule-slot]") ?? [])].map((slot) => ({
      kind: slot.dataset.scheduleSlot,
      heading: slot.querySelector("p")?.textContent?.trim(),
      medications: medicationsOf(slot),
    }));
  const days = () =>
    [...(sheet()?.querySelectorAll<HTMLElement>("[data-schedule-day]") ?? [])].map((day) => ({
      day: day.dataset.scheduleDay,
      events: [...day.querySelectorAll("[data-schedule-event]")].map((event) => ({
        time: text(event, "time"),
        title: text(event, "title"),
        place: text(event, "place"),
        providers: text(event, "providers"),
      })),
    }));
  const picked = () => document.querySelector<HTMLInputElement>("main [data-booklet-pick=schedule]")?.checked;

  describe("the booklet's schedule sheet", () => {
    test("a medication of unknown schedule is under Schedule unknown, not As needed, and counts as one", async () => {
      const melatonin = fx.medication({ name: "Melatonin", dose: "1 tablet", schedule: { type: "unknown" } });
      await open({ world: [[melatonin]] });
      await expect
        .poll(slots)
        .toEqual([
          { kind: "unknown", heading: "Schedule unknown", medications: ["Melatonin 10 mg · 1 tablet"] },
        ]);
      expect(sheet()?.querySelector("[data-schedule-empty=medications]")).toBeNull();
    });

    test("each Med time in time order with its medications and amounts, then own times, every few hours and as needed in words; then the next 14 days' Events, and one added on another device shows live", async () => {
      const device = await open();
      await expect.poll(slots).toEqual([
        {
          kind: "pass",
          heading: `Morning ${clockAs("08:00")}`,
          medications: ["Lisinopril 10 mg · 1 tablet", "Metformin 500 mg · 2 tablets"],
        },
        {
          kind: "pass",
          heading: `Evening ${clockAs("20:00")}`,
          medications: ["Metformin 500 mg · 1 tablet"],
        },
        { kind: "time", heading: clockAs("14:00"), medications: ["Vitamin D 1000 IU · 1 capsule"] },
        {
          kind: "interval",
          heading: "Every few hours",
          medications: ["Acetaminophen 500 mg · 2 tablets · Every 6 hours, from when given"],
        },
        {
          kind: "asNeeded",
          heading: "As needed",
          medications: ["Ondansetron 4 mg · 1 tablet · As needed, up to 3 in 24 hours"],
        },
      ]);
      expect(sheet()?.textContent).not.toContain("Amoxicillin");
      expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent).toBe(schedulePage.title);
      // A read-only page: no marks line.
      expect(sheet()?.querySelector("[data-booklet-marks]")).toBeNull();

      // The next 14 days' Events by day, soonest first, all-day first, with time, place and provider; cancelled and later ones left out.
      await expect.poll(days).toEqual([
        {
          day: "2027-06-10",
          events: [
            { time: "All day", title: "Hospice intake visit", place: null, providers: null },
            {
              time: "10:30 AM–11:15 AM",
              title: "Cardiology follow-up",
              place: "48 Harbor Way",
              providers: "with Dr. Ana Tran",
            },
          ],
        },
        {
          day: "2027-06-12",
          events: [{ time: "9:00 AM", title: "Ride to the senior center", place: null, providers: null }],
        },
      ]);
      expect(sheet()?.querySelector("[data-schedule-field=day]")?.textContent).toBe("Thursday, Jun 10");
      for (const gone of ["Dental cleaning", "Eye doctor", "Blood draw"]) {
        expect(sheet()?.textContent).not.toContain(gone);
      }
      expect(sheet()?.querySelector("[data-schedule-empty]")).toBeNull();

      // It stays live: an Event added on another device shows before printing.
      await device.sync([fx.event({ title: "Home nurse visit", occurredAt: june(11, 15) })]);
      await device.settle();
      await expect.poll(() => days().map((d) => d.day)).toEqual(["2027-06-10", "2027-06-11", "2027-06-12"]);
    });

    test("an interval Med time's medications are in the every-few-hours list with its words, deleted or not, and in no clock group", async () => {
      const timing = pgJson({
        type: "interval",
        everyMinutes: 240,
        from: "given",
        startsAt: "2027-06-01T15:00:00.000Z",
      });
      const comfort = medicationPass({ name: "Comfort", time: "09:00", timing });
      const gone = medicationPass({ name: "", time: "10:00", timing, deletedAt: june(8, 9) });
      const inPass = (name: string, slots: ScheduleSlot[]) =>
        fx.medication({ name, strength: "5 mg", dose: "1 tablet", schedule: { type: "scheduled", slots } });
      await open({
        world: [
          MORNING,
          LISINOPRIL,
          comfort,
          gone,
          inPass("Morphine", [{ passId: comfort.id }]),
          // A clock slot beside it: read as the interval alone.
          inPass("Haloperidol", [{ passId: MORNING.id }, { passId: comfort.id }, { time: "14:00" }]),
          inPass("Lorazepam", [{ passId: gone.id, amount: "2 tablets" }]),
        ],
      });
      const rhythm = "every 4 hours, from when given";
      await expect.poll(slots).toEqual([
        {
          kind: "pass",
          heading: `Morning ${clockAs("08:00")}`,
          medications: ["Lisinopril 10 mg · 1 tablet"],
        },
        {
          kind: "interval",
          heading: "Every few hours",
          medications: [
            `Haloperidol 5 mg · 1 tablet · Comfort, ${rhythm}`,
            `Lorazepam 5 mg · 1 tablet · ${REMOVED_PASS}, ${rhythm} (2 tablets)`,
            `Morphine 5 mg · 1 tablet · Comfort, ${rhythm}`,
          ],
        },
      ]);
    });

    test("with no Events, the No Events line; a viewer gets the page", async () => {
      await open({ role: "viewer", world: [MEDICATIONS, DENTIST, LATER] });
      await expect
        .poll(() => sheet()?.querySelector("[data-schedule-empty=events]")?.textContent?.trim())
        .toBe("No Events in the next 14 days.");
      expect(days()).toEqual([]);
      expect(picked()).toBe(true);
    });
    test("in Spanish, the sheet's headings, its days and an event line follow the language", async () => {
      await applyLanguage("es");
      try {
        await open();
        await expect
          .poll(() => sheet()?.querySelector("[data-schedule-field=day]")?.textContent)
          .toMatch(/^jueves/);
        expect(sheet()?.querySelector("[data-booklet-field=title]")?.textContent).toBe("Horario");
        expect(days()[0]?.events.map((e) => e.time)[0]).toBe("Todo el día");
        expect(days()[0]?.events[1]?.providers).toBe("con Dr. Ana Tran");
        expect(slots().map((slot) => slot.heading)).toContain("Cada pocas horas");
      } finally {
        await applyLanguage("en");
      }
    });
    // The easy roles can't open the booklet at all (its route is "Not found" for them), so only the viewer is checked.
  });
});
