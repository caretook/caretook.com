import type { ScannedNutrition } from "@caretook/data/domain";
import type { NutritionDetails } from "@caretook/data/schema";

import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../test/device";
import { found } from "../../../test/found";
import { TEST_GROUP } from "../../../test/fixtures";
import { NutritionLabelCheck } from "./NutritionLabelCheck";

// A made-up cereal's package, checked and saved on a device of its own.

const CEREAL: ScannedNutrition = {
  name: { text: "Oat & Honey Crunch", rows: ["OAT & HONEY", "CRUNCH"] },
  item: "food",
  serving: { text: "2/3 cup (55g)", row: "Serving size 2/3 cup (55g)" },
  servingsPerContainer: 8,
  calories: { amount: 230, row: "Calories 230" },
  nutrients: { protein: { amount: 3.5, row: "Protein 3.5g" } },
  panel: true,
};

const open = async (scanned: ScannedNutrition = CEREAL) => {
  const onSaved = vi.fn();
  const device = await renderWithDevice({
    route: {
      path: "/app/groups/:groupId",
      module: {
        default: () => <NutritionLabelCheck scanned={scanned} onSaved={onSaved} onCancel={vi.fn()} />,
      },
    },
    url: `/app/groups/${TEST_GROUP.id}`,
    role: "caretaker",
  });
  await found(() => at("[data-scan-review]"));
  const saved = async () => {
    const rows = await device.query<{ title: string | null; details: string }>(
      "SELECT title, details FROM timeline_entry WHERE kind = 'nutrition'",
    );
    return rows.map(({ title, details }) => ({ title, details: JSON.parse(details) as NutritionDetails }));
  };
  return { saved, onSaved };
};
const at = (css: string) => document.querySelector<HTMLElement>(css);
const press = async (css: string) => userEvent.click(await found(() => at(css)));
const answer = (key: string, value: string) =>
  press(`[data-scan-ask="${key}"] [data-scan-answer="${value}"]`);
/** Types an answer where the question's box is open, or opens it by Other. */
const type = async (key: string, text: string) => {
  const ask = await found(() => at(`[data-scan-ask="${key}"]`));
  if (!ask.querySelector("input"))
    await userEvent.click(await found(() => ask.querySelector("[data-scan-other]")));
  await userEvent.fill(await found(() => ask.querySelector("input")), text);
  await userEvent.keyboard("{Enter}");
};
const asked = () => at("[data-scan-ask]")?.dataset.scanAsk;
const waiting = () => at("[data-scan-to-check]")?.dataset.scanToCheck;
const line = (key: string) => at(`[data-scan-value="${key}"]`)?.textContent;

