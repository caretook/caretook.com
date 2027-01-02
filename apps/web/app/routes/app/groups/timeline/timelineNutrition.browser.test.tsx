import type { Nutrient, NutritionDetails, UnitChoices } from "@caretook/data/schema";
import type { Fixtures } from "../../../../../test/fixtures";

import { NUTRIENTS } from "@caretook/data/schema";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { at, fx, hoursAgo, newId, TEST_USER } from "../../../../../test/fixtures";
import { cacheSettings } from "~/lib/app-shell/me";
import { openTimeline, SAM, TIMELINE_URL as T } from "./timelineWorld";

// The nutrition sheet: calories that follow how much was eaten, and the past
// foods and drinks What suggests, with their numbers. The calorie rule's own
// cases are eatenCalories.test.ts's. Then each day's totals under the
// Nutrition filter.

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`[role=dialog] input[name="${name}"]`);
const value = (name: string) => input(name)?.value;
const fill = async (name: string, text: string) => userEvent.fill(await found(() => input(name)), text);
const pick = (name: string) => userEvent.click(page.getByRole("radio", { name, exact: true }));
const offered = () => {
  const id = input("title")?.getAttribute("list");
  const list = id ? document.getElementById(id) : null;
  return list ? [...list.querySelectorAll("option")].map((o) => o.value) : [];
};
/** The group's own, which stand before the everyday names: those begin with the list's first. */
const suggestions = () => {
  const all = offered();
  const first = all.findIndex((name) => name === "Apple sauce" || name === "Almond milk");
  return first < 0 ? [] : all.slice(0, first);
};
const save = async () => {
  await userEvent.click(
    await found(() => document.querySelector<HTMLElement>('[role=dialog] form button[type="submit"]')),
  );
  await expect.poll(() => document.querySelector("[role=dialog]")).toBeNull();
};

type Device = Awaited<ReturnType<typeof openTimeline>>;
const storedDetails = async (device: Device, id: string) => {
  const [row] = await device.query<{ details: string }>("SELECT details FROM timeline_entry WHERE id = ?", [
    id,
  ]);
  return JSON.parse(row?.details ?? "null") as NutritionDetails;
};

const food = (title: string, hours: number, portion: "none" | "quarter" | "half" | "all", energy?: number) =>
  fx.nutrition({ title, occurredAt: hoursAgo(hours), food: { item: "food", portion, energy } });
const drink = (title: string, hours: number, volume: number) =>
  fx.nutrition({ title, occurredAt: hoursAgo(hours), food: { item: "drink", volume } });

const openAdd = async (fixtures: Fixtures) => {
  const device = await openTimeline({ url: `${T}/new/nutrition`, role: "caretaker", fixtures });
  await found(() => input("title"));
  return device;
};
const openEdit = async (entry: { id: string }, fixtures: Fixtures) => {
  const device = await openTimeline({ url: `${T}/${entry.id}/edit`, role: "caretaker", fixtures });
  await found(() => input("title"));
  return device;
};

const inUnits = (units: Partial<UnitChoices>) => cacheSettings(TEST_USER.id, { units });
afterEach(() => localStorage.clear());

describe("calories follow how much was eaten", () => {
  test("editing in kJ: calories left alone save exactly", async () => {
    inUnits({ energy: "kJ" });
    const SOUP = food("Soup", 2, "quarter", 80.4);
    const device = await openEdit(SOUP, [SOUP]);
    await fill("title", "Barley soup");
    await save();
    expect(await storedDetails(device, SOUP.id)).toEqual({
      item: "food",
      portion: "quarter",
      energy: 80.4,
    });
  });

  test("the box shows the portion's calories, and a typed number is the new figure", async () => {
    const SOUP = food("Soup", 2, "quarter", 80);
    const device = await openEdit(SOUP, [SOUP]);
    for (const [portion, kcal] of [
      ["Ate half", "160"],
      ["Ate none", "0"],
      ["Ate a quarter", "80"],
      ["Ate half", "160"],
    ] as const) {
      await pick(portion);
      await expect.poll(() => value("energy")).toBe(kcal);
    }
    await fill("energy", "200");
    await pick("Ate three quarters");
    await expect.poll(() => value("energy")).toBe("300");
    await save();
    expect(await storedDetails(device, SOUP.id)).toEqual({
      item: "food",
      portion: "threeQuarters",
      energy: 300,
    });
  });

  test("scaled calories save as whole kcal for someone who reads kJ", async () => {
    inUnits({ energy: "kJ" });
    const SOUP = food("Soup", 2, "quarter", 80);
    const device = await openEdit(SOUP, [SOUP]);
    await pick("Ate half");
    await save();
    expect(await storedDetails(device, SOUP.id)).toEqual({ item: "food", portion: "half", energy: 160 });
  });
});

