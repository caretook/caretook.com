import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { cleanup } from "vitest-browser-react";
import { frame } from "@caretook/data/i18n";
import { SETUP_NUDGE_TIMEOUT } from "~/lib/app-shell/setupNudges";
import { applyLanguage } from "~/lib/i18n/language";
import { textOf } from "~/lib/i18n/text";
import { keepJoinedInApp, keepTickedAtStart } from "~/lib/marketing/demoWaitlistRecord";
import { renderWithDevice } from "../../../../test/device";
import { fx, hoursAgo, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { fixClock } from "../../../../test/found";
import { getByCss } from "../../../../test/locators";
import { PROBE } from "../../../../test/probe";
import { forgetShownNudges } from "../groups/layout/useSetupNudges";
import { EARLIER_OWNER } from "../groups/timeline/timelineWorld";
import { DEMO_WAITLIST_TEXT } from "./demoWaitlistText";
import { IDLE_AFTER_MS, NUDGE_AFTER_MS } from "./useDemoWaitlistNudge";

// The demo's Join the waitlist nudge, on a fake clock: it comes after ten
// minutes of use (idle and hidden time don't count, a reload doesn't start
// over), waits for the Jot nudge, a sheet or a dialog to go, opens the header
// button's dialog, and shows once, never to someone who joined.

const EN = DEMO_WAITLIST_TEXT.en;
const MINUTE = 60_000;
const nudge = () => getByCss("[role=alertdialog][data-demo-waitlist-nudge]");
const up = () => document.querySelector("[data-demo-waitlist-nudge]:not([data-exiting])");
const dialog = () => document.querySelector<HTMLDialogElement>("dialog[open]");

const open = (options: Partial<Parameters<typeof renderWithDevice>[0]> = {}) =>
  renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    connected: true,
    fixtures: [fx.note({ text: "Slept well" })],
    ...options,
  });

const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
/** Use the app for `ms`: a key every half minute. */
const use = (ms: number) => {
  for (let left = ms; left > 0; left -= 30_000) {
    press();
    vi.advanceTimersByTime(Math.min(left, 30_000));
  }
};
const reload = async () => {
  await cleanup();
  return open();
};

beforeEach(() => {
  vi.stubEnv("DEMO_BUILD", "true");
  localStorage.clear();
  sessionStorage.clear();
  forgetShownNudges();
  fixClock();
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  localStorage.clear();
  await applyLanguage("en");
});

