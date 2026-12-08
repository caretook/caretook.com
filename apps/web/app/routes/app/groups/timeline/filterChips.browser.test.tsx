import { afterEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { recordTag, tag, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import { clearToasts } from "~/components/ui/toastQueue";
import {
  activeChip,
  activeChips,
  filterButton,
  iconOf,
  LONG_NOTE,
  openTimeline,
  rowOf,
  rows,
  SAM,
  SAM_SYMPTOM,
  TIMELINE_URL,
  world,
} from "./timelineWorld";

// The filters on, under the timeline's tools: a chip per choice (a vital
// type in its kind's place) and one per person section, wrapping; each x
// takes its choice off, Clear all takes them all, and every one of them, and
// a row's kind icon, shows an Undo toast that puts back what was on. The
// Filter badge counts sections. The device is offline throughout.

const URGENT = tag("Urgent");
const KNEE = tag("Knee");
const FIXTURES = [
  world(),
  URGENT,
  KNEE,
  recordTag(URGENT.id, LONG_NOTE.id),
  recordTag(URGENT.id, SAM_SYMPTOM.id),
];

const open = (query: string, width = 420) => openTimeline({ query, fixtures: FIXTURES, width });
const undo = async () =>
  userEvent.click(
    await found(() => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Undo")),
  );
const chipIds = () => activeChips().map((b) => b.dataset.activeFilter);

afterEach(() => clearToasts());

describe("the filters on", () => {
  test("every choice on has a chip, a person section one holding its people; they wrap at phone width; the badge counts sections", async () => {
    await open(
      `?kind=note&kind=vital&author=${SAM.id}&when=7d&vital=bloodPressure` +
        `&with=${TEST_USER.id}&with=Robin+Lowe&tag=${URGENT.id}&tag=${KNEE.id}`,
    );
    await waitUntil(() => activeChips().length === 7, "every chip");
    expect(chipIds()).toEqual([
      "kind:note",
      "vital:bloodPressure",
      "when:7d",
      "author",
      "with",
      `tag:${KNEE.id}`,
      `tag:${URGENT.id}`,
    ]);
    expect(activeChip("with")?.querySelectorAll("[data-person]")).toHaveLength(2);
    expect(filterButton().getAttribute("aria-label")).toBe("Filter, 5 on");

    const list = await found(() => document.querySelector("[data-active-filters] ul"));
    const box = list.getBoundingClientRect();
    const tops = new Set(activeChips().map((b) => Math.round(b.getBoundingClientRect().top)));
    expect(tops.size).toBeGreaterThan(1);
    expect(activeChips().every((b) => b.getBoundingClientRect().right <= box.right + 0.5)).toBe(true);
  });

  test("a tag chip's x takes that tag off, and Undo puts it back", async () => {
    const both = `${TIMELINE_URL}?tag=${URGENT.id}&tag=${KNEE.id}`;
    const device = await open(`?tag=${URGENT.id}&tag=${KNEE.id}`);
    await userEvent.click(await found(() => activeChip(`tag:${URGENT.id}`)));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?tag=${KNEE.id}`);
    await waitUntil(() => chipIds().join() === `tag:${KNEE.id}`, "the other tag's chip alone");

    await undo();
    await expect.poll(() => device.location()).toBe(both);
    await waitUntil(() => activeChips().length === 2, "both chips back");
  });

  test("a person section is one chip whose x clears it, and Undo brings it back", async () => {
    const query = `?author=${SAM.id}&author=${TEST_USER.id}&tag=${URGENT.id}`;
    const device = await open(query);
    const people = await found(() => activeChip("author"));
    expect(people.querySelectorAll("[data-person]")).toHaveLength(2);
    expect(chipIds()).toEqual(["author", `tag:${URGENT.id}`]);

    await userEvent.click(people);
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?tag=${URGENT.id}`);
    await expect.poll(chipIds).toEqual([`tag:${URGENT.id}`]);
    expect(filterButton().getAttribute("aria-label")).toBe("Filter, 1 on");

    await undo();
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}${query}`);
    await expect.poll(chipIds).toEqual(["author", `tag:${URGENT.id}`]);
  });

  test("the result line counts what the timeline lists; Clear all takes every choice off, and Undo puts them back", async () => {
    const query = `?kind=note&kind=symptom&tag=${URGENT.id}`;
    const device = await open(query);
    await waitUntil(() => rows().length === 2, "the two tagged entries");
    const result = () => document.querySelector("[data-filter-result]")?.textContent ?? "";
    await expect.poll(() => Number(/\d+/.exec(result())?.[0])).toBe(rows().length);

    await userEvent.click(await found(() => document.querySelector("[data-filter-clear-all]")));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await waitUntil(() => activeChips().length === 0, "no chips");
    await expect.poll(() => document.activeElement).toBe(filterButton());

    await undo();
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}${query}`);
    await waitUntil(() => rows().length === 2, "the filtered rows again");
  });

  test("a kind icon tap replaces Kind and keeps the tag; Undo restores both kinds", async () => {
    const query = `?kind=note&kind=symptom&tag=${URGENT.id}`;
    const device = await open(query);
    await waitUntil(() => rows().length === 2, "the two tagged entries");

    await userEvent.click(await found(() => rowOf("Symptom") && iconOf(rowOf("Symptom")!)));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom&tag=${URGENT.id}`);
    await expect.poll(() => !!rowOf("Note")).toBe(false);
    expect(rowOf("Symptom")).toBeDefined();
    expect(chipIds()).toEqual(["kind:symptom", `tag:${URGENT.id}`]);

    await undo();
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}${query}`);
    await expect.poll(() => rows().length).toBe(2);
  });
});
