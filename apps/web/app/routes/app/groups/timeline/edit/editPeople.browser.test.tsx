import type { EntryMemberRole } from "@caretook/data/schema";
import type { Fixture, GroupRole } from "../../../../../../test/fixtures";

import { entryMembers as words } from "@caretook/data/i18n";
import { entryMemberId } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { entryMember, fx, hoursAgo, TEST_USER } from "../../../../../../test/fixtures";
import { found, waitUntil } from "../../../../../../test/found";
import { openTimeline, SAM, TIMELINE_URL } from "../timelineWorld";

// The people on a dose's or vital's edit sheet (`EntryPeople` under the form):
// who gave or measured it, changed at once and never part of Save, from the
// live row. The control itself is entryPeople.browser.test.tsx's. The device
// is offline throughout. Every name is made up.

const MED = fx.medication();
const DOSE = fx.dose({ medicationId: MED.id, occurredAt: hoursAgo(1) });
const VITAL = fx.vital({ occurredAt: hoursAgo(2) });
const SYMPTOM = fx.symptom({ occurredAt: hoursAgo(3) });
const FOOD = fx.nutrition({ occurredAt: hoursAgo(4) });
const doseAs = (status: "given" | "refused") =>
  fx.dose({ id: DOSE.id, medicationId: MED.id, occurredAt: hoursAgo(1), status });

const { roles, person, add, remove, people } = words.text;
const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? "");
const you = fill(person.you, { name: TEST_USER.name });

const open = (
  entry: { id: string },
  { role = "caretaker", fixtures = [] }: { role?: GroupRole; fixtures?: Fixture[] } = {},
) =>
  openTimeline({
    role,
    url: `${TIMELINE_URL}/${entry.id}/edit`,
    fixtures: [
      SAM,
      MED,
      VITAL,
      SYMPTOM,
      FOOD,
      ...(fixtures.some((f) => f.id === DOSE.id) ? [] : [DOSE]),
      ...fixtures,
    ],
  });

const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const inSheet = (selector: string) => SHEET()?.querySelector<HTMLElement>(selector) ?? null;
const BLOCK = () => inSheet("[data-entry-edit-people]");
const ADD = () => inSheet("[data-add-person]");
const CHANGE = () => inSheet("[data-change-person]");
const RESET = () => inSheet("[data-reset-person]");
const PICKER = () => inSheet("[data-person-picker]");
const STATUS = (value: string) =>
  SHEET()?.querySelector<HTMLInputElement>(`input[name="status"][value="${value}"]`);
const NOTE = () => SHEET()?.querySelector<HTMLTextAreaElement>('textarea[name="note"]') ?? null;
const DISCARD = () => document.querySelector("dialog[open]");
/** The chips, by role. Avatars' initials are left out. */
const chips = () =>
  Object.fromEntries(
    [...(BLOCK()?.querySelectorAll<HTMLElement>("[data-people-role]") ?? [])].map((group) => [
      group.dataset.peopleRole ?? "",
      [...group.querySelectorAll("li")].map((li) => {
        const copy = li.cloneNode(true) as HTMLElement;
        copy.querySelectorAll("[aria-hidden]").forEach((el) => el.remove());
        return copy.textContent.trim();
      }),
    ]),
  );
const shows = (want: Record<string, string[]>) => expect.poll(chips).toEqual(want);

const focused = () =>
  waitUntil(() => document.activeElement?.matches("[data-person-picker] input") ?? false, "the picker");
const pick = async (typed: string, name: string) => {
  await focused();
  await userEvent.keyboard(typed);
  await userEvent.click(page.getByRole("option", { name, exact: true }));
};
const change = async (typed: string, name: string) => {
  await userEvent.click(await found(CHANGE));
  await pick(typed, name);
};
const addPerson = async (role: EntryMemberRole, typed: string, name: string) => {
  await userEvent.click(await found(ADD));
  await userEvent.click(
    page
      .getByRole("list", { name: add.roles, exact: true })
      .getByRole("button", { name: roles[role], exact: true }),
  );
  await pick(typed, name);
};
const removePerson = (name: string, role: EntryMemberRole) =>
  userEvent.click(
    page.getByRole("button", { name: fill(remove.label, { name, role: roles[role] }), exact: true }),
  );
