import { common, profilePages } from "@caretook/data/i18n";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { clearRecentActions } from "~/lib/app-shell/recentActions";
import {
  recipientHome,
  recipientHomeAddress,
  TEST_GROUP,
  TEST_TIME_ZONE,
} from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { ADDRESS_ID, HOME_ID, openProfile, PROFILE_URL, rowsFor, sections, sheetUrl } from "./profileWorld";

// Where the recipient lives: the profile's Location section, and its sheet,
// where a US state fills in its time zone and a zone picked by hand stays, and
// the street and ZIP, which only writers see.
// Which zone each state has is in the data package's recipientHome.test.ts.

const { edit, location: words } = profilePages.text;
const street = () => page.getByRole("textbox", { name: words.street, exact: true });
const zip = () => page.getByRole("textbox", { name: words.zip, exact: true });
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

const addressLink = () =>
  document.querySelector<HTMLAnchorElement>('main [data-location="address"] a[data-action="map"]');
/** The address the section's map link opens. */
const mapped = () => addressLink() && new URL(addressLink()?.href ?? "").searchParams.get("query");
const undo = () =>
  userEvent.click(
    page.getByRole("alertdialog").getByRole("button", { name: common.text.kit.undo, exact: true }),
  );

type Device = Awaited<ReturnType<typeof openProfile>>;
const saves = (device: Device) => device.calls.of("careGroup.saveRecipientHome");

afterEach(() => clearRecentActions());

describe("the Location sheet", () => {
  test("State and ZIP share one row", async () => {
    await openProfile({ role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: edit.location }));
    const row = await found(() => document.querySelector("[data-location-form] [data-state-zip]"));
    expect(row.contains(state().element()) && row.contains(zip().element())).toBe(true);
  });

  test("a state's name fills in its zone, and one save sends the whole location; one Undo puts it back", async () => {
    const device = await openProfile({ role: "caretaker" });
    await userEvent.click(page.getByRole("link", { name: edit.location }));
    await userEvent.fill(street(), "1428 Elm Street\nRoom 12");
    await userEvent.fill(city(), "Springfield");
    await userEvent.fill(zip(), "97477");
    // A zone the browser's own list names another way: it must still be offered and shown.
    await userEvent.fill(state(), "indiana");
    await expect.element(zone()).toHaveValue("America/Indiana/Indianapolis");
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(saves(device)).toEqual([
      {
        groupId: TEST_GROUP.id,
        street: "1428 Elm Street\nRoom 12",
        city: "Springfield",
        state: "indiana",
        zip: "97477",
        timeZone: "America/Indiana/Indianapolis",
      },
    ]);
    const whole = "1428 Elm Street, Room 12, Springfield, indiana 97477";
    await expect.poll(mapped).toBe(whole);
    expect(addressLink()?.textContent).toContain(whole);
    // The one Address line stands in for City and State.
    expect(Object.keys(lines())).toEqual(["address", "timeZone"]);

    await undo();
    await expect
      .poll(() => saves(device).at(-1))
      .toEqual({
        groupId: TEST_GROUP.id,
        street: null,
        city: null,
        state: null,
        zip: null,
        timeZone: TEST_TIME_ZONE,
      });
  });

  test("a save that changes only the street sends only the street, and so does its Undo", async () => {
    const device = await openProfile({ role: "caretaker" });
    device.server.home = { id: HOME_ID, city: "Springfield", state: "OR" };
    device.server.address = { id: ADDRESS_ID, street: "1428 Elm Street\nRoom 12", zip: "97477" };
    await device.sync(rowsFor(device.server, "caretaker"));
    await userEvent.click(page.getByRole("link", { name: edit.location }));
    await expect.element(street()).toHaveValue("1428 Elm Street\nRoom 12");
    await userEvent.fill(street(), "22 Birch Road");
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(saves(device)).toEqual([{ groupId: TEST_GROUP.id, street: "22 Birch Road" }]);
    await expect.poll(mapped).toBe("22 Birch Road, Springfield, OR 97477");
    await undo();
    await expect
      .poll(() => saves(device).at(-1))
      .toEqual({ groupId: TEST_GROUP.id, street: "1428 Elm Street\nRoom 12" });
  });

  test("a state outside the US, typed letter by letter, leaves the zone as it was, and only the state is sent; a zone picked by hand after the guess is kept when the state is respelled, and saved", async () => {
    const device = await openProfile({ url: sheetUrl("location") });
    // "Al" is Alabama's code on the way.
    await userEvent.type(state(), "Alberta");
    await expect.element(state()).toHaveValue("Alberta");
    await expect.element(zone()).toHaveValue(TEST_TIME_ZONE);
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(saves(device)).toEqual([{ groupId: TEST_GROUP.id, state: "Alberta" }]);

    // Then a zone picked by hand after the guess.
    await userEvent.click(page.getByRole("link", { name: edit.location }));
    await userEvent.fill(state(), "TN");
    await expect.element(zone()).toHaveValue("America/Chicago");
    await userEvent.selectOptions(zone(), "America/New_York");
    await userEvent.fill(city(), "Springfield");
    await userEvent.fill(state(), "Tennessee");
    await expect.element(state()).toHaveValue("Tennessee");
    await expect.element(zone()).toHaveValue("America/New_York");
    await save();
    await expect.poll(device.location).toBe(PROFILE_URL);
    expect(saves(device).at(-1)).toEqual({
      groupId: TEST_GROUP.id,
      city: "Springfield",
      state: "Tennessee",
      timeZone: "America/New_York",
    });
  });
});

test("a viewer sees City and State with no street and no edit, even while the address row is still on the device", async () => {
  // As just after a writer is demoted: the role has synced, the writers' rows haven't left yet.
  await openProfile({
    role: "viewer",
    fixtures: [recipientHome({ id: HOME_ID }), recipientHomeAddress({ homeId: HOME_ID })],
  });
  await expect.poll(sections).toContain("location");
  expect(Object.keys(lines())).toEqual(["city", "state", "timeZone"]);
  await expect.element(getByCss('main [data-edit-sheet="location"]')).not.toBeInTheDocument();
});
