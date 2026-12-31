import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { ratio, rgba, surfaceOf, textContrast } from "../test/contrast";
import { found } from "../test/found";
import { renderInRouter } from "../test/render";
import { Button, ToggleField } from "./index";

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
          label="Include titles, places and contacts"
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

    const described = screen.getByRole("switch", { name: "Include titles, places and contacts" });
    await expect.element(described).toHaveAttribute("aria-invalid", "true");
    await expect.element(described).toHaveAccessibleDescription("Shown in your own emails. Couldn't save.");
  });

  test("while its change is saved it keeps its look and the focus, and a tap does nothing", async () => {
    const saves = vi.fn<(on: boolean) => void>();
    // A save that never ends: the first change starts it.
    function Share() {
      const [on, setOn] = useState(false);
      const [busy, setBusy] = useState(false);
      return (
        <>
          <Button variant="primary">Save</Button>
          <ToggleField
            label="Share"
            checked={on}
            busy={busy}
            onChange={(e) => {
              saves(e.target.checked);
              setOn(e.target.checked);
              setBusy(true);
            }}
          />
        </>
      );
    }
    const { screen } = await renderInRouter(<Share />);
    const share = screen.getByRole("switch", { name: "Share" });
    await userEvent.click(share);
    await expect.element(share).toHaveAttribute("aria-disabled", "true");
    await expect.element(share).toHaveFocus();
    const primary = surfaceOf(screen.getByRole("button", { name: "Save" }).element());
    await expect.poll(() => surfaceOf(share.element())).toEqual(primary);
    (share.element() as HTMLInputElement).click();
    expect(saves.mock.calls).toEqual([[true]]);
    await expect.element(share).toBeChecked();
  });
});

const THEMES = ["light", "dark"] as const;
const surface = (el: Element) => surfaceOf(el.parentElement ?? el);
const edge = (el: Element) => rgba(getComputedStyle(el).borderTopColor);

test.each(THEMES)(
  "a switch in %s that can be used shows on and off; only one that can't is pale",
  async (theme) => {
    const set = { onChange: () => undefined };
    await renderInRouter(
      <div className="bg-base-100">
        <Button variant="primary">Save</Button>
        <ToggleField label="On" checked {...set} />
        <ToggleField label="Off" checked={false} {...set} />
        <ToggleField label="On, not now" checked disabled {...set} />
      </div>,
      { theme },
    );
    const primary = surfaceOf(await found(() => document.querySelector("button")));
    const [on, off, unusable] = document.querySelectorAll('[role="switch"]');
    if (!on || !off || !unusable) throw new Error("no switches");
    // The colours fade in.
    await expect.poll(() => surfaceOf(on)).toEqual(primary);
    expect(surfaceOf(off)).not.toEqual(primary);
    await expect.poll(() => ratio(edge(off), surface(off))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(edge(on), surface(on))).toBeGreaterThanOrEqual(3);
    // Its knob, drawn in its own text colour.
    await expect.poll(() => textContrast(on)).toBeGreaterThanOrEqual(3);
    expect(surfaceOf(unusable)).not.toEqual(primary);
  },
);
