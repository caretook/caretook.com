import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { applyLanguage } from "~/lib/i18n/language";
import { apiCalls } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { PROBE } from "../../../../test/probe";
import { switchSession } from "../settings/account/sessionWorld";
import { DEMO_WAITLIST_TEXT } from "./demoWaitlistText";

// The demo app's header button, Join the waitlist: its dialog names the
// visitor's own address and says plainly whether joining worked; and on a
// phone and a desktop, in Spanish at large text (125%) with the sync badge
// showing, the header still fits on one line.

const EN = DEMO_WAITLIST_TEXT.en;
const header = () => document.querySelector("body header")!;
const dialog = () => document.querySelector<HTMLDialogElement>("dialog[aria-labelledby]");
const open = (api: Record<string, (input: unknown) => unknown> = {}, width = 420) =>
  renderWithDevice({
    route: PROBE,
    url: `/app/groups/${TEST_GROUP.id}/timeline`,
    frame: true,
    width,
    connected: true,
    api,
    fixtures: [fx.note({ text: "Slept well" })],
  });

beforeEach(() => vi.stubEnv("DEMO_BUILD", "true"));
afterEach(async () => {
  vi.unstubAllEnvs();
  localStorage.clear();
  document.documentElement.style.fontSize = "";
  await applyLanguage("en");
});

describe("the demo's Join the waitlist", () => {
  test("names the address; joining says so and the button says it's done", async () => {
    const calls = apiCalls();
    await open(calls.record({ "demo.joinWaitlist": () => ({ joined: true }) }));
    await userEvent.click(page.getByRole("banner").getByRole("button", { name: EN.join }));
    await expect.poll(() => dialog()?.open).toBe(true);
    expect(dialog()?.textContent).toContain(TEST_USER.email);
    await userEvent.click(page.getByRole("button", { name: EN.confirm, exact: true }));
    await expect
      .element(page.getByRole("status").filter({ hasText: TEST_USER.email }))
      .toHaveTextContent(EN.done(TEST_USER.email).join(""));
    expect(calls.of("demo.joinWaitlist")).toHaveLength(1);
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("banner").getByRole("button", { name: EN.joined })).toBeVisible();
  });

  test("a failure says it didn't work, and a second try can join", async () => {
    let answer = { joined: false };
    await open({ "demo.joinWaitlist": () => answer });
    await userEvent.click(page.getByRole("banner").getByRole("button", { name: EN.join }));
    await userEvent.click(page.getByRole("button", { name: EN.confirm, exact: true }));
    const alert = () => dialog()?.querySelector('[role="alert"]')?.textContent;
    await expect.poll(alert).toBe(EN.failed);
    await expect.element(page.getByRole("banner").getByRole("button", { name: EN.join })).toBeInTheDocument();
    answer = { joined: true };
    await userEvent.click(page.getByRole("button", { name: EN.confirm, exact: true }));
    await expect.poll(alert).toBe("");
    await expect
      .poll(() => dialog()?.querySelector("[data-demo-waitlist-done]")?.textContent)
      .toBe(EN.done(TEST_USER.email).join(""));
  });

  test("a session changed in another tab is refused: nothing joined, nothing remembered", async () => {
    const calls = apiCalls();
    await open(calls.record({ "demo.joinWaitlist": () => ({ joined: true }) }));
    await userEvent.click(page.getByRole("banner").getByRole("button", { name: EN.join }));
    const { refused } = switchSession({ answered: 0 });
    await userEvent.click(page.getByRole("button", { name: EN.confirm, exact: true }));
    await expect.poll(() => dialog()?.querySelector('[role="alert"]')?.textContent).toBe(EN.failed);
    // Refused because it named the shown account, so it never reached the other person's session.
    expect(refused).toContain("demo.joinWaitlist");
    expect(calls.of("demo.joinWaitlist")).toHaveLength(0);
    expect(dialog()?.querySelector("[data-demo-waitlist-done]")?.textContent).toBe("");
    expect(localStorage.getItem(`caretook:demo-waitlist:${TEST_USER.id}`)).toBeNull();
  });

  test("off the demo build the header has no such button", async () => {
    // The build's own value: false off the demo.
    vi.unstubAllEnvs();
    await open();
    await expect
      .element(page.getByRole("banner").getByRole("button", { name: /Account menu/ }))
      .toBeVisible();
    expect(header().querySelector("[data-demo-waitlist]")).toBeNull();
  });
});

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
const intersects = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe("the demo's header, phone to desktop", () => {
  for (const width of [320, 390, 640, 1024])
    test(`at ${width}, in Spanish at large text and offline: it fits on one line`, async () => {
      await applyLanguage("es");
      document.documentElement.style.fontSize = "125%";
      const device = await open({}, width);
      const button = page.getByRole("banner").getByRole("button", { name: DEMO_WAITLIST_TEXT.es.join });
      await expect.element(button).toBeVisible();
      device.connect(false);
      const badge = () => header().querySelector('[data-region="status"] [role="status"]:not(.sr-only)');
      await expect.poll(badge).not.toBeNull();
      const viewport = document.documentElement.clientWidth;
      const parts = [
        ["the badge", badge()!],
        ["the waitlist button", button.element()],
        ["search", header().querySelector('[data-region="search"] a')!],
        ["the account menu", header().querySelector('[data-region="user"] button')!],
      ] as const;
      const boxes = parts.map(([name, el]) => [name, el.getBoundingClientRect()] as const);
      const middle = header().getBoundingClientRect();
      for (const [name, r] of boxes) {
        expect(r.left, `${name} on screen`).toBeGreaterThanOrEqual(0);
        expect(r.right, `${name} on screen`).toBeLessThanOrEqual(viewport);
        expect(r.top, `${name} inside the header`).toBeGreaterThanOrEqual(middle.top);
        expect(r.bottom, `${name} inside the header`).toBeLessThanOrEqual(middle.bottom);
      }
      boxes.forEach(([a, first], i) =>
        boxes
          .slice(i + 1)
          .forEach(([b, second]) => expect(intersects(first, second), `${a} and ${b}`).toBe(false)),
      );
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(viewport);
    });
});
