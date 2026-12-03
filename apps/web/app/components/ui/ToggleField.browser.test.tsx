import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { ToggleField } from "./index";

describe("ToggleField", () => {
  test("is a native checkbox with the switch role; its label toggles it; help and error are its description", async () => {
    const onChange = vi.fn<(on: boolean) => void>();
    const { screen } = await renderInRouter(
      <>
        <ToggleField label="Email me reminders" data-reminders-on="" />
        <ToggleField
          label="Allow members to connect assistants"
          onChange={(e) => onChange(e.target.checked)}
        />
        <ToggleField
          label="Include titles, places and providers"
          help="Shown in your own emails."
          error="Couldn't save."
        />
      </>,
    );
    const first = screen.getByRole("switch", { name: "Email me reminders" });
    await expect.element(first).toBeVisible();
    const input = first.element() as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.type).toBe("checkbox");
    expect(input.hasAttribute("data-reminders-on")).toBe(true);

    const toggle = screen.getByRole("switch", { name: "Allow members to connect assistants" });
    await userEvent.click(screen.getByText("Allow members to connect assistants"));
    await expect.element(toggle).toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith(true);

    const described = screen.getByRole("switch", { name: "Include titles, places and providers" });
    await expect.element(described).toHaveAttribute("aria-invalid", "true");
    await expect.element(described).toHaveAccessibleDescription("Shown in your own emails. Couldn't save.");
  });
});