const typed = (name: string) => fill(add.typed, { name });
const closeSheet = () =>
  userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }));
const closedUnasked = async () => {
  await expect.poll(() => SHEET() !== null && DISCARD() === null).toBe(false);
  expect(DISCARD()).toBeNull();
};

/** The block's titled rows, by name, and the one that holds "Add a person". */
const rows = () =>
  [...(BLOCK()?.querySelectorAll<HTMLElement>('[role="group"][aria-labelledby]') ?? [])].map((row) => {
    const title = document.getElementById(row.getAttribute("aria-labelledby") ?? "")?.textContent;
    return row.querySelector("[data-add-person]") ? `${title} +` : title;
  });

/** Open `entry`'s sheet; its block never shows an empty People row on the way, only rows from `first` on. */
const openWatched = async (entry: { id: string }, first: string, fixtures: Fixture[] = []) => {
  const seen = new Set<string>();
  const look = () => seen.add(BLOCK()?.textContent ?? "");
  const observer = new MutationObserver(look);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  const device = await open(entry, { fixtures });
  await found(ADD);
  look();
  observer.disconnect();
  const texts = [...seen].filter(Boolean);
  expect(texts.length).toBeGreaterThan(0);
  expect(texts.filter((text) => !text.startsWith(first) || text.includes(people.none))).toEqual([]);
  return device;
};

describe("a dose", () => {
  test("Gave reads its logger, with no empty People row while it loads; Change sets it and Reset gives it back, at once; Assisted and With add and remove", async () => {
    const device = await openWatched(DOSE, roles.gave);
    await shows({ gave: [you] });
    // Titled rows, and Add a person says so.
    await expect.poll(rows).toEqual([`${roles.gave} +`]);
    expect(ADD()?.textContent).toBe(add.label);
    expect(RESET()).toBeNull();
    await change("sam", "Sam Okafor");
    await shows({ gave: ["Sam Okafor"] });
    const stored = await device.query("SELECT id FROM timeline_entry_member WHERE entry_id = ?", [DOSE.id]);
    expect(stored).toEqual([{ id: entryMemberId(DOSE.id, "gave", SAM.id) }]);
    expect((await device.queued()).map((w) => w.type)).toEqual(["timeline_entry_member"]);
    await userEvent.click(await found(RESET));
    await shows({ gave: [you] });
    await addPerson("assisted", "sam", "Sam Okafor");
    await shows({ gave: [you], assisted: ["Sam Okafor"] });
    await addPerson("with", "Aunt May", typed("Aunt May"));
    await shows({ gave: [you], assisted: ["Sam Okafor"], with: ["Aunt May"] });
    await removePerson("Sam Okafor", "assisted");
    // His chip going moves hers: a click aimed before that lands beside her ×.
    await shows({ gave: [you], with: ["Aunt May"] });
    await removePerson("Aunt May", "with");
    await shows({ gave: [you] });
  });

  test("refused: no Gave, until another device marks it given, and what is typed stays", async () => {
    const device = await open(DOSE, { fixtures: [doseAs("refused")] });
    await found(ADD);
    await device.settle();
    expect(chips()).toEqual({});
    await userEvent.fill(await found(NOTE), "Half of it");
    await device.sync([doseAs("given")]);
    await shows({ gave: [you] });
    expect(NOTE()?.value).toBe("Half of it");
    // Only the stored status counts: the form's own choice changes nothing until it's saved.
    await userEvent.click(await found(() => STATUS("refused")), { force: true });
    await device.settle();
    expect(chips()).toEqual({ gave: [you] });
  });
});

test("a vital does the same with Measured", async () => {
  const device = await openWatched(VITAL, roles.measured);
  await shows({ measured: [you] });
  await expect.poll(rows).toEqual([`${roles.measured} +`]);
  expect(ADD()?.textContent).toBe(add.label);
  await change("Aunt May", typed("Aunt May"));
  await shows({ measured: ["Aunt May"] });
  await userEvent.click(await found(RESET));
  await shows({ measured: [you] });
  expect((await device.queued()).some((w) => w.type === "timeline_entry")).toBe(false);
});