describe("a food's check", () => {
  test("the name's box suggests the plain foods the food form does, and no drink", async () => {
    await open();
    await press('[data-scan-ask="name"] [data-scan-other]');
    const box = await found(() => document.querySelector<HTMLInputElement>('[data-scan-ask="name"] input'));
    const offered = () => [...(box.list?.options ?? [])].map(({ value }) => value);
    await expect.poll(offered).toContain("Oatmeal");
    expect(offered()).not.toContain("Coffee");
    // Another name for a listed food is offered to who types it.
    expect(offered()).not.toContain("String cheese");
    await userEvent.fill(box, "string");
    await expect.poll(offered).toContain("String cheese");
  });

  test("what was read surely stands as lines; the amount alone holds the save, and no name is needed", async () => {
    const { saved, onSaved } = await open();
    expect(waiting()).toBe("2");
    expect(line("serving")).toContain("2/3 cup (55g)");
    expect(line("calories")).toContain("230");
    expect(asked()).toBe("name");
    // Save goes to what it waits for, and writes nothing.
    await type("name", "");
    await expect.poll(asked).toBe("had");
    // The card asks it: no mark of doubt stands on the lines read surely.
    expect(at('[data-scan-badge="check"]')).toBeNull();
    expect(at('[data-scan-ask="had"] [data-scan-answer="0.5"]')?.textContent).toContain("115");
    await press("[data-scan-save]");
    expect(await saved()).toEqual([]);
    await answer("had", "0.5");
    await press("[data-scan-save]");
    await expect.poll(() => onSaved.mock.calls.length).toBe(1);
    expect(await saved()).toEqual([
      {
        title: null,
        details: {
          item: "food",
          portion: "all",
          energy: 115,
          nutrients: { protein: 1.75 },
          serving: "2/3 cup (55g)",
          servings: 0.5,
        },
      },
    ]);
  });

  test("calories in doubt are asked over their row, and a line of the table is mended in its place", async () => {
    const { saved } = await open({
      ...CEREAL,
      calories: { amount: 280, row: "Calories 280", doubt: true },
    });
    await answer("name", "Oat & Honey Crunch");
    await expect.poll(asked).toBe("calories");
    expect(at('[data-scan-ask="calories"] [data-scan-strip]')?.textContent).toContain("Calories 280");
    await type("calories", "230");
    await answer("had", "1");
    await press("[data-scan-table-fold]");
    await press('[data-ingredient="protein"] button');
    await found(() => at('[data-ingredient="protein"] [data-scan-ask="protein"]'));
    await type("protein", "8.5");
    await expect.poll(() => at('[data-ingredient="protein"]')?.textContent).toMatch(/8\.5\sg/);
    await press("[data-scan-save]");
    await expect.poll(async () => (await saved()).length).toBe(1);
    expect((await saved())[0]).toMatchObject({
      title: "Oat & Honey Crunch",
      details: { energy: 230, nutrients: { protein: 8.5 } },
    });
  });

  test("a front no list knows offers its own words to tap, and one tap answers", async () => {
    await open({ ...CEREAL, name: { text: "", rows: ["CITRUS TWIST"], guesses: ["Citrus Twist"] } });
    expect(at('[data-scan-ask="name"] input')).toBeNull();
    await answer("name", "Citrus Twist");
    await expect.poll(asked).toBe("had");
  });

  test("the open table has a line only for what was seen, and names the rest under it, each still there to add", async () => {
    await open({ ...CEREAL, insignificant: ["iron"] });
    await press("[data-scan-table-fold]");
    const rest = await found(() => at("[data-scan-not-seen]"));
    expect(document.querySelectorAll("[data-ingredient]")).toHaveLength(1);
    expect(rest.dataset.scanNotSeen).toBe("12");
    expect(rest.textContent).toContain("Calcium");
    expect(rest.textContent).not.toContain("Iron");
    expect(waiting()).toBe("2");
    await page.viewport(320, 640);
    // As on an iPhone, which holds no scroll by itself.
    const scroller = rest.closest<HTMLElement>("[data-scan-scroll]")!;
    scroller.style.overflowAnchor = "none";
    rest.scrollIntoView({ block: "center" });
    const top = rest.getBoundingClientRect().top;
    // Not by the test's own click, which scrolls to what it clicks.
    rest.click();
    await expect.poll(() => rest.ariaExpanded).toBe("true");
    expect(Math.abs(rest.getBoundingClientRect().top - top)).toBeLessThan(2);
    await press('[data-ingredient="calcium"] button');
    await type("calcium", "260");
    await expect.poll(() => at('[data-ingredient="calcium"]')?.textContent).toMatch(/260\smg/);
    expect(at("[data-scan-not-seen]")?.textContent).not.toContain("Calcium");
  });

  test("an amount still being typed is not lost by folding the lines, and is saved", async () => {
    const { saved } = await open();
    await answer("name", "Oat & Honey Crunch");
    await answer("had", "1");
    await press("[data-scan-table-fold]");
    await press("[data-scan-not-seen]");
    await press('[data-ingredient="calcium"] button');
    const ask = await found(() => at('[data-scan-ask="calcium"]'));
    await userEvent.click(await found(() => ask.querySelector("[data-scan-other]")));
    await userEvent.fill(await found(() => ask.querySelector("input")), "260");
    await press("[data-scan-not-seen]");
    await expect.poll(() => at('[data-ingredient="iron"]')).toBeNull();
    await press("[data-scan-save]");
    await expect.poll(async () => (await saved()).length).toBe(1);
    expect(await saved()).toMatchObject([{ details: { nutrients: { protein: 3.5, calcium: 260 } } }]);
  });

  test("a food turned into a drink is asked how much its serving is before it is saved", async () => {
    const { saved } = await open({ ...CEREAL, serving: { text: "1 can", row: "Serving size 1 can" } });
    await answer("name", "Oat & Honey Crunch");
    await answer("had", "1");
    await press('[data-scan-value="item"]');
    await userEvent.selectOptions(await found(() => at('[data-scan-row-field="item"] select')), "drink");
    await press("[data-scan-done]");
    await expect.poll(asked).toBe("volume");
    await type("volume", "355");
    await press("[data-scan-save]");
    await expect.poll(async () => (await saved()).length).toBe(1);
    expect(await saved()).toMatchObject([{ details: { item: "drink", volume: 355 } }]);
  });

  test("a panel of two columns says it wasn't read, and shows no table", async () => {
    await open({
      ...CEREAL,
      serving: null,
      calories: undefined,
      nutrients: {},
      unread: "columns",
    });
    await expect.element(page.getByText(/two columns/)).toBeVisible();
    expect(at("[data-scan-table]")).toBeNull();
    expect(asked()).toBe("name");
  });
});
