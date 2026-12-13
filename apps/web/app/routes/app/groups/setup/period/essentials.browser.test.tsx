import { beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import * as layout from "../layout/route";
import * as period from "./route";

// The setup flow's care period form asks only the essentials: the kind, a
// label when the kind is Other, the place and a start date. All names are fictional.

const ROUTES = [
  {
    path: "/app/groups/:groupId/setup",
    module: layout,
    children: [{ path: "/app/groups/:groupId/setup/period", module: period }],
  },
];
const URL = `/app/groups/${TEST_GROUP.id}/setup/period`;
const open = () =>
  renderWithDevice({
    route: ROUTES,
    url: URL,
    role: null,
    noSetupRecord: true,
    fixtures: [
      fx.member({
        userId: TEST_USER.id,
        role: "owner",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
    ],
  });
const periodForm = () => document.querySelector<HTMLFormElement>("[data-period-form]");
const kind = (name: string) =>
  found(() => periodForm()?.querySelector<HTMLInputElement>(`input[name="type"][aria-label="${name}"]`));

beforeEach(() => localStorage.clear());

describe("the setup period form's essentials", () => {
  test("Other asks for a label and refuses without one; another kind saves with none, date only, listed above the form", async () => {
    const device = await open();
    await found(periodForm);
    expect(periodForm()?.querySelector('input[name="label"]')).toBeNull();
    expect(periodForm()?.querySelector('input[name="placeDetail"]')).toBeNull();
    expect(periodForm()?.querySelector('input[type="checkbox"][name="dateOnly"]')).toBeNull();

    await userEvent.click(await kind("Other"));
    await userEvent.click(page.getByRole("button", { name: "Save period" }));
    await expect.poll(() => periodForm()?.querySelector('[aria-invalid="true"]')).not.toBeNull();
    expect(await device.query("SELECT id FROM care_period")).toHaveLength(0);

    await userEvent.click(await kind("Hospital"));
    expect(periodForm()?.querySelector('input[name="label"]')).toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Save period" }));
    await expect.poll(() => document.querySelector("[data-setup-added]")).not.toBeNull();
    const [made] = await device.query<{ type: string; label: string | null; date_only: number }>(
      "SELECT type, label, date_only FROM care_period",
    );
    expect(made).toMatchObject({ type: "hospital", label: null, date_only: 1 });
    const order = document
      .querySelector("[data-setup-added]")
      ?.compareDocumentPosition(periodForm() ?? document.body);
    expect(order).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
