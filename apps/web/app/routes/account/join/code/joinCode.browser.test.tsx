import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import * as code from "./route";

// `/join`: a box for an access code that opens that code's own page. It asks
// nothing of the server; /join/:code checks the code.

const ROUTES = [
  { path: "/join", module: code },
  { path: "/join/:code", module: { default: () => <main data-code-page="" /> } },
];

const open = () => renderWithDevice({ route: ROUTES, url: "/join", role: null, api: {} });
const box = () => page.getByRole("textbox");
const submit = () => userEvent.click(page.getByRole("button", { name: "Continue" }));

describe("/join", () => {
  test("a typed code opens that code's page, spaces around it dropped", async () => {
    const device = await open();
    await userEvent.fill(box(), "  CARE-DEMO-0001 ");
    await submit();
    await expect.poll(() => document.querySelector("[data-code-page]")).not.toBeNull();
    expect(device.location()).toBe("/join/CARE-DEMO-0001");
  });

  test("a code of only spaces stays on the page and says so", async () => {
    const device = await open();
    await userEvent.fill(box(), "   ");
    await submit();
    await expect.element(page.getByRole("alert")).toBeVisible();
    expect(device.location()).toBe("/join");
  });

  test("the server never sends the form: it would POST to no action before hydration", () => {
    expect(code).toHaveProperty("clientLoader");
    expect(code).not.toHaveProperty("loader");
    expect(code).not.toHaveProperty("action");
  });
});
