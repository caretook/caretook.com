import { beforeEach, describe, expect, test, afterAll, beforeAll, vi, afterEach } from "vitest";
import { found, waitUntil } from "../../../../../test/found";
import {
  chooseAuthorAvatars,
  openTimeline,
  rowOf,
  rows,
  setView,
  view,
  chooseEasyMode,
  rowWith,
  SAM,
  showDaySummaries,
  world,
  iconOf,
  TIMELINE_URL,
} from "./timelineWorld";
import type { EntryMemberRole, TimelineEntryKind } from "@caretook/data/schema";
import {
  at,
  entryMember,
  fx,
  groupRole,
  newId,
  TEST_USER,
  medicationPass,
  condition,
  conditionChangeEntry,
} from "../../../../../test/fixtures";
import type { Fixture } from "../../../../../test/fixtures";
import { customRole, encodeNoteDoc, MENTION_NODE, NOTE_FRAGMENT } from "@caretook/data/domain";
import { entryMembers as words } from "@caretook/data/i18n";
import * as Y from "yjs";
import { applyLanguage } from "~/lib/i18n/language";
import { KIND_META, TODO_CHIP } from "~/lib/timeline/entryDisplay";
import type { KindChip } from "~/lib/timeline/entryDisplay";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { rgba } from "@caretook/ui/test";
import { medicationTypeFill } from "~/components/medications";
import { accentClass } from "~/components/ui";
import { entryKind, entryKinds } from "@caretook/data/labels/timeline";
import { isTimelineKind } from "~/lib/timeline/timelineFilters";
import * as timeline from "./timelineWithBox";

