import type { NutritionDetails, UnitChoices } from "@caretook/data/schema";
import type { Fixtures } from "../../../../../test/fixtures";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { found } from "../../../../../test/found";
import { fx, hoursAgo, newId, TEST_USER } from "../../../../../test/fixtures";
import { cacheSettings } from "~/lib/app-shell/me";
import { openTimeline, TIMELINE_URL as T } from "./timelineWorld";

// The nutrition sheet: calories that follow how much was eaten, and the past
// foods and drinks What suggests, with their numbers. The calorie rule's own
// cases are eatenCalories.test.ts's.

const input = (name: string) =>
  document.querySelector<HTMLInputElement>(`[role=dialog] input[name="${name}"]`);
const value = (name: string) => input(name)?.value;
const fill = async (name: string, text: string) => userEvent.fill(await found(() => input(name)), text);
const pick = (name: string) => userEvent.click(page.getByRole("radio", { name, exact: true }));
const suggestions = () => {
  const id = input("title")?.getAttribute("list");
  const list = id ? document.getElementById(id) : null;
  return list ? [...list.querySelectorAll("option")].map((o) => o.value) : [];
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
  test.each<[string, Partial<UnitChoices>]>([
    ["kcal", {}],
    ["kJ", { energy: "kJ" }],
  ])("editing in %s: calories left alone save exactly", async (_, units) => {
    inUnits(units);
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

  test("a picked drink fills an empty amount, saved exactly in fl oz; a typed one stays", async () => {
    inUnits({ volume: "fl oz" });
    const device = await openAdd([drink("Apple juice", 3, 240), drink("Tea", 2, 100)]);
    await pick("Drink");
    await expect.poll(suggestions).toHaveLength(2);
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

  test("a past drink typed before switching to Drink fills its amount", async () => {
    await openAdd([drink("Milk", 3, 240), food("Milk", 2, "half", 100)]);
    await expect.poll(suggestions).toEqual(["Milk"]);
    await fill("title", "Milk");
    await pick("Drink");
    await expect.poll(() => value("volume")).toBe("240");
    // And back: the food's, once it has a portion.
    await pick("Food");
    await pick("Ate half");
    await expect.poll(() => value("energy")).toBe("100");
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