describe("the demo's waitlist nudge", () => {
  test("comes after ten minutes of use, not before; its button opens the header's dialog, and it's gone for good", async () => {
    expect(NUDGE_AFTER_MS).toBe(10 * MINUTE);
    await open({ api: { "demo.joinWaitlist": () => ({ joined: true }) } });
    use(9 * MINUTE);
    expect(up()).toBeNull();
    use(MINUTE + 2_000);
    await expect.element(nudge().getByText(EN.nudge, { exact: true })).toBeVisible();
    await userEvent.click(nudge().getByRole("button", { name: EN.join }));
    await expect.poll(() => dialog()?.textContent).toContain(TEST_USER.email);
    await expect.element(nudge()).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: EN.confirm, exact: true }));
    await expect
      .element(getByCss("[data-demo-waitlist-done]"))
      .toHaveTextContent(EN.done(TEST_USER.email).join(""));
    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.element(page.getByRole("banner").getByRole("button", { name: EN.joined })).toBeVisible();
    use(2 * NUDGE_AFTER_MS);
    expect(up()).toBeNull();
  });

  test("a minute of nothing pauses the count, and hidden time never counts", async () => {
    await open();
    use(5 * MINUTE);
    // Left open: only the pause's own minute, after the last key, counts (half of it has).
    vi.advanceTimersByTime(60 * MINUTE);
    const visible = vi.spyOn(document, "visibilityState", "get");
    press();
    visible.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    use(60 * MINUTE);
    visible.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(60 * MINUTE);
    expect(IDLE_AFTER_MS).toBe(MINUTE);
    use(4 * MINUTE);
    expect(up()).toBeNull();
    use(MINUTE);
    await expect.element(nudge()).toBeVisible();
  });

  test("the count goes on after a reload", async () => {
    await open();
    use(6 * MINUTE);
    await reload();
    use(3 * MINUTE);
    expect(up()).toBeNull();
    use(MINUTE + 2_000);
    await expect.element(nudge()).toBeVisible();
  });

  const pressOn = async (name: string) => {
    await userEvent.click(nudge().getByRole("button", { name }));
  };
  const runOut = async () => {
    // Off the toast: hovering it holds its time.
    await userEvent.hover(page.getByRole("heading", { level: 1 }));
    vi.advanceTimersByTime(SETUP_NUDGE_TIMEOUT);
  };
  test.each([
    ["Don't ask again", () => pressOn("Don't ask again")],
    ["Dismiss", () => pressOn("Dismiss")],
    ["its time running out", runOut],
  ] as const)("shows once: after %s it never comes back, a reload later too", async (_, close) => {
    await open();
    use(NUDGE_AFTER_MS + 2_000);
    await expect.element(nudge()).toBeVisible();
    await close();
    await expect.element(nudge()).not.toBeInTheDocument();
    use(2 * NUDGE_AFTER_MS);
    expect(up()).toBeNull();
    await reload();
    use(2 * NUDGE_AFTER_MS);
    expect(up()).toBeNull();
  });

  test.each([
    ["joined from the app", () => keepJoinedInApp(TEST_USER.id)],
    ["ticked the start page's box", keepTickedAtStart],
  ])("never for someone who %s", async (_, join) => {
    join();
    await open();
    use(2 * NUDGE_AFTER_MS);
    expect(up()).toBeNull();
  });

  test("waits for a sheet to close, and one opened over it sends it back to wait", async () => {
    await open();
    const sheet = page.getByRole("dialog", { name: "Probe sheet" });
    const openSheet = async () => {
      await userEvent.click(page.getByRole("button", { name: "Probe actions" }));
      await userEvent.click(page.getByRole("menuitem", { name: "Open the sheet" }));
      await expect.element(sheet).toBeVisible();
    };
    const closeSheet = async () => {
      await userEvent.keyboard("{Escape}");
      await expect.element(sheet).not.toBeInTheDocument();
    };
    await openSheet();
    use(NUDGE_AFTER_MS + MINUTE);
    expect(up()).toBeNull();
    await closeSheet();
    use(2_000);
    await expect.element(nudge()).toBeVisible();
    await openSheet();
    use(2_000);
    await expect.element(nudge()).not.toBeInTheDocument();
    await closeSheet();
    use(2_000);
    await expect.element(nudge()).toBeVisible();
  });

  test("the header button, pressed while it's up, ends it", async () => {
    await open();
    use(NUDGE_AFTER_MS + 2_000);
    await expect.element(nudge()).toBeVisible();
    await userEvent.click(page.getByRole("banner").getByRole("button", { name: EN.join }));
    await expect.element(nudge()).not.toBeInTheDocument();
    await expect.poll(dialog).not.toBeNull();
    await userEvent.click(page.getByRole("button", { name: "Cancel", exact: true }));
    use(NUDGE_AFTER_MS);
    expect(up()).toBeNull();
  });

  test("waits for the Jot nudge to go", async () => {
    vi.stubEnv("APP_ENV", "demo");
    const settings = `caretook:settings:${TEST_USER.id}`;
    localStorage.setItem(settings, JSON.stringify({ groupSetup: { [TEST_GROUP.id]: { opened: true } } }));
    localStorage.setItem(`${settings}:known`, "true");
    // Nine and a half minutes from an earlier visit.
    localStorage.setItem(`caretook:demo-waitlist-nudge:${TEST_USER.id}`, String(9.5 * MINUTE));
    await open({
      role: null,
      noSetupRecord: true,
      fixtures: [
        EARLIER_OWNER,
        fx.member({ userId: TEST_USER.id, role: "caretaker", createdAt: hoursAgo(1) }),
      ],
    });
    const jot = getByCss('[role=alertdialog][data-setup-nudge="entry"]');
    await expect.element(jot).toBeVisible();
    use(MINUTE);
    await expect.element(jot).toBeVisible();
    expect(up()).toBeNull();
    await userEvent.click(jot.getByRole("button", { name: "Dismiss" }));
    await expect.element(jot).not.toBeInTheDocument();
    use(2_000);
    await expect.element(nudge()).toBeVisible();
  });

  test("off the demo build there is none", async () => {
    vi.unstubAllEnvs();
    await open();
    use(2 * NUDGE_AFTER_MS);
    expect(up()).toBeNull();
  });

  for (const width of [320, 390, 1280])
    test(`at ${width}, in Spanish: it fits, its buttons in reach`, async () => {
      await applyLanguage("es");
      await open({ width });
      use(NUDGE_AFTER_MS + 2_000);
      const words = DEMO_WAITLIST_TEXT.es;
      await expect.element(nudge().getByText(words.nudge, { exact: true })).toBeVisible();
      const box = nudge().element().getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      for (const name of [words.join, textOf(frame)("nudge.never")]) {
        const button = nudge().getByRole("button", { name });
        await expect.element(button).toBeVisible();
        const r = button.element().getBoundingClientRect();
        expect(r.left).toBeGreaterThanOrEqual(box.left);
        expect(r.right).toBeLessThanOrEqual(box.right);
      }
    });
});