describe("the other totals an entry holds", () => {
  const totals = () =>
    [...document.querySelectorAll("[role=dialog] [data-total]")].map((line) =>
      [...line.children].map((part) => part.textContent.replaceAll("\u00a0", " ")).join(": "),
    );
  const holding = (food: NutritionDetails) => fx.nutrition({ title: "Shake", occurredAt: hoursAgo(2), food });
  const FOOD = {
    item: "food",
    portion: "quarter",
    energy: 80,
    nutrients: { protein: 6.25, sodium: 120 },
    serving: "1 cup",
    servings: 0.5,
  } satisfies NutritionDetails;
  const DRINK = {
    item: "drink",
    volume: 240,
    energy: 150,
    nutrients: { protein: 8 },
    serving: "1 bottle (237 mL)",
    servings: 1,
  } satisfies NutritionDetails;
  const removeTotals = () => userEvent.click(page.getByRole("button", { name: "Remove the other totals" }));

  test("a new title leaves a food's as they were", async () => {
    const SHAKE = holding(FOOD);
    const device = await openEdit(SHAKE, [SHAKE]);
    await fill("title", "Protein shake");
    await save();
    expect(await storedDetails(device, SHAKE.id)).toEqual(FOOD);
  });

  test("a new title and volume leave a drink's as they were", async () => {
    const MILK = holding(DRINK);
    const device = await openEdit(MILK, [MILK]);
    await fill("title", "Milk");
    await fill("volume", "200");
    await save();
    expect(await storedDetails(device, MILK.id)).toEqual({ ...DRINK, volume: 200 });
  });

  test("they follow the portion, and are saved as shown", async () => {
    const SHAKE = holding(FOOD);
    const device = await openEdit(SHAKE, [SHAKE]);
    expect(totals()).toEqual(["Servings: 0.5 × 1 cup", "Sodium: 120 mg", "Protein: 6.3 g"]);
    await pick("Ate half");
    await expect.poll(totals).toEqual(["Servings: 1 × 1 cup", "Sodium: 240 mg", "Protein: 13 g"]);
    await save();
    expect(await storedDetails(device, SHAKE.id)).toEqual({
      ...FOOD,
      portion: "half",
      energy: 160,
      nutrients: { protein: 12.5, sodium: 240 },
      servings: 1,
    });
  });

  test("removed, they go with their serving and leave the calories", async () => {
    const SHAKE = holding(FOOD);
    const device = await openEdit(SHAKE, [SHAKE]);
    await removeTotals();
    await save();
    expect(await storedDetails(device, SHAKE.id)).toEqual({ item: "food", portion: "quarter", energy: 80 });
  });

  test("Undo puts them back, at the portion picked since", async () => {
    const SHAKE = holding(FOOD);
    const device = await openEdit(SHAKE, [SHAKE]);
    await removeTotals();
    await expect.poll(totals).toEqual([]);
    await pick("Ate half");
    await userEvent.click(page.getByRole("button", { name: "Undo" }));
    await expect.poll(totals).toContain("Sodium: 240 mg");
    await pick("Ate a quarter");
    await save();
    expect(await storedDetails(device, SHAKE.id)).toEqual(FOOD);
  });

  test("a drink takes calories, kept when it turns out to be a food", async () => {
    const WATER = drink("Milk", 2, 240);
    const device = await openEdit(WATER, [WATER]);
    expect(totals()).toEqual([]);
    expect(document.querySelector("[data-other-totals]")).toBeNull();
    await fill("energy", "150");
    await pick("Food");
    await pick("Ate all");
    expect(value("energy")).toBe("150");
    await pick("Drink");
    await save();
    expect(await storedDetails(device, WATER.id)).toEqual({ item: "drink", volume: 240, energy: 150 });
  });

  test("a drink taken for a food and back keeps its own numbers", async () => {
    const MILK = holding(DRINK);
    const device = await openEdit(MILK, [MILK]);
    await pick("Food");
    await pick("Ate half");
    await pick("Ate all");
    await expect.poll(() => value("energy")).toBe("300");
    await pick("Drink");
    await expect.poll(() => value("energy")).toBe("150");
    await save();
    expect(await storedDetails(device, MILK.id)).toEqual(DRINK);
  });

  test("a serving alone shows its line", async () => {
    const ALONE = holding({ item: "drink", volume: 240, serving: "2 scoops" });
    await openEdit(ALONE, [ALONE]);
    expect(totals()).toEqual(["Serving: 2 scoops"]);
  });

  test("a whole panel waits behind Show all, but for the serving and the first few", async () => {
    const every = Object.keys(NUTRIENTS) as Nutrient[];
    const nutrients = Object.fromEntries(every.map((name) => [name, 1]));
    const WHOLE = holding({ item: "food", portion: "all", nutrients, serving: "2 scoops" });
    await openEdit(WHOLE, [WHOLE]);
    expect(totals()).toHaveLength(5);
    await userEvent.click(page.getByRole("button", { name: `Show all ${every.length}` }));
    await expect.poll(totals).toHaveLength(every.length + 1);
  });

  test("a portion that takes one past its limit is refused out loud, not dropped", async () => {
    const BIG = holding({ item: "food", portion: "quarter", nutrients: { protein: 900 } });
    const device = await openEdit(BIG, [BIG]);
    await pick("Ate all");
    await userEvent.click(
      await found(() => document.querySelector<HTMLElement>('[role=dialog] form button[type="submit"]')),
    );
    const refusal = await found(() => document.querySelector("[data-other-totals] [role=alert]"));
    expect(refusal.textContent).toContain("Protein");
    expect(await storedDetails(device, BIG.id)).toMatchObject({ portion: "quarter" });
  });
});

