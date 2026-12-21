import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { heldLook } from "@caretook/ui/test";
import { found, waitUntil } from "../../../test/found";
import { fx, hoursAgo } from "../../../test/fixtures";
import { openTimeline, rows, rowWith, SAM } from "../../routes/app/groups/timeline/timelineWorld";

// An entry's ⋯ (`EntryMenu`): every action has an icon, and Manage tags
// (for whoever `canTagRecord` allows) comes right after Edit and opens the
// tag picker for that entry.

const MINE = fx.symptom({ name: "Dizzy", occurredAt: hoursAgo(1) });
const SAMS = fx.symptom({ name: "Cough", occurredAt: hoursAgo(2), createdBy: SAM.id });

const items = () => [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
const names = () => items().map((m) => m.textContent?.trim());
const actionsOf = (text: string) =>
  rowWith(text)?.querySelector<HTMLElement>('button[aria-label^="Actions for"]');
const openMenu = async (text: string) => {
  await userEvent.click(await found(() => actionsOf(text)));
  await waitUntil(() => items().length > 0, "the ⋯ menu");
};
/** The row's own name, as its ⋯ says it: "symptom at 9:30 AM". */
const nameOf = (text: string) =>
  actionsOf(text)
    ?.getAttribute("aria-label")
    ?.replace(/^Actions for /, "");
const closeMenu = async () => {
  await userEvent.keyboard("{Escape}");
  await waitUntil(() => !document.querySelector("[role=menu]"), "the menu closed");
};

describe("an entry's ⋯ menu", () => {
  test("a writer's items all have icons, and Manage tags follows Edit and opens the picker", async () => {
    await openTimeline({ role: "caretaker", fixtures: [SAM, MINE, SAMS] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openMenu("Cough");
    expect(names().slice(0, 2)).toEqual(["Edit", "Manage tags"]);
    for (const item of items()) expect(item.querySelector("svg"), item.textContent ?? "").not.toBeNull();
    await userEvent.click(await found(() => items().find((m) => m.textContent?.trim() === "Manage tags")));
    await waitUntil(() => !!document.querySelector("[data-sheet=panel]"), "the tag picker");
    // Both rows are symptoms: the title names this one by its time, not the other's.
    const title = document.querySelector("[data-sheet=panel]")?.textContent;
    expect(title).toContain(`Tags: ${nameOf("Cough")}`);
    expect(nameOf("Cough")).not.toBe(nameOf("Dizzy"));
    expect(title).not.toContain(`Tags: ${nameOf("Dizzy")}`);
  });

  test("a viewer has no Manage tags", async () => {
    await openTimeline({ role: "viewer", fixtures: [SAM, MINE, SAMS] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openMenu("Cough");
    expect(names()).not.toContain("Manage tags");
  });

  test("an Easy helper has it on their own entry only", async () => {
    await openTimeline({ role: "easy_helper", fixtures: [SAM, MINE, SAMS] });
    await waitUntil(() => rows().length === 2, "two rows");
    await openMenu("Cough");
    expect(names()).not.toContain("Manage tags");
    await closeMenu();
    await openMenu("Dizzy");
    expect(names()).toContain("Manage tags");
  });
});

describe("a row's ⋯ before its first press", () => {
  const ITCH = fx.symptom({ name: "Itch", occurredAt: hoursAgo(3) });
  const menu = () => document.querySelector("[role=menu]");
  const focused = () => document.activeElement;
  // React Aria's trigger marks its button `data-rac`; the plain one it stands in for doesn't.
  const built = (text: string) => actionsOf(text)?.hasAttribute("data-rac");

  test("is a plain button that opens on its first click, keeping its name", async () => {
    await openTimeline({ role: "caretaker", fixtures: [SAM, MINE, SAMS] });
    await waitUntil(() => rows().length === 2, "two rows");
    const name = nameOf("Cough");
    expect(menu()).toBeNull();
    expect(built("Cough")).toBe(false);
    expect(built("Dizzy")).toBe(false);
    expect(actionsOf("Cough")?.getAttribute("aria-expanded")).toBe("false");
    await openMenu("Cough");
    expect(built("Cough")).toBe(true);
    expect(built("Dizzy")).toBe(false);
    expect(nameOf("Cough")).toBe(name);
    expect(actionsOf("Cough")?.getAttribute("aria-expanded")).toBe("true");
    await closeMenu();
    expect(focused()).toBe(actionsOf("Cough"));
  });

  test("mounts none of the menu's parts until pressed, then opens with its items by pointer or Space", async () => {
    await openTimeline({ role: "caretaker", fixtures: [SAM, MINE, SAMS] });
    await waitUntil(() => rows().length === 2, "two rows");
    // Copy link's "Link copied" status and its fallback dialog come with the menu.
    const menuParts = (text: string) =>
      rowWith(text)?.querySelectorAll("[data-copy-link] [role=status], [data-copy-link] dialog").length;
    expect(menuParts("Cough")).toBe(0);
    expect(menuParts("Dizzy")).toBe(0);
    await openMenu("Cough");
    const byPointer = names();
    expect(byPointer.slice(0, 2)).toEqual(["Edit", "Manage tags"]);
    expect(byPointer).toContain("Copy link");
    expect(menuParts("Cough")).toBe(2);
    expect(menuParts("Dizzy")).toBe(0);
    await closeMenu();
    (await found(() => actionsOf("Dizzy"))).focus();
    await userEvent.keyboard(" ");
    await waitUntil(() => items().length > 0, "the ⋯ menu by Space");
    await waitUntil(() => focused() === items()[0], "the first item focused by Space");
    expect(names()).toEqual(byPointer);
    expect(menuParts("Dizzy")).toBe(2);
    await closeMenu();
  });

  test("opens from the keyboard with its first item focused (its last on ArrowUp), and Escape returns focus", async () => {
    await openTimeline({ role: "caretaker", fixtures: [SAM, MINE, SAMS, ITCH] });
    await waitUntil(() => rows().length === 3, "three rows");
    for (const [text, key, at] of [
      ["Cough", "{Enter}", "first"],
      ["Dizzy", "{ArrowDown}", "first"],
      ["Itch", "{ArrowUp}", "last"],
    ] as const) {
      expect(built(text), text).toBe(false);
      (await found(() => actionsOf(text))).focus();
      await userEvent.keyboard(key);
      await waitUntil(() => items().length > 0, `the ⋯ menu by ${key}`);
      const want = at === "first" ? items()[0] : items().at(-1);
      await waitUntil(() => focused() === want, `the ${at} item focused by ${key}`);
      await closeMenu();
      expect(focused(), text).toBe(actionsOf(text));
    }
  });
});

describe("an entry held down", () => {
  test("its row looks pressed before anything opens", async () => {
    await openTimeline({ role: "caretaker", fixtures: [SAM, MINE, SAMS] });
    await waitUntil(() => rows().length === 2, "two rows");
    const { rest, held } = await heldLook(
      await found(() => rowWith("Dizzy")?.querySelector("[data-entry-open]")),
    );
    expect(held.backgroundColor).not.toBe(rest.backgroundColor);
  });
});