describe("timeline looks", () => {
  // One entry display, two looks (B-1015): the timeline's Full and Condensed
  // views both draw `TimelineEntryRow`, with the time beside the entry's first
  // line (the text gets the width) and the author as their avatar at the bottom
  // right, the ⋯ menu at the top right (`EntryAside`, its own tests beside it). Full spaces the entries apart, Condensed sits them close: told by
  // `data-look` and the list's classes, never pixels.

  const ready = () => waitUntil(() => rows().length > 0, "rows");
  const looks = () => new Set(rows().map((li) => li.dataset.look));

  /** The time sits in the body, on its first line, not in a column of its own or the right column. */
  const expectTimeBesideText = (li: HTMLElement) => {
    const time = li.querySelector("time")!;
    expect(time.parentElement).not.toBe(li);
    expect(time.closest("[data-entry-aside]")).toBeNull();
    const firstLine = time.closest("div.flex")!;
    expect(firstLine.firstElementChild?.textContent?.trim()).not.toBe("");
    expect(firstLine.contains(time)).toBe(true);
  };

  /** The author is their avatar in the row's footer, a filter link with no name written out. */
  const expectAuthorAvatar = (li: HTMLElement) => {
    const author = li.querySelector<HTMLAnchorElement>("a[data-author]")!;
    expect(author.closest("[data-row-footer]")).not.toBeNull();
    expect(author.getAttribute("aria-label")).toMatch(/^Show only .+'s entries$/);
    expect(author.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(li.querySelectorAll("a[data-author]").length).toBe(1);
  };

  // The rows' author avatars on (unset, they're off): these tests read them.
  beforeEach(() => chooseAuthorAvatars());

  describe("the two looks", () => {
    test("both looks put the time beside the first line and the author as the avatar; Full spaces entries apart; switching keeps the same display", async () => {
      await openTimeline();
      await ready();
      const count = rows().length;
      const list = () => document.querySelector<HTMLElement>("ol[data-view]")!;
      const note = () => rowOf("Note")!;
      const shape = (li: HTMLElement) => ({
        aside: !!li.querySelector("[data-row-footer] a[data-author]"),
        menu: !!li.querySelector('[data-entry-aside] button[aria-label^="Actions"]'),
      });
      const expectLook = async (look: "condensed" | "full") => {
        await waitUntil(() => looks().has(look) && looks().size === 1, `the ${look} look`);
        for (const kind of ["Note", "Event", "Symptom"]) {
          const li = rowOf(kind)!;
          expectTimeBesideText(li);
          expectAuthorAvatar(li);
        }
      };

      await expectLook("condensed");
      expect(note().className).toMatch(/\bpy-2\b/);
      expect(list().className).toMatch(/\bdivide-y\b/);
      const before = shape(note());

      await setView("Full");
      await waitUntil(() => view() === "cards" && looks().has("full"), "cards");
      await expectLook("full");
      expect(note().className).toMatch(/\bp-3\b/);
      expect(list().className).toMatch(/\bspace-y-2\b/);
      expect(list().className).not.toMatch(/\bdivide-y\b/);
      expect(rows().length).toBe(count);
      expect(shape(await found(() => rowOf("Note")))).toEqual(before);

      await setView("Condensed");
      await waitUntil(() => view() === "rows" && looks().has("condensed"), "rows");
      expect(looks()).toEqual(new Set(["condensed"]));

      expect(Object.keys(import.meta.glob("./TimelineEntryCard.tsx"))).toEqual([]);
    });
  });
});

describe("timeline people", () => {
  // The people on a timeline row: one line from one query over the loaded
  // window. Nothing for a default Gave or Measured. Every name is made up.

  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
  const VISIT = fx.event({ occurredAt: minutesAgo(5), title: "Eye exam" });
  const PILLS = fx.medication({ name: "Lisinopril" });
  const CREAM = fx.medication({ name: "Hydrocortisone" });
  const VITAL = fx.vital({ occurredAt: minutesAgo(30), readings: [{ type: "heartRate", value: 66 }] });
  const DOSE = fx.dose({ occurredAt: minutesAgo(40), medicationId: PILLS.id });
  const REFUSED = fx.dose({ occurredAt: minutesAgo(50), medicationId: CREAM.id, status: "refused" });
  const BASE = [SAM, VISIT, PILLS, CREAM, VITAL, DOSE, REFUSED];

  const { roles, person, line } = words.text;
  const fill = (text: string, values: Record<string, string>) =>
    text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
  const part = (role: keyof typeof roles, names: string) => fill(line.role, { role: roles[role], names });

  const lineOf = (text: string) => rowWith(text)?.querySelector("[data-people]")?.textContent ?? null;
  const shows = (text: string, want: string) => expect.poll(() => lineOf(text)).toBe(want);
  const open = async (
    people: Fixture[],
    options: Parameters<typeof openTimeline>[0] = {},
    extra: Fixture[] = [],
    count = 4,
  ) => {
    const device = await openTimeline({ ...options, fixtures: [...BASE, ...extra, ...people] });
    await waitUntil(() => rows().length === count, `${count} rows`);
    return device;
  };

  describe("the people line", () => {
    test("on an event, in both looks, by role (with none, the name alone) and live; none for a default or a Gave naming who logged it; Given by and Measured by; a refused dose only says who helped; Former member; a group's own role; in Full a medication change says what changed", async () => {
      const INTERPRETER = groupRole("Interpreter");
      // Built-ins alone are typed on a fixture's row.
      const custom = customRole(INTERPRETER.row.id) as string as EntryMemberRole;
      const FORMER = fx.event({ occurredAt: minutesAgo(6), title: "Dentist" });
      const ROLE = fx.event({ occurredAt: minutesAgo(7), title: "Hearing test" });
      const TABS = fx.medication({ name: "Metformin" });
      const OWN = fx.dose({ occurredAt: minutesAgo(8), medicationId: TABS.id });
      const device = await open(
        [
          entryMember(VISIT.id, "driver", { userId: SAM.id }),
          entryMember(VISIT.id, "going", { name: "Mark Vale" }),
          entryMember(OWN.id, "gave", { userId: TEST_USER.id }),
          entryMember(DOSE.id, "gave", { name: "Mark Vale" }),
          entryMember(VITAL.id, "measured", { name: "" }),
          entryMember(REFUSED.id, "gave", { name: "Mark Vale" }),
          entryMember(FORMER.id, "going", { userId: newId() }),
          entryMember(ROLE.id, "going", { name: "Mark Vale" }),
          entryMember(ROLE.id, custom, { name: "Judy Lark" }),
        ],
        {},
        [TABS, FORMER, ROLE, OWN],
        7,
      );
      const both = `Mark Vale · ${part("driver", "Sam Okafor")}`;
      await shows("Eye exam", both);
      // A default dose gives no line; a Gave naming who logged it neither.
      expect(lineOf("Metformin")).toBeNull();
      expect(lineOf("Hydrocortisone")).toBeNull();
      await shows("Lisinopril", fill(line.gave, { names: "Mark Vale" }));
      await shows("66", fill(line.measured, { names: person.someone }));
      await shows("Dentist", person.former);
      const named = (name: string) => `Mark Vale · ${fill(line.role, { role: name, names: "Judy Lark" })}`;
      await shows("Hearing test", named(roles.unknown));
      await setView("Full");
      await shows("Eye exam", both);

      // Named on another device.
      await device.sync(entryMember(VISIT.id, "phoneSupport", { userId: TEST_USER.id }));
      await device.sync(entryMember(REFUSED.id, "assisted", { name: "Aunt May" }));
      await device.sync(INTERPRETER);
      await device.settle();
      const you = fill(person.you, { name: TEST_USER.name });
      await shows("Eye exam", `${both} · ${part("phoneSupport", you)}`);
      await shows("Hydrocortisone", part("assisted", "Aunt May"));
      await shows("Hearing test", named("Interpreter"));

      // Still in Full: a medication change reads whole.
      const CHANGED = fx.medicationChange({
        medicationId: PILLS.id,
        occurredAt: minutesAgo(4),
        details: JSON.stringify({
          medicationId: PILLS.id,
          change: "changed",
          fields: ["dose"],
          before: { dose: "1 tablet" },
          after: { dose: "2 tablets" },
        }),
      });
      await device.sync(CHANGED);
      await expect
        .poll(() =>
          rowWith("Changed dose")
            ?.querySelector("[data-medication-entry]")
            ?.textContent?.replaceAll("\u00a0", " "),
        )
        .toBe("Lisinopril 10 mg: Changed dose 1 tablet → 2 tablets");
    });

    test("a viewer and easy mode see it too", async () => {
      const going = entryMember(VISIT.id, "going", { name: "Mark Vale" });
      const viewer = await open([going], { role: "viewer" });
      await shows("Eye exam", "Mark Vale");
      await viewer.screen.unmount();
      chooseEasyMode();
      await openTimeline({ fixtures: [...BASE, going] });
      await waitUntil(() => !!document.querySelector("[data-easy-list]"), "the easy view");
      await shows("Eye exam", "Mark Vale");
    });
  });
});

describe("timeline rich text", () => {
  // A live note's formatting in the Full (cards) view (B-850): headings, lists,
  // bold and mentions as the editor shows them, read-only; Condensed (rows)
  // keeps its plain two-line clamp.

  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
  const PROVIDER_ID = "5b3f6c1e-8d2a-4e7b-9c40-1a2b3c4d5e61";

  /** A document as the editor stores it: a heading, a paragraph with bold and a mention, and a bulleted list. */
  const formattedDoc = () => {
    const doc = new Y.Doc();
    const root = doc.getXmlFragment(NOTE_FRAGMENT);
    const heading = new Y.XmlElement("heading");
    const intro = new Y.XmlElement("paragraph");
    const list = new Y.XmlElement("bulletList");
    root.push([heading, intro, list]);
    heading.setAttribute("level", 2 as never); // a number, as the editor stores it
    const headingText = new Y.XmlText();
    heading.push([headingText]);
    headingText.insert(0, "Morning check");
    const introText = new Y.XmlText();
    const mention = new Y.XmlElement(MENTION_NODE);
    intro.push([introText, mention]);
    introText.insert(0, "Slept ");
    introText.insert(6, "well", { bold: {} });
    introText.insert(10, ", called ", { bold: null });
    mention.setAttribute("id", PROVIDER_ID);
    mention.setAttribute("label", "Dr. Lark");
    mention.setAttribute("mentionSuggestionChar", "@");
    for (const line of ["Ate breakfast", "Took a short walk"]) {
      const item = new Y.XmlElement("listItem");
      const p = new Y.XmlElement("paragraph");
      const t = new Y.XmlText();
      list.push([item]);
      item.push([p]);
      p.push([t]);
      t.insert(0, line);
    }
    return doc;
  };

  const TEXT = "Morning check\nSlept well, called @Dr. Lark\n• Ate breakfast\n• Took a short walk";
  const NOTE = fx.note({ occurredAt: minutesAgo(5) });
  const fixtures = [
    NOTE,
    fx.document({ ownerId: NOTE.id, text: TEXT, snapshot: encodeNoteDoc(formattedDoc()) }),
  ];

  const noteItem = () => rowWith("Morning check");

  describe("a live note's text on the timeline", () => {
    test("Full view: headings, lists and bold as elements, a mention as a chip, nothing editable", async () => {
      await openTimeline({ fixtures });
      await waitUntil(() => rows().length === 1, "the note");
      await setView("Full");
      await waitUntil(
        () => view() === "cards" && !!noteItem()?.querySelector("[data-rich-text]"),
        "rich text",
      );
      const rich = noteItem()!.querySelector<HTMLElement>("[data-rich-text]")!;

      expect(rich.querySelector("h2")?.textContent).toBe("Morning check");
      expect(rich.querySelector("strong")?.textContent).toBe("well");
      expect([...rich.querySelectorAll("ul > li")].map((li) => li.textContent)).toEqual([
        "Ate breakfast",
        "Took a short walk",
      ]);
      expect(rich.querySelector(`[data-mention="${PROVIDER_ID}"]`)?.textContent).toBe("Dr. Lark");
      // Read-only: no editor, nothing editable, no "@" or "•" from the plain text.
      expect(rich.closest("[contenteditable]")).toBeNull();
      expect(rich.querySelector("[contenteditable], input, textarea")).toBeNull();
      expect(rich.textContent).not.toContain("•");
      expect(rich.textContent).not.toContain("@");
    });

    test("Condensed view: the same note keeps its plain two-line clamp", async () => {
      await openTimeline({ fixtures });
      await waitUntil(() => view() === "rows" && rows().length === 1, "the note's row");
      const item = noteItem()!;
      expect(item.querySelector("[data-rich-text], h2, strong, ul")).toBeNull();
      const text = [...item.querySelectorAll("p")].find((p) => p.textContent?.startsWith("Morning check"));
      expect(text?.className).toContain("line-clamp-2");
      expect(text?.textContent).toBe(TEXT);
    });
  });
});

describe("timeline spanish", () => {
  // The timeline in Spanish (on a fixed midday, so the day headings and the rounds hold still): the day headings, a round's count and toggle, the day summary and an entry's kind.

  const NOW = new Date("2026-06-10T19:00:00Z");
  const minutesAgo = (m: number) => at(new Date(NOW.getTime() - m * 60_000));

  beforeAll(() => vi.setSystemTime(NOW));
  afterAll(() => vi.useRealTimers());

  const ROUND = newId();
  const MORNING = medicationPass({ name: "Morning", time: "08:00" });
  const PILLS = fx.medication({ name: "Lisinopril" });
  const CREAM = fx.medication({ name: "Hydrocortisone" });
  const dose = (medicationId: string) =>
    fx.dose({
      medicationId,
      occurredAt: minutesAgo(5),
      createdBy: TEST_USER.id,
      details: JSON.stringify({ medicationId, status: "given", passId: MORNING.id, passLogId: ROUND }),
    });
  const yesterday = () => at(new Date("2026-06-09T17:00:00Z"));

  const fixtures = [
    SAM,
    MORNING,
    PILLS,
    CREAM,
    dose(PILLS.id),
    dose(CREAM.id),
    fx.note({ occurredAt: minutesAgo(10), text: "Quiet morning." }),
    fx.symptom({ occurredAt: yesterday(), name: "Cough", severity: 3 }),
  ];

  test("the headings, the round, the summary and a kind read in Spanish", async () => {
    await applyLanguage("es");
    showDaySummaries();
    await openTimeline({ fixtures });
    await waitUntil(() => !!document.querySelector(`[data-pass-log="${ROUND}"]`), "the round's row");
    const headings = [...document.querySelectorAll("[data-day-header] h3")].map((h) => h.textContent);
    expect(headings.join(" ")).toContain("Hoy");
    expect(headings.join(" ")).toContain("Ayer");
    const round = document.querySelector(`[data-pass-log="${ROUND}"]`)!;
    expect(round.querySelector("[data-pass-log-text]")?.textContent).toMatch(/^Morning: 2 /);
    expect(round.querySelector("[data-pass-log-toggle]")?.textContent).toBe("Mostrar medicamentos");
    expect(document.querySelector("#timeline-heading")?.textContent).toBe("Cronología");
    const summary = () => document.querySelector("[data-day-summary] button");
    await waitUntil(() => !!summary(), "the day summary");
    expect(summary()?.getAttribute("aria-label")).toBe("Resumen del día: Cough 3 (nuevo)");
    expect(document.querySelector("main")?.textContent).toContain("Nota: ");
  });
});

describe("timeline settings", () => {
  // Settings come from the device's cache at once (lib/app-shell/me.ts,
  // B-156); the server's copy arrives in the background, and the open
  // timeline follows it through the settings store (`useMySettings`).

  const SETTINGS_KEY = `caretook:settings:${TEST_USER.id}`;
  const UNITS_F = { temperature: "f", weight: "lb", glucose: "mg/dL", volume: "mL" };
  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));

  afterEach(() => {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(`caretook:settings-pending:${TEST_USER.id}`);
  });

  describe("settings from the cache, refreshed in the background", () => {
    test("the timeline opens with the cached units, then shows the server's when they arrive", async () => {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ units: UNITS_F, timelineView: "rows" }));
      let answer!: (settings: unknown) => void;
      const server = new Promise((resolve) => (answer = resolve));
      await openTimeline({
        fixtures: [
          world(),
          fx.vital({ readings: [{ type: "temperature", value: 37 }], occurredAt: minutesAgo(5) }),
        ],
        // The server is slow: the timeline doesn't wait for it.
        api: { "me.get": () => server },
      });
      await waitUntil(() => rows().length > 0, "rows");
      await waitUntil(() => !!rowWith("°F"), "the temperature in °F");
      expect(rowWith("°C")).toBeUndefined();
      expect(view()).toBe("rows");

      answer({
        units: { ...UNITS_F, temperature: "c" },
        timelineView: "cards",
        easyMode: "group",
        daySummary: "highlights",
      });
      await waitUntil(() => !!rowWith("°C"), "the temperature in °C");
      expect(rowWith("°F")).toBeUndefined();
      await waitUntil(() => view() === "cards", "the server's layout");
      expect(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null")).toMatchObject({
        units: { temperature: "c" },
      });
    });
  });
});

