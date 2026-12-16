import { common, profilePages } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import { TEST_GROUP, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { openProfile, PROFILE_URL, sections, sheetUrl } from "./profileWorld";

// Where the recipient lives: the profile's Location section, and its sheet,
// where a US state fills in its time zone and a zone picked by hand stays.
// Which zone each state has is in the data package's recipientHome.test.ts.

const { edit, location: words } = profilePages.text;
const city = () => page.getByRole("textbox", { name: words.city, exact: true });
const state = () => page.getByRole("textbox", { name: words.state, exact: true });
const zone = () => page.getByRole("combobox", { name: words.timeZone, exact: true });
const save = () => userEvent.click(page.getByRole("button", { name: common.text.actions.save }));
/** The section's lines, by field. */
const lines = (): Record<string, string | undefined> =>
  Object.fromEntries(
    [...document.querySelectorAll<HTMLElement>("main [data-location]")].map(
      (el): [string, string | undefined] => [el.dataset.location ?? "", el.querySelector("dd")?.textContent],
    ),
  );

type Device = Awaited<ReturnType<typeof openProfile>>;
const saves = (device: Device) => device.calls.of("careGroup.saveRecipientHome");

afterEach(() => clearRecentActions());

describe("the Location sheet", () => {
  test("a state's name fills in its zone, and the save sends City, State and zone; Undo puts them back", async () => {
    const device = await openProfile({ role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: edit.location }));
    await userEvent.fill(city(), "Springfield");
    // A zone the browser's own list names another way: it must still be offered and shown.
    await userEvent.fill(state(), "indiana");
    await expect.element(zone()).toHaveValue("America/Indiana/Indianapolis");
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    const saved = { city: "Springfield", state: "indiana", timeZone: "America/Indiana/Indianapolis" };
    expect(saves(device)).toEqual([{ groupId: TEST_GROUP.id, ...saved }]);
    await expect.poll(lines).toEqual(saved);

    await userEvent.click(
      page.getByRole("alertdialog").getByRole("button", { name: common.text.kit.undo, exact: true }),
    );
    await expect
      .poll(() => saves(device).at(-1))
      .toEqual({ groupId: TEST_GROUP.id, city: null, state: null, timeZone: TEST_TIME_ZONE });
  });

  test("a zone picked by hand after the guess is kept when the state is respelled, and saved", async () => {
    const device = await openProfile({ url: sheetUrl("location") });
    await userEvent.fill(state(), "TN");
    await expect.element(zone()).toHaveValue("America/Chicago");
    await userEvent.selectOptions(zone(), "America/New_York");
    await userEvent.fill(city(), "Springfield");
    await userEvent.fill(state(), "Tennessee");
    await expect.element(state()).toHaveValue("Tennessee");
    await expect.element(zone()).toHaveValue("America/New_York");
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(saves(device)).toEqual([
      { groupId: TEST_GROUP.id, city: "Springfield", state: "Tennessee", timeZone: "America/New_York" },
    ]);
  });

  test("a state outside the US, typed letter by letter, leaves the zone as it was, and only the state is sent", async () => {
    const device = await openProfile({ url: sheetUrl("location") });
    // "Al" is Alabama's code on the way.
    await userEvent.type(state(), "Alberta");
    await expect.element(state()).toHaveValue("Alberta");
    await expect.element(zone()).toHaveValue(TEST_TIME_ZONE);
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(saves(device)).toEqual([{ groupId: TEST_GROUP.id, state: "Alberta" }]);
  });
});

test("a viewer sees the Location section with no edit", async () => {
  await openProfile({ role: "viewer" });
  await expect.poll(sections).toContain("location");
  expect(Object.keys(lines())).toEqual(["timeZone"]);
  await expect.element(getByCss('main [data-edit-sheet="location"]')).not.toBeInTheDocument();
});
