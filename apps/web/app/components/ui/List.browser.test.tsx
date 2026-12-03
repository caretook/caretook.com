import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { Button, List, ListRow } from "./index";

describe("List", () => {
  test("is a list of its rows, with their data hooks; a row with `to` is one link, its trailing control still clickable", async () => {
    const onClick = vi.fn();
    const { screen, location } = await renderInRouter(
      <>
        <List label="Devices" data-devices="">
          <ListRow data-device="a">Laptop</ListRow>
          <ListRow data-device="b" trailing={<Button size="sm">Sign out</Button>}>
            Phone
          </ListRow>
        </List>
        <List label="Providers">
          <ListRow
            to="/providers/1"
            trailing={
              <Button size="sm" onClick={onClick}>
                Call
              </Button>
            }
          >
            <span>Dr. Lena Ortiz</span>
            <span className="block text-sm">Cardiology</span>
          </ListRow>
        </List>
      </>,
    );
    const list = screen.getByRole("list", { name: "Devices" });
    await expect.element(list).toBeVisible();
    expect(list.element().hasAttribute("data-devices")).toBe(true);
    expect(list.getByRole("listitem").elements()).toHaveLength(2);
    expect(document.querySelectorAll("[data-device]")).toHaveLength(2);

    await expect.element(screen.getByRole("link", { name: /Dr\. Lena Ortiz/ })).toBeVisible();
    expect(screen.getByRole("link").elements()).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Call" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(location()).toBe("/");

    await userEvent.click(screen.getByText("Cardiology"));
    await expect.poll(location).toBe("/providers/1");
  });
});
