import { describe, expect, test, afterEach } from "vitest";
import { userEvent } from "vitest/browser";
import { fx, hoursAgo, recordTag, tag, TEST_USER } from "../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../test/found";
import {
  chipLabel,
  iconOf,
  openFilters,
  openTimeline,
  rowWith,
  unfold,
  activeChip,
  activeChips,
  filterButton,
  LONG_NOTE,
  rowOf,
  rows,
  SAM,
  SAM_SYMPTOM,
  TIMELINE_URL,
  world,
} from "./timelineWorld";
import { clearToasts } from "~/components/ui/toastQueue";

describe("filter marks", () => {
  // The Filter sheet's chips wear the marks their rows do, on and off: a kind's
  // icon in its accent, a member's avatar in their look, a tag's swatch in its
  // color. A chip that is on is pressed, with a check after its label; the
  // mark stays. All names are fictional.

  const ROSA_ID = "5b0e3c71-8d2a-4f69-9c13-2e7a1d4b6f01";
  const IVO_ID = "5b0e3c71-8d2a-4f69-9c13-2e7a1d4b6f02";
  const ROSA = fx.user({ id: ROSA_ID, name: "Rosa Delgado", avatarColor: "jade" });
  const IVO = fx.user({ id: IVO_ID, name: "Ivo Marsh" });
  const URGENT = tag("Urgent", { color: "coral" });
  const KNEE = tag("Knee", { color: "moss" });
  const PLAIN = tag("Plain");
  const WALK = fx.note({ occurredAt: hoursAgo(1), createdBy: ROSA_ID, text: "Rosa's walk note" });
  const LUNCH = fx.note({ occurredAt: hoursAgo(2), createdBy: IVO_ID, text: "Ivo's lunch note" });
  const FIXTURES = [
    ROSA,
    fx.member({ userId: ROSA_ID }),
    IVO,
    fx.member({ userId: IVO_ID }),
    URGENT,
    KNEE,
    PLAIN,
    WALK,
    LUNCH,
    recordTag(URGENT.id, WALK.id),
    recordTag(KNEE.id, WALK.id),
    recordTag(PLAIN.id, WALK.id),
  ];

  /** A section's chip in the sheet, by its section id and label. */
  const chipIn = (sectionId: string, label: string) =>
    [
      ...document.querySelectorAll<HTMLButtonElement>(
        `[data-filter-section="${sectionId}"] ul > li > button`,
      ),
    ].find((b) => chipLabel(b) === label);
  const isOn = (chip: HTMLButtonElement | undefined) =>
    chip?.getAttribute("aria-pressed") === "true" && !!chip.querySelector("[data-filter-on]");
  const isOff = (chip: HTMLButtonElement | undefined) =>
    chip?.getAttribute("aria-pressed") === "false" && !chip.querySelector("[data-filter-on]");
  const fill = (el: Element | null | undefined) => (el ? getComputedStyle(el).backgroundColor : null);

  describe("the Filter sheet's marks", () => {
    test("each chip keeps its kind icon, member avatar or tag swatch, on or off; on adds a check", async () => {
      await openTimeline({ fixtures: FIXTURES });
      const noteIcon = (
        await found(() => rowWith("Rosa's walk note") && iconOf(rowWith("Rosa's walk note")!))
      ).querySelector("[data-icon-chip]");
      await openFilters();
      await unfold("author");
      await unfold("tag");

      const notes = await found(() => chipIn("kind", "Notes"));
      await userEvent.click(notes);
      const rosa = await found(() => chipIn("author", "Rosa Delgado"));
      await userEvent.click(rosa);
      await waitUntil(() => isOn(chipIn("kind", "Notes")), "Notes on");
      await waitUntil(() => isOn(chipIn("author", "Rosa Delgado")), "Rosa on");

      // Kinds: the row's icon in the row's accent, on and off.
      const otherKind = [
        ...document.querySelectorAll<HTMLButtonElement>('[data-filter-section="kind"] ul > li > button'),
      ].find((b) => b !== chipIn("kind", "Notes"));
      expect(isOff(otherKind)).toBe(true);
      const onIcon = chipIn("kind", "Notes")?.querySelector("[data-icon-chip]");
      expect(fill(noteIcon)).not.toBe("rgba(0, 0, 0, 0)");
      expect(fill(onIcon)).toBe(fill(noteIcon));
      expect(otherKind?.querySelector("[data-icon-chip]")).not.toBeNull();

      // People: each member's avatar in their look.
      expect(
        chipIn("author", "Rosa Delgado")?.querySelector<HTMLElement>("[data-avatar-color]")?.dataset
          .avatarColor,
      ).toBe("jade");
      const ivo = await found(() => chipIn("author", "Ivo Marsh"));
      expect(isOff(ivo)).toBe(true);
      expect(ivo.querySelector<HTMLElement>("[data-avatar-color]")?.hasAttribute("data-avatar-default")).toBe(
        true,
      );

      // Tags: each tag's swatch in its color.
      await userEvent.click(await found(() => chipIn("tag", "Urgent")));
      await waitUntil(() => isOn(chipIn("tag", "Urgent")), "Urgent on");
      expect(
        chipIn("tag", "Urgent")?.querySelector<HTMLElement>("[data-tag-swatch]")?.dataset.tagSwatch,
      ).toBe("coral");
      const knee = chipIn("tag", "Knee");
      expect(isOff(knee)).toBe(true);
      expect(knee?.querySelector<HTMLElement>("[data-tag-swatch]")?.dataset.tagSwatch).toBe("moss");

      // A tag with no colour: its empty ring is drawn in the chip's own text colour, on and off (B-3783).
      const ringTint = () => {
        const chip = chipIn("tag", "Plain")!;
        const probe = document.createElement("span");
        probe.className = "border border-current/60";
        chip.append(probe);
        const [ring, tint] = [chip.querySelector("[data-tag-swatch]")!, probe].map(
          (el) => getComputedStyle(el).borderTopColor,
        );
        probe.remove();
        return { ring, tint, text: getComputedStyle(chip).color };
      };
      const off = ringTint();
      expect(off.ring).toBe(off.tint);
      await userEvent.click(await found(() => chipIn("tag", "Plain")));
      await waitUntil(() => isOn(chipIn("tag", "Plain")), "Plain on");
      await expect.poll(() => ringTint().text).not.toBe(off.text);
      expect(ringTint().ring).toBe(ringTint().tint);
    });
  });
});

describe("filter chips", () => {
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
      await found(() =>
        [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Undo"),
      ),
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

    test("the result line counts what the timeline lists; Clear all takes every choice off, and Undo puts them back; a kind icon tap replaces Kind and keeps the tag, and Undo restores both kinds", async () => {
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

      // A kind icon tap replaces Kind and keeps the tag.
      clearToasts();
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
});