describe("What suggests what the group has logged", () => {
  test("foods on Food and drinks on Drink, most-logged first; no deleted entry's, no other group's, spellings by case as one", async () => {
    const OTHER = newId();
    await openAdd([
      food("Toast", 1, "all"),
      food("soup", 9, "half"),
      food("Soup", 5, "half"),
      food("ÑOQUIS", 8, "half"),
      food("Ñoquis", 4, "half"),
      food("ñoquis", 12, "half"),
      drink("Apple juice", 3, 200),
      fx.nutrition({ title: "Deleted pie", occurredAt: hoursAgo(1), deletedAt: hoursAgo(0) }),
      fx.group({ id: OTHER, name: "Another family" }),
      fx.nutrition({ title: "Their stew", occurredAt: hoursAgo(1), groupId: OTHER }),
    ]);
    await expect.poll(suggestions).toEqual(["Ñoquis", "Soup", "Toast"]);
    // One the list has too is offered once, as the group's.
    expect(offered().filter((name) => name === "Toast")).toHaveLength(1);
    expect(offered()).toContain("Granola bar");
    await pick("Drink");
    await expect.poll(suggestions).toEqual(["Apple juice"]);
  });

  test("a picked food fills its calories for the portion, from the newest entry that has them", async () => {
    const device = await openAdd([
      food("Soup", 9, "all", 999),
      food("Soup", 5, "quarter", 80),
      food("Soup", 2, "none", 0),
      food("Soup", 1, "half"),
      food("Rice", 3, "half", 100),
    ]);
    await expect.poll(suggestions).toEqual(["Soup", "Rice"]);
    // Before a portion, nothing to show, and none is chosen.
    await fill("title", "soup");
    await device.settle();
    expect(value("energy")).toBe("");
    expect(document.querySelector("[role=dialog] [name=portion]:checked")).toBeNull();
    await pick("Ate half");
    await expect.poll(() => value("energy")).toBe("160");
    // Another pick replaces it; typing on to something never logged takes it back.
    await fill("title", "Rice");
    await expect.poll(() => value("energy")).toBe("100");
    await fill("title", "Rice with peas");
    await expect.poll(() => value("energy")).toBe("");
    // A typed number stays.
    await fill("energy", "70");
    await fill("title", "Soup");
    await device.settle();
    expect(value("energy")).toBe("70");
  });

  test("a past drink typed before switching to Drink fills its amount, and back the food's once it has a portion; a picked drink fills an empty amount, saved exactly in fl oz; a typed one stays", async () => {
    inUnits({ volume: "fl oz" });
    const device = await openAdd([
      drink("Apple juice", 3, 240),
      drink("Tea", 2, 100),
      drink("Milk", 3, 240),
      food("Milk", 2, "half", 100),
    ]);
    await expect.poll(suggestions).toEqual(["Milk"]);
    await fill("title", "Milk");
    await pick("Drink");
    await expect.poll(() => value("volume")).toBe("8.1");
    await pick("Food");
    await pick("Ate half");
    await expect.poll(() => value("energy")).toBe("100");
    await pick("Drink");
    await expect.poll(suggestions).toHaveLength(3);
    await fill("volume", "5");
    await fill("title", "Tea");
    await device.settle();
    expect(value("volume")).toBe("5");
    await fill("volume", "");
    await fill("title", "Apple juice");
    await expect.poll(() => value("volume")).toBe("8.1");
    await save();
    const saved = await device.query<{ volume: number }>(
      "SELECT json_extract(details, '$.volume') AS volume FROM timeline_entry WHERE title = 'Apple juice'",
    );
    expect(saved.map((s) => s.volume)).toEqual([240, 240]);
  });

  test("opening an entry fills nothing in, nor does switching its Food and Drink", async () => {
    const PLAIN = food("Soup", 1, "half");
    const device = await openEdit(PLAIN, [PLAIN, food("Soup", 5, "quarter", 80)]);
    await expect.poll(suggestions).toEqual(["Soup"]);
    await device.settle();
    expect(value("energy")).toBe("");
    await pick("Drink");
    await pick("Food");
    await device.settle();
    expect(value("energy")).toBe("");
  });
});

