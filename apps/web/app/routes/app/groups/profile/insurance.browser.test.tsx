import { frame, profilePages } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { appUrls } from "~/lib/app-shell/appUrls";
import { clearRecentActions, recentActions } from "~/lib/app-shell/recentActions";
import { refusal } from "../../../../../test/api";
import { TEST_GROUP } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { DETAILS, errorOf, openProfile, PROFILE_URL, rowsFor } from "./profileWorld";

// The Insurance band and a plan's sheet: add, change, remove, and the Undo of
// each. A save sends the whole list, so each is checked against a plan that
// arrived from another device meanwhile: it stays. The list's rules are in
// detailsFormData.test.ts. Every name is made up.

const [MEDICARE, MUTUAL] = DETAILS.insurance as [{ id: string }, { id: string }];
const LATE = {
  id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1f03",
  rank: "other",
  insurer: "Lakeside Health Plan",
  planName: null,
  memberId: "LHP-0042",
  groupNumber: null,
  phone: null,
};
const CALL = "careGroup.updateRecipientDetails";
const planUrl = (id: string) => appUrls.insurancePlan(TEST_GROUP.id, id);

type Device = Awaited<ReturnType<typeof openProfile>>;
const sheet = () => document.querySelector("[role=dialog]");
const field = (name: string) => getByCss(`[role=dialog] [name="${name}"]`);
const rank = (name: string) => page.getByRole("dialog").getByRole("radio", { name });
const save = () => userEvent.click(page.getByRole("dialog").getByRole("button", { name: "Save" }));
const remove = () => userEvent.click(page.getByRole("button", { name: profilePages.text.insurance.remove }));
const undo = () => userEvent.click(page.getByRole("button", { name: "Undo", exact: true }).first());
const band = () =>
  [...document.querySelectorAll<HTMLElement>("main [data-section=insurance] li[data-plan]")].map(
    (li) => `${li.dataset.plan} ${li.querySelector("[data-member-id]")?.textContent?.trim()}`,
  );
/** The server's plans as "rank memberId", primary first. */
const kept = (device: Device) =>
  device.server.details.insurance
    .map((p) => `${String(p.rank)} ${String(p.memberId)}`)
    .sort((a, b) => ["p", "s", "o"].indexOf(a[0]!) - ["p", "s", "o"].indexOf(b[0]!));
const START = ["primary 1EG4-TE5-MK99", "secondary EMH-100200-01"];
const LATE_ROW = "other LHP-0042";

/** Another device changes the plans, and the change syncs here. */
const elsewhere = async (
  device: Device,
  change: (plans: Record<string, unknown>[]) => Record<string, unknown>[],
) => {
  device.server.details.insurance = change(device.server.details.insurance);
  await device.sync(rowsFor(device.server, "caretaker"));
  await device.settle();
};
const closed = async (device: Device) => {
  await expect.poll(device.location).toBe(PROFILE_URL);
  await expect.poll(sheet).toBeNull();
};
const open = (options: Parameters<typeof openProfile>[0] = {}) =>
  openProfile({ role: "caretaker", ...options });

afterEach(() => clearRecentActions());