test("Change at the sheet's bottom edge shows every choice, though its field scrolls the sheet", async () => {
  // Enough readings and people that the sheet is taller than the phone, above Change and below it.
  const names = Array.from({ length: 16 }, (_, i) => `Cousin Marigold Fennimore ${i + 1}`);
  const readings = [
    { type: "bloodPressure", systolic: 128, diastolic: 82 },
    ...["heartRate", "oxygenSaturation", "temperature", "weight"].map((type) => ({ type, value: 60 })),
    ...["respiratoryRate", "bloodGlucose"].map((type) => ({ type, value: 20 })),
  ];
  const vital = fx.vital({ occurredAt: hoursAgo(2), readings } as never);
  await open(vital, {
    fixtures: [vital, ...names.map((name) => entryMember(vital.id, "with", { name }))],
  });
  await expect.poll(() => chips().with?.length).toBe(names.length);
  const button = await found(CHANGE);
  button.scrollIntoView({ block: "end" });
  const before = SHEET()?.scrollTop ?? 0;
  expect(before).toBeGreaterThan(0);
  await userEvent.click(button);
  await focused();
  await expect.element(page.getByRole("option", { name: "Sam Okafor", exact: true })).toBeVisible();
  expect(SHEET()?.scrollTop).toBeGreaterThan(before);
});

describe("rows", () => {
  test("a nutrition entry: titled rows, and Add a person says so", async () => {
    await open(FOOD);
    await expect.poll(rows).toEqual([`${people.title} +`]);
    expect(ADD()?.textContent).toBe(add.label);
  });

  test("with no Gave, the People row says None until someone is on, and Escape goes back to Add", async () => {
    await open(DOSE, { fixtures: [doseAs("refused")] });
    await found(ADD);
    // A refused dose: titled rows, and Add a person says so.
    await expect.poll(rows).toEqual([`${people.title} +`]);
    expect(ADD()?.textContent).toBe(add.label);
    expect(BLOCK()?.textContent).toContain(people.none);
    await addPerson("with", "Aunt May", typed("Aunt May"));
    await expect.poll(rows).toEqual([roles.with, `${people.title} +`]);
    expect(BLOCK()?.textContent).not.toContain(people.none);
    await userEvent.click(await found(ADD));
    await userEvent.click(
      page.getByRole("list", { name: add.roles, exact: true }).getByRole("button", { name: roles.with }),
    );
    await focused();
    await userEvent.keyboard("{Escape}");
    if (PICKER()) await userEvent.keyboard("{Escape}");
    await expect.poll(PICKER).toBeNull();
    await expect.poll(() => document.activeElement === ADD()).toBe(true);
  });
});

describe("Add a person's row", () => {
  const ROLES = () => inSheet(`[aria-label="${add.roles}"]`);
  const expanded = () => ADD()?.getAttribute("aria-expanded");
  const openPicker = async () => {
    await userEvent.click(await found(ADD));
    await userEvent.click(
      page
        .getByRole("list", { name: add.roles, exact: true })
        .getByRole("button", { name: roles.with, exact: true }),
    );
    await focused();
  };

  test("an entry with people never shows an empty People row while it loads", async () => {
    await openWatched(FOOD, roles.with, [entryMember(FOOD.id, "with", { name: "Aunt May" })]);
  });

  test("Add closes the role choice or picker it opened, and says whether one is open", async () => {
    const device = await open(DOSE);
    const button = await found(ADD);
    expect(expanded()).toBe("false");
    await userEvent.click(button);
    await found(ROLES);
    expect(expanded()).toBe("true");
    await userEvent.click(button);
    await expect.poll(ROLES).toBeNull();
    expect(expanded()).toBe("false");
    await openPicker();
    expect(expanded()).toBe("true");
    await userEvent.click(button);
    await device.settle();
    expect([PICKER(), ROLES()]).toEqual([null, null]);
    expect(expanded()).toBe("false");
    expect(document.activeElement).toBe(ADD());
  });

  test.each([
    ["gains", "refused", "given"],
    ["loses", "given", "refused"],
  ] as const)("an open picker keeps its text as the dose %s its Gave", async (_, before, after) => {
    const device = await open(DOSE, {
      fixtures: [doseAs(before), entryMember(DOSE.id, "with", { name: "Aunt May" })],
    });
    await openPicker();
    await userEvent.keyboard("Uncle");
    const field = document.activeElement as HTMLInputElement;
    const withRow = await found(() => inSheet('[data-people-role="with"]'));
    const side = () => field.compareDocumentPosition(withRow);
    const was = side();
    await device.sync([doseAs(after)]);
    await expect.poll(() => "gave" in chips()).toBe(after === "given");
    await device.settle();
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe("Uncle");
    expect(side()).toBe(was);
    await userEvent.click(page.getByRole("option", { name: typed("Uncle"), exact: true }));
    await expect.poll(() => chips().with).toEqual(["Aunt May", "Uncle"]);
    await expect.poll(() => document.activeElement === ADD()).toBe(true);
  });
});