describe("filtered to Nutrition", () => {
  const daysAgo = (days: number, hour: number, minute = 0) => {
    const t = new Date(hoursAgo(0));
    t.setDate(t.getDate() - days);
    t.setHours(hour, minute, 0, 0);
    return at(t);
  };
  const totals = () => [...document.querySelectorAll<HTMLElement>("[data-day-summary]")];

  test("each day's totals show with day summaries off, as text; a day longer than a page counts whole", async () => {
    // 40 on one day, a page is 30: 10 of them aren't loaded.
    const long = Array.from({ length: 40 }, (_, i) =>
      fx.nutrition({
        title: `Bite ${i}`,
        occurredAt: daysAgo(2, 9, i),
        food: { item: "food", portion: "all", energy: 10 },
      }),
    );
    const water = fx.nutrition({
      title: "Water",
      occurredAt: daysAgo(1, 9),
      food: { item: "drink", volume: 240 },
    });
    const symptom = fx.symptom({ name: "Cough", occurredAt: daysAgo(1, 10) });
    await openTimeline({ fixtures: [SAM, ...long, water, symptom], query: "?kind=nutrition" });
    await expect
      .poll(() => totals().map((el) => el.textContent))
      .toEqual([
        "Food and drink: Drinks about 240\u00a0mL · Calories missing on 1 of 1",
        "Food and drink: About 400\u00a0kcal",
      ]);
    expect(totals().some((el) => el.querySelector("button"))).toBe(false);
  });

  test("an author filter beside it hides them", async () => {
    const soup = food("Soup", 1, "all", 300);
    const query = `?kind=nutrition&author=${TEST_USER.id}`;
    await openTimeline({ fixtures: [SAM, soup], query });
    await expect.poll(() => document.querySelector("#main, main")?.textContent).toContain("Soup");
    expect(totals()).toHaveLength(0);
  });
});
