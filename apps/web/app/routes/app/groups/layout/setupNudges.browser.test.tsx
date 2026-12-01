import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { frame } from "@caretook/data/i18n";
import { JOT } from "~/components/quick-entry/quickEntryCopy";
import { appUrls } from "~/lib/app-shell/appUrls";
import {
  SETUP_NUDGE_FOLLOW_UP_MS,
  SETUP_NUDGE_INTERVAL_MS,
  SETUP_NUDGE_TIMEOUT,
  type OfferedNudge,
} from "~/lib/app-shell/setupNudges";
import { closeQuickEntry } from "~/lib/assistant/quickEntryOpen";
import { cacheSettings } from "~/lib/app-shell/me";
import { textOf } from "~/lib/i18n/text";
import { renderWithDevice } from "../../../../../test/device";
import { forgetShownNudges } from "./useSetupNudges";
import { fixClock } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { Link } from "react-router";
import { allergy, fx, hoursAgo, TEST_GROUP, TEST_RECIPIENT, TEST_USER } from "../../../../../test/fixtures";

// The setup nudges over the group's pages (the group layout's
// `useSetupNudges`), on the offline test device with a fake clock: the help
// nudge once the setup pages were opened, Don't ask again retiring it
// (pending, offline) and the entry nudge following 30 s later, whose Open
// opens Jot over the page; then the invite nudge, for a creator alone in the group,
// whose Open lands on Members asking for its invite form. The default test
// device (every nudge retired) shows none. The pages under the group are stand-ins; the scheduler's rules are
// its unit test's. A shown nudge goes with its group (switching groups) and
// with its eligibility (a setup page opened, its step done), so its Open never points at a
// page that no longer applies.

const words = textOf(frame);
const NAME = { name: TEST_RECIPIENT.preferredName };

const ROUTES: DeviceRoute[] = [
  { path: "/app/groups/:groupId/timeline", module: { default: () => <p>Timeline page</p> } },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: () => <p>Entry page</p> } },
];
const TIMELINE = appUrls.timeline(TEST_GROUP.id);

/** A second group, Grandpa Lou's, where the user is a caretaker: not its setter, so no setup page or nudge of its own. */
const LOU = { id: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1b02", recipient: "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1c02" };
const louGroup = [
  fx.group({ id: LOU.id, name: "Moreno Family 2" }),
  fx.recipient({ id: LOU.recipient, groupId: LOU.id, name: "Lou Moreno", preferredName: "Grandpa Lou" }),
  fx.member({ userId: TEST_USER.id, groupId: LOU.id, role: "caretaker" }),
];
/** The timeline stand-in with links to another group and to a setup page, as the header and settings give. */
const LINKED_ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: {
      default: () => (
        <>
          <p>Timeline page</p>
          <Link to={appUrls.timeline(LOU.id)}>Grandpa Lou</Link>
          <Link to={appUrls.setup(TEST_GROUP.id, "providers")}>Set up providers</Link>
          <Link to={appUrls.newEntry(TEST_GROUP.id, "note")}>New note</Link>
        </>
      ),
    },
  },
  { path: "/app/groups/:groupId/setup/:step", module: { default: () => <p>Setup page</p> } },
  { path: "/app/groups/:groupId/entries/:entryId", module: { default: () => <p>Entry page</p> } },
];

const MEMBERS_PATH = "/app/groups/:groupId/settings/members";

/** A member who joins after the creator (who stays the group's setter). */
const SAM = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a02";
const joined = [
  fx.user({ id: SAM, name: "Sam Okafor" }),
  fx.member({ userId: SAM, role: "viewer", createdAt: hoursAgo(1) }),
];

/** This device knows the account's settings: the setup pages opened and these nudges retired. */
const knownSettings = (...retired: OfferedNudge[]) => {
  localStorage.setItem(
    `caretook:settings:${TEST_USER.id}`,
    JSON.stringify({ groupSetup: { [TEST_GROUP.id]: { opened: true, retired } } }),
  );
  localStorage.setItem(`caretook:settings:${TEST_USER.id}:known`, "true");
};
const pendingRetired = () =>
  (
    JSON.parse(localStorage.getItem(`caretook:settings-pending:${TEST_USER.id}`) ?? "null") as {
      groupSetup?: Record<string, { retired?: string[] }>;
    } | null
  )?.groupSetup?.[TEST_GROUP.id]?.retired ?? [];
