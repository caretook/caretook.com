import { frame } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";

import { renderInRouter } from "../../../test/device";
import { DemoNotice } from "./index";

// The demo build warns on every /app page that nothing entered is kept and
// none of it may be real; no other build shows it.

describe("DemoNotice", () => {
  test("on the demo build: its words in the warning look, announced politely, with no control to dismiss it", async () => {
    const { screen } = await renderInRouter(<DemoNotice appEnv="demo" />);
    await expect.element(screen.getByRole("status")).toHaveTextContent(frame.text.demo.notice);
    expect(screen.getByRole("status").element().matches("[data-demo-notice].alert-warning")).toBe(true);
    expect(document.querySelector("[data-demo-notice] button, [data-demo-notice] a")).toBeNull();
  });

  test.each([["production"], ["staging"], [undefined]])("on a %s build: nothing", async (appEnv) => {
    await renderInRouter(
      <div data-host="">
        <DemoNotice appEnv={appEnv} />
      </div>,
    );
    await expect.poll(() => document.querySelector("[data-host]")).not.toBeNull();
    expect(document.querySelector("[data-host]")?.childElementCount).toBe(0);
  });
});
