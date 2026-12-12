import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found, waitUntil } from "../../../test/found";
import { at, fx, medicationPass, newId, recordTag, tag } from "../../../test/fixtures";
import {
  frames,
  LONG_TEXT,
  openTimeline,
  rowOf,
  rows,
  rowWith,
  setView,
  world,
} from "../../routes/app/groups/timeline/timelineWorld";

// A row's right column (`EntryAside`), one component in both looks and on
// the pass logs: the ⋯ menu above the author's avatar. Condensed centres the
// kind icon and the ⋯ on the text's first line (a wrapped one's too); the ⋯
// takes a 44px tap clear of the avatar in both looks.

const TAP = 44;
const LOG_ID = newId();
const PASS = "Morning";
const morning = medicationPass({ name: PASS, time: "08:00" });
const LISINOPRIL = "Lisinopril";
const lisinopril = fx.medication({ name: LISINOPRIL });
const roundDose = (medicationId: string, minutesAgo: number) =>
  fx.dose({
    medicationId,
    status: "given",
    occurredAt: at(new Date(Date.now() - minutesAgo * 60_000)),
    details: JSON.stringify({
      medicationId,
      status: "given",
      amount: "1 tablet",
      passId: morning.id,
      passLogId: LOG_ID,
    }),
  });
const passLog = () => [world(), morning, lisinopril, roundDose(lisinopril.id, 2)];
const passRow = () => document.querySelector<HTMLElement>(`main [data-pass-log="${LOG_ID}"]`);
const looks = () => new Set(rows().map((li) => li.dataset.look));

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
  aside: li.querySelector<HTMLElement>(":scope > [data-entry-aside]")!,
  icon: li.querySelector<HTMLElement>('a[aria-label^="Show only"]:not([data-author])')!,
  menu: li.querySelector<HTMLElement>('[data-entry-aside] button[aria-label^="Actions"]')!,
  avatar: li.querySelector<HTMLElement>("[data-entry-aside] a[data-author]")!,
});

/** A control's hit area: its `::before`, centred on it, at least the control's own size. */
const hitArea = (el: Element) => {
  const r = el.getBoundingClientRect();
  const before = getComputedStyle(el, "::before");
  const w = Math.max(r.width, parseFloat(before.width) || 0);
  const h = Math.max(r.height, parseFloat(before.height) || 0);
  return new DOMRect(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, w, h);
};
const reaches = (el: Element, x: number, y: number) => {
  const hit = document.elementFromPoint(x, y);
  return !!hit && el.contains(hit);
};

/** Waits until `el` has stopped moving (what loads after the rows can still push the list down). */
const settled = async (el: Element) => {
  for (let top = NaN; top !== el.getBoundingClientRect().top; await frames(2))
    top = el.getBoundingClientRect().top;
};

/** The ⋯ above the avatar, one column, its 44px tap clear of the avatar and reaching to its corners. */
const expectMenuOverAvatar = async (li: HTMLElement) => {
  const { aside, menu, avatar } = parts(li);
  await settled(menu);
  // The ⋯ first, then the author: the column's two parts, nothing else.
  const [first, second] = [...aside.children];
  expect(aside.children.length).toBe(2);
  expect(first?.contains(menu)).toBe(true);
  expect(second?.contains(avatar)).toBe(true);
  const m = menu.getBoundingClientRect();
  const a = avatar.getBoundingClientRect();
  expect(Math.abs(m.left + m.width / 2 - (a.left + a.width / 2))).toBeLessThanOrEqual(1);

  const area = hitArea(menu);
  expect(area.width).toBeGreaterThanOrEqual(TAP);
  expect(area.height).toBeGreaterThanOrEqual(TAP);
  // Clear of the avatar: it starts at or below the area's bottom.
  expect(a.top).toBeGreaterThanOrEqual(area.bottom - 0.5);
  // Taps just inside each corner of the 44px square reach the ⋯ (a box's first
  // row: the list's rounded, clipped edge trims the 2px above the row).
  if (!li.previousElementSibling) return;
  const cx = m.left + m.width / 2;
  const cy = m.top + m.height / 2;
  const reach = TAP / 2 - 1;
  for (const [dx, dy] of [
    [-reach, -reach],
    [reach, -reach],
    [-reach, reach],
    [reach, reach],
  ] as const)
    expect({ dx, dy, reaches: reaches(menu, cx + dx, cy + dy) }).toEqual({ dx, dy, reaches: true });
};

