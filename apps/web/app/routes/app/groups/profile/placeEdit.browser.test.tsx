import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { openProfile, PROFILE_URL } from "./profileWorld";

// The recipient's place ("City, State") in the Basics sheet: directly above
// the time zone line, it starts from the device's copy, saves through
// `careGroup.updateRecipient`, and an emptied one is sent as null. The
// parsing rules are in basicsFormData.test.ts.

const textbox = () => page.getByRole("textbox", { name: "City, State", exact: true });

const openSheet = async () => {
  await userEvent.click(page.getByRole("link", { name: "Edit profile" }));
  await expect.element(page.getByRole("dialog", { name: "Edit profile" })).toBeVisible();
};

describe("the place in the Basics sheet", () => {
  test("sits directly above the time zone; a caretaker saves it, it reopens with it, and clearing it sends null", async () => {
    const device = await openProfile({ role: "caretaker" });
    await openSheet();
    const line = (await getByCss("[role=dialog] [data-time-zone-line]").findElement()) as HTMLElement;
    const input = (await textbox().findElement()) as HTMLInputElement;
    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        "[role=dialog] form input:not([type=hidden]), [role=dialog] form select, [role=dialog] form textarea, [role=dialog] [data-time-zone-line]",
      ),
    ];
    expect(controls[controls.indexOf(line) - 1]).toBe(input);
    expect(input.value).toBe("");

    await userEvent.fill(textbox(), "Springfield, OR");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(device.calls.of("careGroup.updateRecipient")).toEqual([
      expect.objectContaining({ groupId: TEST_GROUP.id, place: "Springfield, OR" }),
    ]);
    expect(device.server.recipient).toMatchObject({ place: "Springfield, OR" });

    await device.settle();
    await openSheet();
    await expect.element(textbox()).toHaveValue("Springfield, OR");
    await userEvent.fill(textbox(), " ");
    await userEvent.click(page.getByRole("button", { name: "Save" }));
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(device.calls.of("careGroup.updateRecipient").at(-1)).toMatchObject({ place: null });
  });
});
