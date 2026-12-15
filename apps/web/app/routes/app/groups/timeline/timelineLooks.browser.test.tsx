import { beforeEach, describe, expect, test } from "vitest";
import { found, waitUntil } from "../../../../../test/found";
import { chooseAuthorAvatars, openTimeline, rowOf, rows, setView, view } from "./timelineWorld";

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