describe("the sheet's own changes", () => {
  test("people changes alone close without asking; Escape closes the picker, not the sheet", async () => {
    const device = await open(DOSE);
    await change("sam", "Sam Okafor");
    await shows({ gave: ["Sam Okafor"] });
    await addPerson("with", "Aunt May", typed("Aunt May"));
    await shows({ gave: ["Sam Okafor"], with: ["Aunt May"] });
    await userEvent.click(await found(CHANGE));
    await focused();
    // A name typed and not picked is no change either.
    await userEvent.keyboard("Uncle");
    await expect.element(page.getByRole("option", { name: typed("Uncle"), exact: true })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.querySelector("[role=listbox]")).toBeNull();
    expect(SHEET()).not.toBeNull();
    if (PICKER()) await userEvent.keyboard("{Escape}");
    await expect.poll(PICKER).toBeNull();
    await expect.poll(() => document.activeElement === CHANGE()).toBe(true);
    expect(DISCARD()).toBeNull();
    await device.settle();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    // The sheet is still here, and the next Escape is its own.
    expect(SHEET()).not.toBeNull();
    expect(SHEET()?.dataset.closing).toBeUndefined();
    await userEvent.keyboard("{Escape}");
    await closedUnasked();
  });

  test("what is typed survives a person change, waits for Save and still asks", async () => {
    const device = await open(DOSE);
    await shows({ gave: [you] });
    await userEvent.fill(await found(NOTE), "With applesauce");
    await change("sam", "Sam Okafor");
    await shows({ gave: ["Sam Okafor"] });
    expect(NOTE()?.value).toBe("With applesauce");
    expect((await device.queued()).some((w) => w.type === "timeline_entry")).toBe(false);
    await closeSheet();
    await found(DISCARD);
  });

  test("taking off a blank name asks in its own dialog, and the sheet stays", async () => {
    await open(DOSE, { fixtures: [entryMember(DOSE.id, "gave", { name: "" })] });
    await shows({ gave: [person.someone] });
    await userEvent.fill(await found(NOTE), "With applesauce");
    await userEvent.click(await found(RESET));
    await found(DISCARD);
    await userEvent.click(page.getByRole("button", { name: remove.confirm, exact: true }));
    await shows({ gave: [you] });
    expect(NOTE()?.value).toBe("With applesauce");
    // Its confirm isn't the form's Cancel: leaving still asks.
    await closeSheet();
    await found(DISCARD);
  });
});

describe("who may", () => {
  test("an Easy helper on their own dose: the names, no controls", async () => {
    await open(DOSE, {
      role: "easy_helper",
      fixtures: [entryMember(DOSE.id, "with", { userId: SAM.id })],
    });
    await shows({ gave: [you], with: ["Sam Okafor"] });
    expect(BLOCK()?.querySelector("button, input")).toBeNull();
  });

  test("an Easy helper's refused dose with no one on it shows no empty block", async () => {
    const device = await open(DOSE, { role: "easy_helper", fixtures: [doseAs("refused")] });
    const block = await found(BLOCK);
    await device.settle();
    expect(block.offsetHeight).toBe(0);
  });

  test("a symptom's sheet has no people block", async () => {
    const device = await open(SYMPTOM);
    await found(() => inSheet("[data-entry-edit-tags]"));
    await device.settle();
    expect(BLOCK()).toBeNull();
    expect(inSheet("[data-entry-people]")).toBeNull();
  });
});