describe("the ⋯ above the avatar", () => {
  test("one column in both looks, on entries and pass logs alike", async () => {
    await openTimeline({ fixtures: passLog() });
    await waitUntil(() => !!rowOf("Event") && !!passRow(), "rows");
    const condensed = [rowOf("Event")!, rowOf("Note")!, passRow()!];
    for (const li of condensed) expect(li.dataset.look).toBe("condensed");
    const classes = new Set(condensed.map((li) => parts(li).aside.className));
    for (const li of condensed) await expectMenuOverAvatar(li);

    await setView("Full");
    await waitUntil(() => looks().has("full") && looks().size === 1, "the full look");
    await waitUntil(() => passRow()?.dataset.look === "full", "the pass log's card");
    const full = [rowOf("Event")!, rowOf("Note")!, passRow()!];
    for (const li of full) {
      classes.add(parts(li).aside.className);
      await expectMenuOverAvatar(li);
    }
    // The same component everywhere: one column class.
    expect(classes.size).toBe(1);
  });
});

describe("the condensed look's alignment", () => {
  const expectCentredOnFirstLine = (li: HTMLElement) => {
    const { middle: line } = firstLine(li);
    const { icon, menu } = parts(li);
    for (const [name, el] of Object.entries({ icon, menu })) {
      expect({ name, centred: Math.abs(middle(el) - line) <= 1 }).toEqual({ name, centred: true });
    }
  };

  test("an entry's, a wrapped one's and a pass log's icon and ⋯ centre on the first line", async () => {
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

  test("the column is no taller than the ⋯'s line, the gap clear of its tap and the avatar", async () => {
    await openTimeline({ fixtures: passLog() });
    await waitUntil(() => rows().length > 3, "rows");
    for (const li of rows().filter((r) => r.querySelector(":scope > [data-entry-aside]"))) {
      // 24px line, 10px gap, 24px avatar.
      expect(parts(li).aside.getBoundingClientRect().height).toBeLessThanOrEqual(58.5);
    }
  });
});

describe("Manage tags on a round", () => {
  test("titled for the round, checked for the tags every dose shares, it tags and untags every dose", async () => {
    const metformin = fx.medication({ name: "Metformin" });
    const [first, second] = [roundDose(lisinopril.id, 3), roundDose(metformin.id, 2)];
    const [SHARED, HALF] = ["Morning check", "Swallowing"];
    const [shared, half] = [tag(SHARED), tag(HALF)];
    const device = await openTimeline({
      fixtures: [
        morning,
        lisinopril,
        metformin,
        first,
        second,
        shared,
        half,
        recordTag(shared.id, first.id),
        recordTag(shared.id, second.id),
        recordTag(half.id, first.id),
      ],
    });
    const row = await found(passRow);
    await userEvent.click(
      row.querySelector<HTMLElement>('[data-entry-aside] button[aria-label^="Actions"]')!,
    );
    await userEvent.click(page.getByRole("menuitem", { name: "Manage tags" }));
    await found(() => document.querySelector("[data-tag-picker]"));
    // The round's name and time, not its first dose's.
    const time = row.querySelector("time")!.textContent!;
    const sheet = page.getByRole("dialog").filter({ has: page.getByRole("searchbox") });
    await expect.element(sheet).toHaveAccessibleName(new RegExp(`${PASS}.*${time}`));
    await expect.element(sheet).not.toHaveAccessibleName(new RegExp(LISINOPRIL));

    await expect.element(page.getByRole("checkbox", { name: SHARED })).toBeChecked();
    await expect.element(page.getByRole("checkbox", { name: HALF })).not.toBeChecked();
    const tagsOf = async (id: string) =>
      (
        await device.query<{ tag_id: string }>(
          "SELECT tag_id FROM record_tag WHERE entry_id = ? ORDER BY tag_id",
          [id],
        )
      ).map((r) => r.tag_id);

    await userEvent.click(page.getByRole("checkbox", { name: HALF }));
    await expect.element(page.getByRole("checkbox", { name: HALF })).toBeChecked();
    await userEvent.click(page.getByRole("checkbox", { name: SHARED }));
    await expect.element(page.getByRole("checkbox", { name: SHARED })).not.toBeChecked();
    await device.settle();
    expect(await tagsOf(first.id)).toEqual([half.id]);
    expect(await tagsOf(second.id)).toEqual([half.id]);
  });
});
