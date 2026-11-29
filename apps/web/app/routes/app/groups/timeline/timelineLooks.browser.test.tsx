import { describe, expect, test } from "vitest";
import { found, waitUntil } from "../../../../../test/found";
import { at, fx, medicationPass, newId } from "../../../../../test/fixtures";
import { LONG_TEXT, openTimeline, rowOf, rows, rowWith, setView, view, world } from "./timelineWorld";

// One entry display, two looks (B-1015): the timeline's Full and Condensed
// views both draw `TimelineEntryRow`, with the time beside the entry's first
// line (the text gets the width) and the author as their avatar under the ⋯
// menu. Full spaces the entries apart, Condensed sits them close: told by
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

/** The author is their avatar in the right column, a filter link with no name written out. */
const expectAuthorAvatar = (li: HTMLElement) => {
  const author = li.querySelector<HTMLAnchorElement>("a[data-author]")!;
  expect(author.closest("[data-entry-aside]")).not.toBeNull();
  expect(author.getAttribute("aria-label")).toMatch(/^Show only .+'s entries$/);
  expect(author.querySelector('[aria-hidden="true"]')).not.toBeNull();
  expect(li.querySelectorAll("a[data-author]").length).toBe(1);
};

describe("the two looks", () => {
  test("both put the time beside the first line and the author as the avatar", async () => {
    await openTimeline();
    await ready();
    for (const look of ["condensed", "full"] as const) {
      if (look === "full") await setView("Full");
      await waitUntil(() => looks().has(look) && looks().size === 1, `the ${look} look`);
      for (const kind of ["Note", "Event", "Symptom"]) {
        const li = rowOf(kind)!;
        expectTimeBesideText(li);
        expectAuthorAvatar(li);
      }
    }
  });

  test("Full spaces its entries further apart than Condensed", async () => {
    await openTimeline();
    await ready();
    const list = () => document.querySelector<HTMLElement>("ol[data-view]")!;
    const note = () => rowOf("Note")!;
    expect(note().dataset.look).toBe("condensed");
    expect(note().className).toMatch(/\bpy-2\b/);
    expect(list().className).toMatch(/\bdivide-y\b/);

    await setView("Full");
    await waitUntil(() => note().dataset.look === "full", "the full look");
    expect(note().className).toMatch(/\bp-3\b/);
    expect(list().className).toMatch(/\bspace-y-2\b/);
    expect(list().className).not.toMatch(/\bdivide-y\b/);
  });

  test("switching the view switches the look on the same display; the old card is gone", async () => {
    await openTimeline();
    await ready();
    const count = rows().length;
    const shape = (li: HTMLElement) => ({
      aside: !!li.querySelector("[data-entry-aside] a[data-author]"),
      menu: !!li.querySelector('[data-entry-aside] button[aria-label^="Actions"]'),
    });
    const before = shape(rowOf("Note")!);
    await setView("Full");
    await waitUntil(() => view() === "cards" && looks().has("full"), "cards");
    expect(rows().length).toBe(count);
    expect(looks()).toEqual(new Set(["full"]));
    const after = shape(await found(() => rowOf("Note")));
    expect(after).toEqual(before);

    await setView("Condensed");
    await waitUntil(() => view() === "rows" && looks().has("condensed"), "rows");
    expect(looks()).toEqual(new Set(["condensed"]));

    expect(Object.keys(import.meta.glob("./TimelineEntryCard.tsx"))).toEqual([]);
  });
});

// Condensed rows centre the kind icon, the ⋯ menu and the author's avatar on
// the text's first line (a wrapped one's too), on entries and pass logs alike;
// Full keeps the avatar under the ⋯.

const LOG_ID = newId();
const morning = medicationPass({ name: "Morning", time: "08:00" });
const lisinopril = fx.medication({ name: "Lisinopril" });
const passLog = () => [
  world(),
  morning,
  lisinopril,
  fx.dose({
    medicationId: lisinopril.id,
    status: "given",
    occurredAt: at(new Date(Date.now() - 2 * 60_000)),
    details: JSON.stringify({
      medicationId: lisinopril.id,
      status: "given",
      amount: "1 tablet",
      passId: morning.id,
      passLogId: LOG_ID,
    }),
  }),
];
const passRow = () => document.querySelector<HTMLElement>(`main [data-pass-log="${LOG_ID}"]`);

const middle = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.top + r.height / 2;
};
/** The text's first line: the one beside the time (an entry's lead, or a pass log's text). */
const firstLine = (li: HTMLElement) => {
  const beside = li.querySelector("time")!.closest("div.flex")!.firstElementChild!;
  const line = beside.matches("p") ? beside : beside.firstElementChild!;
  const top = line.getBoundingClientRect().top;
  const height = parseFloat(getComputedStyle(line).lineHeight);
  return { line, middle: top + height / 2, height };
};
const parts = (li: HTMLElement) => ({
  icon: li.querySelector<HTMLElement>('a[aria-label^="Show only"]:not([data-author])')!,
  menu: li.querySelector<HTMLElement>('[data-entry-aside] button[aria-label^="Actions"]')!,
  avatar: li.querySelector<HTMLElement>("[data-entry-aside] a[data-author]")!,
});
const expectCentredOnFirstLine = (li: HTMLElement) => {
  const { middle: line } = firstLine(li);
  for (const [name, el] of Object.entries(parts(li))) {
    expect({ name, centred: Math.abs(middle(el) - line) <= 1 }).toEqual({ name, centred: true });
  }
};

describe("the condensed look's alignment", () => {
  test("an entry's, a wrapped one's and a pass log's icon, ⋯ and avatar centre on the first line", async () => {
    await openTimeline({ fixtures: passLog() });
    await waitUntil(() => !!rowOf("Event") && !!passRow() && !!rowWith(LONG_TEXT.slice(0, 30)), "rows");
    expectCentredOnFirstLine(rowOf("Event")!);

    const long = rowWith(LONG_TEXT.slice(0, 30))!;
    const { line, height } = firstLine(long);
    expect(line.getBoundingClientRect().height).toBeGreaterThan(height * 1.5);
    expectCentredOnFirstLine(long);

    const pass = await found(passRow);
    expect(pass.dataset.look).toBe("condensed");
    expectCentredOnFirstLine(pass);
  });

  test("Full keeps the avatar under the ⋯, on entries and pass logs", async () => {
    await openTimeline({ fixtures: passLog() });
    await setView("Full");
    await waitUntil(() => looks().has("full") && looks().size === 1 && !!passRow(), "the full look");
    await waitUntil(() => passRow()?.dataset.look === "full", "the pass log's card");
    for (const li of [rowOf("Event")!, passRow()!]) {
      const { menu, avatar } = parts(li);
      expect(avatar.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        menu.getBoundingClientRect().bottom - 4,
      );
    }
  });
});
