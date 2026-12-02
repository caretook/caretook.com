import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { errorOf, openProfile, PROFILE_URL, rowsFor, sheetUrl } from "./profileWorld";

// The daily routine in the Basics sheet: its fields start from the device's
// copy, a save sends the routine fields that changed (an emptied one as null)
// and the sheet reopens with them, one another member changed while it was open
// and left alone isn't sent, and text over a field's limit is refused
// on that field. The parsing rules are in basicsFormData.test.ts; the
// routine's lines on the page are recipientDisplay's.

const LIKES = "Crosswords, the radio in the morning, peppermint tea.";
const DISLIKES = "Loud television; being rushed at mealtimes.";
const MEALS = "Small breakfast at 8; soft foods; lunch is the main meal.";

const field = (name: string) => getByCss(`[role=dialog] [name="${name}"]`);
const textbox = (name: string) => page.getByRole("textbox", { name, exact: true });

/** A caretaker's profile with likes and dislikes already filled in, synced from the server. */
const openWithRoutine = async () => {
  const device = await openProfile({ role: "caretaker" });
  Object.assign(device.server.recipient, { likes: LIKES, dislikes: DISLIKES });
  await device.sync(rowsFor(device.server, "caretaker"));
  await device.settle();
  return device;
};

const openSheet = async () => {
  await userEvent.click(page.getByRole("link", { name: "Edit profile" }));
  await expect.element(page.getByRole("dialog", { name: "Edit profile" })).toBeVisible();
};

describe("the daily routine in the Basics sheet", () => {
  test("a caretaker fills meals and clears likes; only those are sent, and the sheet reopens with them", async () => {
    const device = await openWithRoutine();
    await openSheet();
    await expect
      .element(getByCss("[role=dialog] [data-routine-fields] legend"))
      .toHaveTextContent("Daily routine");
    const labels = [...document.querySelectorAll("[role=dialog] [data-routine-fields] textarea")].map((el) =>
      document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim(),
    );
    expect(labels).toEqual(["Meals", "Mobility", "Sleep", "Likes", "Dislikes"]);
    await expect.element(textbox("Likes")).toHaveValue(LIKES);
    await expect.element(textbox("Dislikes")).toHaveValue(DISLIKES);
    await expect.element(textbox("Meals")).toHaveValue("");

    await userEvent.fill(textbox("Meals"), MEALS);
    await userEvent.fill(textbox("Likes"), "");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);
    await expect.poll(() => document.querySelector("[role=dialog]")).toBeNull();

    const [sent] = device.calls.of("careGroup.updateRecipient") as Record<string, unknown>[];
    expect(device.calls.of("careGroup.updateRecipient")).toHaveLength(1);
    expect(sent).toMatchObject({ groupId: TEST_GROUP.id, routineMeals: MEALS, likes: null });
    for (const unchanged of ["routineMobility", "routineSleep", "dislikes"])
      expect(sent).not.toHaveProperty(unchanged);
    expect(device.server.recipient).toMatchObject({ routineMeals: MEALS, likes: null, dislikes: DISLIKES });

    await device.settle();
    await openSheet();
    await expect.poll(device.location).toBe(sheetUrl("basics"));
    await expect.element(textbox("Meals")).toHaveValue(MEALS);
    await expect.element(textbox("Likes")).toHaveValue("");
    await expect.element(textbox("Dislikes")).toHaveValue(DISLIKES);
  });

  test("a routine field another member changed while the sheet was open, left alone, isn't sent back", async () => {
    const device = await openWithRoutine();
    await openSheet();
    await expect.element(textbox("Dislikes")).toHaveValue(DISLIKES);

    const theirs = "Cold rooms; loud television.";
    Object.assign(device.server.recipient, { dislikes: theirs });
    await device.sync(rowsFor(device.server, "caretaker"));
    await device.settle();

    await userEvent.fill(textbox("Meals"), MEALS);
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);

    const [sent] = device.calls.of("careGroup.updateRecipient") as Record<string, unknown>[];
    expect(sent).toMatchObject({ routineMeals: MEALS });
    expect(sent).not.toHaveProperty("dislikes");
    expect(device.server.recipient).toMatchObject({ routineMeals: MEALS, dislikes: theirs, likes: LIKES });
  });

  test("text over a field's limit shows its error, takes focus, and saves nothing", async () => {
    const device = await openProfile({ role: "caretaker", url: sheetUrl("basics") });
    await expect.element(field("routineSleep")).toBeInTheDocument();
    await userEvent.fill(textbox("Sleep"), "x".repeat(501));
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.element(field("routineSleep")).toHaveAttribute("aria-invalid", "true");
    expect(errorOf(field("routineSleep").query())).toBe("Use 500 characters or fewer.");
    await expect.element(field("routineSleep")).toHaveFocus();
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([]);
    expect(device.server.recipient).not.toHaveProperty("routineSleep");
  });
});