describe("a plan's sheet", () => {
  test("Add opens an empty plan; without a member ID it's refused there; made Primary it moves the old one, and Undo puts the list back, keeping a plan added elsewhere", async () => {
    const device = await open();
    await userEvent.click(page.getByRole("link", { name: "Add a plan" }));
    await expect.poll(device.location).toBe(appUrls.newInsurancePlan(TEST_GROUP.id));
    await expect.element(rank("Other")).toBeChecked();
    await userEvent.click(rank("Primary"));
    await userEvent.fill(field("insurer"), "Example Dental");
    await save();
    await expect.poll(() => errorOf(field("memberId").query())).toBeTruthy();
    await expect.element(field("memberId")).toHaveFocus();
    expect(device.calls.of(CALL)).toEqual([]);

    await userEvent.fill(field("memberId"), "ED-1");
    await save();
    await closed(device);
    const added = ["primary ED-1", "secondary EMH-100200-01", "other 1EG4-TE5-MK99"];
    await expect.poll(band).toEqual(added);
    expect(device.calls.of(CALL)).toHaveLength(1);

    await elsewhere(device, (plans) => [...plans, LATE]);
    await undo();
    await expect.poll(() => kept(device)).toEqual([...START, LATE_ROW]);
  });

  test("a plan's row opens it; made Primary it swaps with the one that was, keeping a plan added while the sheet was open; Undo swaps them back", async () => {
    const device = await open();
    await userEvent.click(page.getByRole("link", { name: /Example Mutual Health/ }).first());
    await expect.poll(device.location).toBe(planUrl(MUTUAL.id));
    await expect.element(field("memberId")).toHaveValue("EMH-100200-01");
    await elsewhere(device, (plans) => [...plans, LATE]);
    await userEvent.click(rank("Primary"));
    await userEvent.fill(field("planName"), "Plan N");
    await save();
    await closed(device);
    await expect.poll(band).toEqual(["primary EMH-100200-01", "secondary 1EG4-TE5-MK99", LATE_ROW]);

    await undo();
    await expect.poll(() => kept(device)).toEqual([...START, LATE_ROW]);
    expect(device.server.details.insurance.find((p) => p.id === MUTUAL.id)).toEqual(MUTUAL);
  });

  test("Remove takes the plan off at once; Undo brings it back, at the next free rank when its own was taken", async () => {
    const device = await open({ url: planUrl(MEDICARE.id) });
    await remove();
    await closed(device);
    await expect.poll(band).toEqual(["secondary EMH-100200-01"]);
    expect(recentActions(TEST_GROUP.id)[0]?.label).toMatch(/Medicare/);

    await elsewhere(device, (plans) => plans.map((p) => ({ ...p, rank: "primary" })));
    await undo();
    await expect.poll(band).toEqual(["primary EMH-100200-01", "secondary 1EG4-TE5-MK99"]);
  });

  test("Remove after changing a field closes the sheet without asking to discard the change", async () => {
    const device = await open({ url: planUrl(MUTUAL.id) });
    await userEvent.fill(field("planName"), "Plan N");
    await remove();
    await closed(device);
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(kept(device)).toEqual(["primary 1EG4-TE5-MK99"]);
  });

  test("a save the server took but whose sync is slow is kept: the next save starts from it", async () => {
    let device: Device | null = null;
    device = await open({
      // The server keeps it; nothing syncs back.
      api: {
        [CALL]: (input) => {
          device!.server.details = { ...device!.server.details, ...(input as { insurance: [] }) };
          return null;
        },
      },
    });
    for (const [insurer, memberId] of [
      ["Example Dental", "ED-1"],
      ["Example Vision", "EV-1"],
    ] as const) {
      await userEvent.click(page.getByRole("link", { name: "Add a plan" }));
      await userEvent.fill(field("insurer"), insurer);
      await userEvent.fill(field("memberId"), memberId);
      await save();
      // The save waits out its sync first.
      await expect.poll(device.location, { timeout: 10_000 }).toBe(PROFILE_URL);
      await expect.poll(sheet).toBeNull();
    }
    const sent = device.calls.of(CALL) as { insurance: { memberId: string }[] }[];
    expect(sent.at(-1)?.insurance.map((p) => p.memberId)).toEqual([
      "1EG4-TE5-MK99",
      "EMH-100200-01",
      "ED-1",
      "EV-1",
    ]);
  });

  test("an Undo that can't be done says why: six plans by then, or the plan gone", async () => {
    const device = await open({ url: planUrl(MUTUAL.id) });
    await remove();
    await closed(device);
    await elsewhere(device, (plans) => [
      ...plans,
      ...Array.from({ length: 5 }, (_, i) => ({ ...LATE, id: LATE.id.replace(/3$/, String(4 + i)) })),
    ]);
    await undo();
    await expect.element(page.getByText(/6 plans is the most/).last()).toBeVisible();
    expect(device.server.details.insurance).toHaveLength(6);
    expect(device.calls.of(CALL)).toHaveLength(1);
  });

  test("a save that changes nothing offers no Undo", async () => {
    const device = await open({ url: planUrl(MEDICARE.id) });
    await save();
    await closed(device);
    await device.settle();
    expect(recentActions(TEST_GROUP.id)).toEqual([]);
  });

  test.each([
    ["Save", save],
    ["Remove", remove],
  ])("%s on a plan removed elsewhere says it's gone, and nothing is sent", async (_, act) => {
    const device = await open({ url: planUrl(MUTUAL.id) });
    await expect.element(field("insurer")).toHaveValue("Example Mutual Health");
    await elsewhere(device, (plans) => plans.filter((p) => p.id !== MUTUAL.id));
    await act();
    await expect
      .element(page.getByRole("dialog").getByRole("alert"))
      .toHaveTextContent(profilePages.text.insurance.gone);
    expect(device.calls.of(CALL)).toEqual([]);
  });

  test("the edit's Undo after the plan is removed elsewhere fails and leaves the list", async () => {
    const device = await open({ url: planUrl(MUTUAL.id) });
    await userEvent.fill(field("planName"), "Plan N");
    await save();
    await closed(device);
    await elsewhere(device, (plans) => plans.filter((p) => p.id !== MUTUAL.id));
    await undo();
    await expect.element(page.getByText(frame.text.undoFailed).last()).toBeVisible();
    expect(kept(device)).toEqual(["primary 1EG4-TE5-MK99"]);
  });

  test("a refused Remove shows in the sheet, and the plan stays", async () => {
    const device = await open({
      url: planUrl(MUTUAL.id),
      api: { [CALL]: () => refusal("permissions:unauthorized") },
    });
    await remove();
    await expect.element(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    expect(device.location()).toBe(planUrl(MUTUAL.id));
    expect(recentActions(TEST_GROUP.id)).toEqual([]);
  });
});

describe("the band", () => {
  test("offline the plans show, and neither they nor Add open a sheet; the call stays", async () => {
    await open({ connected: false });
    await expect.poll(band).toEqual(START);
    await expect.element(getByCss("main button[data-add-plan]")).toBeDisabled();
    const links = [...document.querySelectorAll("main li[data-plan] a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["tel:5550107300", "tel:5550107310"]);
  });

  test("with six plans Add is off and says why", async () => {
    const device = await open();
    await elsewhere(device, (plans) => [
      ...plans,
      ...Array.from({ length: 4 }, (_, i) => ({ ...LATE, id: LATE.id.replace(/3$/, String(4 + i)) })),
    ]);
    const add = getByCss("main button[data-add-plan]");
    await expect.element(add).toBeDisabled();
    await expect
      .element(add)
      .toHaveAccessibleDescription(profilePages.text.insurance.most.replace("{{limit}}", "6"));
  });
});