describe("timeline entry colours", () => {
  // The entry-type colours as painted: a timeline day with one entry of every
  // kind, and quick entry's cards. Each chip paints its kind's accent (a dose,
  // its medication's type color), never a status colour, and keeps its icon and name.

  const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
  const MEDICATION = fx.medication({
    name: "Metformin",
    strength: "500 mg",
    dose: "1 tablet",
    type: "prescription",
  });
  const HIP = condition({ name: "Hip fracture" });

  const EVERY_KIND = [
    MEDICATION,
    HIP,
    fx.note({ occurredAt: minutesAgo(5), text: "A quiet morning" }),
    fx.symptom({ occurredAt: minutesAgo(10), name: "Dizzy" }),
    fx.event({ occurredAt: minutesAgo(15), title: "Clinic visit", text: "Went well." }),
    fx.vital({ occurredAt: minutesAgo(20), readings: [{ type: "heartRate", value: 66 }] } as never),
    fx.dose({ occurredAt: minutesAgo(25), medicationId: MEDICATION.id }),
    fx.medicationChange({ occurredAt: minutesAgo(30), medicationId: MEDICATION.id }),
    conditionChangeEntry({ occurredAt: minutesAgo(35), conditionId: HIP.id, conditionName: "Hip fracture" }),
    fx.nutrition({ occurredAt: minutesAgo(40), title: "Lunch" }),
    fx.labResults({ occurredAt: minutesAgo(45), text: "Iron is a little low" }),
    fx.paperwork({ occurredAt: minutesAgo(50), title: "Discharge papers" }),
  ];

  // Only the kinds the Timeline lists show a row; a kind joining TIMELINE_KINDS needs a fixture in EVERY_KIND.
  const KINDS = (Object.keys(KIND_META) as TimelineEntryKind[]).filter((kind) => isTimelineKind(kind));
  const STATUSES = ["bg-warning", "bg-error", "bg-success", "bg-info"];

  const fill = (el: Element) => rgba(getComputedStyle(el).backgroundColor);

  /** What a class paints, from a probe beside the screen. */
  const painted = (classes: string) => {
    const probe = document.createElement("span");
    probe.className = classes;
    document.body.append(probe);
    const colour = fill(probe);
    probe.remove();
    return colour;
  };

  describe("entry colours", () => {
    test.each(["light", "dark"] as const)("a day with every kind, in %s", async (theme) => {
      await openTimeline({ fixtures: EVERY_KIND, theme });
      for (const kind of KINDS) {
        const { accent, look } = KIND_META[kind];
        const [label, plural] = [entryKind[kind], entryKinds[kind]];
        const row = await found(() => rowOf(label));
        const link = iconOf(row);
        expect(link.getAttribute("aria-label"), kind).toBe(`Show only ${plural.toLowerCase()}`);
        // A dose wears its medication's own icon, in its type's color (B-2510).
        const dose = kind === "dose";
        const chip = await found(() =>
          link.querySelector(dose ? "[data-medication-icon]" : "[data-icon-chip]"),
        );
        expect(chip.querySelector("svg"), kind).not.toBeNull();
        const expected = dose ? medicationTypeFill("prescription")! : accentClass(accent, look);
        expect(fill(chip), kind).toEqual(painted(expected));
        for (const status of STATUSES) expect(fill(chip), `${kind} / ${status}`).not.toEqual(painted(status));
      }
    });
  });

  describe("quick entry's cards", () => {
    test("a card per kind takes its accent, and the to-do is soft orange", async () => {
      await renderWithDevice({
        route: { path: "/app/groups/:groupId/timeline", module: timeline },
        url: TIMELINE_URL,
        fixtures: [MEDICATION],
      });
      const box = page.getByRole("textbox", { name: "What happened?" });
      const expectCards = async (expected: Record<string, KindChip>) => {
        for (const [kind, { accent, look }] of Object.entries(expected)) {
          const chip = await found(() =>
            document.querySelector(`[data-quick-card="${kind}"] [data-icon-chip]`),
          );
          expect(fill(chip), kind).toEqual(painted(accentClass(accent, look)));
        }
      };
      // `n:` and `e:` keep the rest of their line, so each closes a line of its own.
      await userEvent.fill(box, "bp 120/80, gave metformin, pain 4, todo: call the pharmacy, n: slept well");
      await expectCards({
        vital: KIND_META.vital,
        dose: KIND_META.dose,
        symptom: KIND_META.symptom,
        todo: TODO_CHIP,
        note: KIND_META.note,
      });
      const todo = await found(() => document.querySelector('[data-quick-card="todo"] [data-icon-chip]'));
      expect(fill(todo)).toEqual(painted(accentClass("orange", "soft")));
      await userEvent.fill(box, "e: Clinic visit");
      await expectCards({ event: KIND_META.event });
    });
  });
});
