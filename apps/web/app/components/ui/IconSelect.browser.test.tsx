import { Bed, House } from "lucide-react";
import { useState } from "react";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { IconSelect } from "./index";

const OPTIONS = [
  { value: "home", label: "Home", icon: House },
  { value: "rehab", label: "Rehab", icon: Bed },
];

function Example({ error }: { error?: string }) {
  const [value, setValue] = useState("");
  return (
    <form>
      <IconSelect
        name="kind"
        label="Kind"
        options={OPTIONS}
        value={value}
        onChange={setValue}
        placeholder="Choose one"
        required
        error={error}
        data-kind=""
      />
    </form>
  );
}

describe("IconSelect", () => {
  test("shows the placeholder, a pick fills the trigger and the hidden input, and the list ticks it", async () => {
    const { screen } = await renderInRouter(<Example />);
    const trigger = screen.getByRole("button", { name: "Kind: Choose one" });
    await expect.element(trigger).toHaveTextContent("Choose one");
    const hidden = () => document.querySelector<HTMLInputElement>('input[type="hidden"][name="kind"]');
    expect(hidden()?.value).toBe("");

    await userEvent.click(trigger);
    const rehab = screen.getByRole("menuitemradio", { name: "Rehab" });
    await expect.element(rehab).not.toBeChecked();
    await userEvent.click(rehab);
    await expect.poll(() => hidden()?.value).toBe("rehab");
    const named = screen.getByRole("button", { name: "Kind: Rehab" });
    await expect.element(named).toHaveTextContent("Rehab");
    await expect.poll(() => document.activeElement).toBe(named.element());

    await userEvent.click(named);
    await expect.element(screen.getByRole("menuitemradio", { name: "Rehab" })).toBeChecked();
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => document.activeElement).toBe(named.element());
  });

  test("an error marks the trigger invalid and describes it; the star marks it required", async () => {
    const { screen } = await renderInRouter(<Example error="Choose where care is." />);
    const trigger = screen.getByRole("button", { name: "Kind: Choose one" });
    await expect.element(trigger).toHaveAttribute("aria-invalid", "true");
    await expect.element(trigger).toHaveAccessibleDescription("Choose where care is.");
    await expect.element(trigger).toHaveAttribute("data-kind");
    expect(document.querySelector("[data-required-mark]")).not.toBeNull();
    trigger.element().focus();
    expect(document.activeElement).toBe(trigger.element());
  });
});