/** A setup nudge (a toast), by which one it is. */
const nudge = (which: OfferedNudge) => getByCss(`[role=alertdialog][data-setup-nudge="${which}"]`);
const anyNudge = () => document.querySelector("[data-setup-nudge]");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
});
afterEach(() => {
  closeQuickEntry();
  vi.restoreAllMocks();
});

describe("the setup nudges", () => {
  test("help shows once opened; Don't ask again retires it, and the entry nudge follows 30 s later", async () => {
    fixClock();
    knownSettings();
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const help = nudge("help");
    await expect.element(help).toBeVisible();
    expect(
      help
        .getByRole("button")
        .elements()
        .map((b) => b.textContent?.trim() || b.ariaLabel),
    ).toEqual(["Open", "Don't ask again", "Dismiss"]);

    await userEvent.click(help.getByRole("button", { name: "Don't ask again" }));
    await expect.element(help).not.toBeInTheDocument();
    await expect.poll(pendingRetired).toEqual(["help"]);
    expect(anyNudge()).toBeNull();

    vi.advanceTimersByTime(SETUP_NUDGE_FOLLOW_UP_MS);
    const entry = nudge("entry");
    await expect.element(entry).toBeVisible();
    await userEvent.click(entry.getByRole("button", { name: "Open" }));
    const sheet = page.getByRole("dialog", { name: JOT, exact: true });
    await expect.element(sheet.getByRole("textbox")).toHaveFocus();
    expect(device.location()).toBe(TIMELINE);
  });

  test("help's Open goes to the first unfinished setup page", async () => {
    knownSettings();
    const device = await renderWithDevice({
      route: [
        ...ROUTES,
        { path: "/app/groups/:groupId/setup/:step", module: { default: () => <p>Setup</p> } },
      ],
      url: TIMELINE,
      noSetupRecord: true,
    });
    const help = nudge("help");
    await userEvent.click(help.getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await expect.element(help).not.toBeInTheDocument();
  });

  test("with help and entry retired, a creator alone in the group gets invite; Open asks for the form", async () => {
    knownSettings("help", "entry");
    const device = await renderWithDevice({
      route: [...ROUTES, { path: MEMBERS_PATH, module: { default: () => <p>Members page</p> } }],
      url: TIMELINE,
      noSetupRecord: true,
    });
    const invite = nudge("invite");
    await userEvent.click(invite.getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.inviteMember(TEST_GROUP.id));
    await expect.element(page.getByText("Members page")).toBeVisible();
    await expect.element(invite).not.toBeInTheDocument();
  });

  const dismiss = async (which: OfferedNudge) => {
    await userEvent.click(nudge(which).getByRole("button", { name: "Dismiss" }));
    await expect.element(nudge(which)).not.toBeInTheDocument();
  };
  /** The nudge last shown for the group, as this device keeps it. */
  const lastKey = `caretook:settings:${TEST_USER.id}:nudge-last:${TEST_GROUP.id}`;

  test("an hour on, the next one shows rather than the last, with entry waiting for the steps", async () => {
    fixClock();
    knownSettings("connect");
    await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    for (const which of ["help", "invite", "contact", "help"] as const) {
      await expect.element(nudge(which)).toBeVisible();
      expect(localStorage.getItem(lastKey)).toBe(which);
      await dismiss(which);
      vi.advanceTimersByTime(SETUP_NUDGE_INTERVAL_MS);
    }
  });

  test("a new session goes on after the last one this device showed", async () => {
    knownSettings("connect");
    localStorage.setItem(lastKey, "invite");
    await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    await expect.element(nudge("contact")).toBeVisible();
  });

  test("with storage refusing writes, the next still follows the last", async () => {
    fixClock();
    knownSettings("connect");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    await expect.element(nudge("help")).toBeVisible();
    await dismiss("help");
    await device.settle();
    vi.advanceTimersByTime(SETUP_NUDGE_INTERVAL_MS);
    await expect.element(nudge("invite")).toBeVisible();
  });

  // The invite nudge would come again an hour on: the joined member's date keeps the creator the setter.
  test.each([true, false])(
    "an hour on, invite comes again only to a creator still alone (%s)",
    async (alone) => {
      fixClock();
      knownSettings("help", "entry", "connect", "contact");
      const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
      const invite = nudge("invite");
      await expect.element(invite).toBeVisible();
      await userEvent.click(invite.getByRole("button", { name: "Dismiss" }));
      await expect.element(invite).not.toBeInTheDocument();

      if (!alone) await device.sync(joined);
      await device.settle();
      vi.advanceTimersByTime(SETUP_NUDGE_INTERVAL_MS);
      if (alone) {
        await expect.element(invite).toBeVisible();
      } else {
        await device.settle();
        expect(anyNudge()).toBeNull();
      }
    },
  );

  test("with storage refusing writes, the session's first nudge shows once, not again and again", async () => {
    knownSettings();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const help = nudge("help");
    await expect.element(help).toBeVisible();
    // A repeat would wait behind it in the queue and show as soon as it goes.
    await userEvent.click(help.getByRole("button", { name: "Dismiss" }));
    await expect.element(help).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("a shown nudge goes when another group opens", async () => {
    knownSettings();
    const device = await renderWithDevice({
      route: LINKED_ROUTES,
      url: TIMELINE,
      noSetupRecord: true,
      fixtures: louGroup,
    });
    const help = nudge("help");
    await expect.element(help).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: "Grandpa Lou" }));
    await expect.poll(device.location).toBe(appUrls.timeline(LOU.id));
    await expect.element(help).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("a shown nudge goes when a setup page opens", async () => {
    knownSettings();
    const device = await renderWithDevice({ route: LINKED_ROUTES, url: TIMELINE, noSetupRecord: true });
    const help = nudge("help");
    await expect.element(help).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: "Set up providers" }));
    await expect.element(page.getByText("Setup page")).toBeVisible();
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, "providers"));
    await expect.element(help).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("a nudge stays 120 s", async () => {
    expect(SETUP_NUDGE_TIMEOUT).toBe(120_000);
    fixClock();
    knownSettings();
    await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const help = nudge("help");
    await expect.element(help).toBeVisible();
    // Off the toast: hovering it holds its time.
    await userEvent.hover(page.getByText("Timeline page"));
    // The toast's time starts at or after the moment the nudge was recorded as shown.
    const shownAt = Number(localStorage.getItem(`caretook:settings:${TEST_USER.id}:nudge-shown`));
    vi.advanceTimersByTime(shownAt + 119_000 - Date.now());
    expect(anyNudge()).not.toBeNull();
    await expect.element(help).toBeVisible();
    expect(document.querySelector("[data-setup-nudge][inert]")).toBeNull();
    vi.advanceTimersByTime(1_000);
    await expect.element(help).not.toBeInTheDocument();
  });

  test.each(["Dismiss", "Don't ask again", "Open"])("%s closes a nudge at once", async (name) => {
    knownSettings("help");
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const entry = nudge("entry");
    await userEvent.click(entry.getByRole("button", { name }));
    await expect.element(entry).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("a page opened inside the group keeps the nudge", async () => {
    knownSettings();
    const device = await renderWithDevice({ route: LINKED_ROUTES, url: TIMELINE, noSetupRecord: true });
    await expect.element(nudge("help")).toBeVisible();
    await userEvent.click(page.getByRole("link", { name: "New note" }));
    await expect.element(page.getByText("Entry page")).toBeVisible();
    await device.settle();
    await expect.element(nudge("help")).toBeVisible();
  });

  test("its step done while it shows, a nudge goes; another step's keeps it", async () => {
    knownSettings("help", "entry");
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const invite = nudge("invite");
    await expect.element(invite).toBeVisible();
    await device.sync(fx.note());
    await device.settle();
    await expect.element(invite).toBeVisible();
    await device.sync(joined);
    await expect.element(invite).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test.each([
    ["providers", []],
    ["profile", [fx.provider()]],
    ["medications", [fx.provider(), allergy()]],
    ["period", [fx.provider(), allergy(), fx.medication()]],
  ] as const)("help names the first unfinished step, %s, and opens it", async (step, fixtures) => {
    knownSettings();
    const device = await renderWithDevice({
      route: LINKED_ROUTES,
      url: TIMELINE,
      noSetupRecord: true,
      fixtures: [...fixtures],
    });
    const help = nudge("help");
    await expect.element(help.getByText(words(`nudge.help.${step}`, NAME), { exact: true })).toBeVisible();
    await userEvent.click(help.getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe(appUrls.setup(TEST_GROUP.id, step));
  });

  test("help goes once the step it names is done, not another", async () => {
    knownSettings();
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const help = nudge("help");
    const named = help.getByText(words("nudge.help.providers", NAME), { exact: true });
    await expect.element(named).toBeVisible();
    await device.sync(fx.medication());
    await device.settle();
    await expect.element(named).toBeVisible();
    await device.sync(fx.provider());
    await expect.element(help).not.toBeInTheDocument();
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("with no recipient, help names the group", async () => {
    knownSettings();
    await renderWithDevice({
      route: ROUTES,
      url: TIMELINE,
      noSetupRecord: true,
      bareDevice: true,
      fixtures: [fx.group(), fx.member({ userId: TEST_USER.id, role: "owner" })],
    });
    const message = words("nudge.help.providers", { name: TEST_GROUP.name });
    await expect.element(nudge("help").getByText(message, { exact: true })).toBeVisible();
  });

  test("invite names whose care it is", async () => {
    knownSettings("help", "entry");
    await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const message = words("nudge.invite", NAME);
    await expect.element(nudge("invite").getByText(message, { exact: true })).toBeVisible();
  });

  test.each([
    ["alone", [], "nudge.contactAlone"],
    ["with others", joined, "nudge.contact"],
  ] as const)("contact %s asks in its own words", async (_, fixtures, key) => {
    knownSettings("help", "entry", "invite", "connect");
    await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true, fixtures: [...fixtures] });
    await expect.element(nudge("contact").getByText(words(key), { exact: true })).toBeVisible();
  });

  test("contact's Open goes to your own contact details, outside the group", async () => {
    knownSettings("help", "entry", "invite", "connect");
    const device = await renderWithDevice({
      route: [
        ...ROUTES,
        { path: MEMBERS_PATH, module: { default: () => <p>Members page</p> } },
        { path: "/app/settings/contact", module: { default: () => <p>Contact page</p> } },
      ],
      url: TIMELINE,
      noSetupRecord: true,
    });
    await userEvent.click(nudge("contact").getByRole("button", { name: "Open" }));
    await expect.poll(device.location).toBe("/app/settings/contact");
    await expect.element(page.getByText("Contact page")).toBeVisible();
    await expect.element(nudge("contact")).not.toBeInTheDocument();
  });

  test.each([true, false, undefined])(
    "offline, with the settings saying you have contact details: %s, contact shows only if not",
    async (hasContactDetails) => {
      knownSettings("help", "entry", "invite", "connect");
      const key = `caretook:settings:${TEST_USER.id}`;
      const kept = JSON.parse(localStorage.getItem(key) ?? "{}") as object;
      localStorage.setItem(key, JSON.stringify({ ...kept, hasContactDetails }));
      const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
      await expect.element(page.getByText("Timeline page")).toBeVisible();
      if (!hasContactDetails) return expect.element(nudge("contact")).toBeVisible();
      await device.settle();
      expect(anyNudge()).toBeNull();
    },
  );

  test("one showing goes once the settings say you have contact details", async () => {
    knownSettings("help", "entry", "invite", "connect");
    await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    await expect.element(nudge("contact")).toBeVisible();
    cacheSettings(TEST_USER.id, { hasContactDetails: true });
    await expect.element(nudge("contact")).not.toBeInTheDocument();
  });

  test("still up at the next hour's slot (the device slept), a nudge is replaced, not doubled", async () => {
    fixClock();
    knownSettings();
    const device = await renderWithDevice({ route: ROUTES, url: TIMELINE, noSetupRecord: true });
    const help = nudge("help");
    await expect.element(help).toBeVisible();
    const shownKey = `caretook:settings:${TEST_USER.id}:nudge-shown`;
    const first = localStorage.getItem(shownKey);
    // The date moves on and no timer runs, as asleep.
    vi.setSystemTime(Date.now() + SETUP_NUDGE_INTERVAL_MS);
    window.dispatchEvent(new Event("focus"));
    await expect.poll(() => localStorage.getItem(shownKey)).not.toBe(first);
    await device.settle();
    await expect.element(help).not.toBeInTheDocument();
    await dismiss("invite");
    await device.settle();
    expect(anyNudge()).toBeNull();
  });

  test("the default test device shows no nudge", async () => {
    knownSettings();
    await renderWithDevice({ route: ROUTES, url: TIMELINE });
    await expect.element(page.getByText("Timeline page")).toBeVisible();
    expect(anyNudge()).toBeNull();
  });
});
