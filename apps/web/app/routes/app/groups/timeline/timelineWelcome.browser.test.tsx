import type { Fixtures, GroupRole } from "../../../../../test/fixtures";

import { beforeEach, describe, expect, test } from "vitest";
import { page } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fx, TEST_USER } from "../../../../../test/fixtures";
import { timelineWelcome } from "~/lib/app-shell/gettingStarted";
import * as timeline from "./route";
import { chooseEasyMode, EARLIER_OWNER, invitedHere, TIMELINE_URL } from "./timelineWorld";

// The Timeline has no welcome or setup card: not for the member who set the
// group up, nor for an invited one of any role, in the full or the easy view.
// Their pages are setup/ and welcome/.

const ROUTE = { path: "/app/groups/:groupId/timeline", module: timeline };
const open = (fixtures: Fixtures) =>
  renderWithDevice({ route: ROUTE, url: TIMELINE_URL, role: null, fixtures });
const easyView = () => document.querySelector("[data-easy-timeline]");
/** The group's only member, its owner: the one who set it up. */
const SETTER = fx.member({ userId: TEST_USER.id, role: "owner" });
// The route never reads the role for a card; an invited viewer stands for them.
const REGULAR = ["viewer"] as const;
const EASY = ["easy_helper", "easy_viewer"] as const;

/** Opens the timeline, waits for all it reads, and expects neither card. */
const expectNoCard = async (fixtures: Fixtures, { role, easy }: { role: GroupRole; easy: boolean }) => {
  const device = await open(fixtures);
  await expect.element(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect.poll(() => document.querySelector("[data-day-header], [data-empty]")).not.toBeNull();
  await device.settle();
  expect(!!easyView()).toBe(easy);
  const text = document.body.textContent;
  expect(text).not.toContain(timelineWelcome({ role, setsUp: false }));
  expect(page.getByRole("heading", { name: /welcome/i }).query()).toBeNull();
  expect(page.getByRole("button", { name: /dismiss/i }).query()).toBeNull();
  expect(
    document.querySelector("[data-welcome-card], [data-welcome-text], [data-setup-card], [data-setup-step]"),
  ).toBeNull();
};

beforeEach(() => localStorage.clear());

describe("no welcome or setup card on the full timeline", () => {
  test("for the setter", () => expectNoCard([SETTER], { role: "owner", easy: false }));

  test.each(REGULAR)("for an invited %s", (role) =>
    expectNoCard([EARLIER_OWNER, invitedHere(role)], { role, easy: false }),
  );
});

describe("no welcome or setup card on the easy timeline", () => {
  test("for the setter", () => {
    chooseEasyMode();
    return expectNoCard([SETTER], { role: "owner", easy: true });
  });

  test.each(REGULAR)("for an invited %s in Easy mode", (role) => {
    chooseEasyMode();
    return expectNoCard([EARLIER_OWNER, invitedHere(role)], { role, easy: true });
  });

  test.each(EASY)("for an invited %s", (role) =>
    expectNoCard([EARLIER_OWNER, invitedHere(role)], { role, easy: true }),
  );
});
