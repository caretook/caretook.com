import { useState } from "react";
import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { TickBox } from "./TickBox";

describe("TickBox", () => {
  test("the logo's mark shows once ticked and draws in only on a tick, never on mount", async () => {
    function Example() {
      const [done, setDone] = useState(false);
      return (
        <>
          <TickBox aria-label="Open" checked={done} onChange={(e) => setDone(e.currentTarget.checked)} />
          <TickBox aria-label="Already done" checked readOnly />
        </>
      );
    }
    const { screen } = await renderInRouter(<Example />);
    const boxes = [...document.querySelectorAll<HTMLElement>("[data-tick-box]")];
    const [open, already] = boxes;

    // Done on mount: the mark, still.
    expect(already?.querySelector("[data-tick-mark]")).not.toBeNull();
    expect(already?.hasAttribute("data-drawing")).toBe(false);

    // Open: no mark; ticked, it draws in; reopened, it's gone.
    expect(open?.querySelector("[data-tick-mark]")).toBeNull();
    const tick = screen.getByRole("checkbox", { name: "Open" });
    await userEvent.click(tick);
    await expect.element(tick).toBeChecked();
    expect(open?.querySelector("[data-tick-mark]")).not.toBeNull();
    expect(open?.hasAttribute("data-drawing")).toBe(true);
    await userEvent.click(tick);
    await expect.element(tick).not.toBeChecked();
    expect(open?.querySelector("[data-tick-mark]")).toBeNull();
    expect(open?.hasAttribute("data-drawing")).toBe(false);
  });
});
