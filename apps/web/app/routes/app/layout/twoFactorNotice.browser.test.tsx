import type { ApiOutputs } from "~/lib/core/rpc";

import { accountSettings } from "@caretook/data/i18n";
import { Link } from "react-router";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ANNOUNCEMENT_REFETCH_MS } from "~/lib/admin/announcement";
import { appUrls } from "~/lib/app-shell/appUrls";
import { updateSessionUser } from "~/lib/auth/session";
import { formatDate, localTimeZone } from "~/lib/core/format";
import { textOf } from "~/lib/i18n/text";
import { apiCalls, refusal } from "../../../../test/api";
import { renderWithDevice } from "../../../../test/device";
import { TEST_GROUP, TEST_USER } from "../../../../test/fixtures";
import { fixClock } from "../../../../test/found";
import { PROBE } from "../../../../test/probe";

// The /app notice that two-factor sign-in is needed: what each answer of
// `me.twoFactor` shows, when it's asked, and that turning it on hides it. Who
// it applies to is the server's answer (twoFactor.int.test.ts).

type Answer = ApiOutputs["me"]["twoFactor"];

const FROM = "2027-07-01T17:00:00Z";
const GRACE: Answer = { requirement: "grace", requiredFrom: FROM };
const REQUIRED: Answer = { requirement: "required", requiredFrom: "2027-06-01T17:00:00Z" };
const NONE: Answer = { requirement: "none", requiredFrom: FROM };

const ACCOUNT = appUrls.settings("account");
const TIMELINE = `/app/groups/${TEST_GROUP.id}/timeline`;
const ROUTES = [
  PROBE,
  { path: ACCOUNT, module: { default: () => <Link to={TIMELINE}>Back to the timeline</Link> } },
];

const open = async (
  answer: () => Answer | Response,
  user = TEST_USER as typeof TEST_USER & { twoFactorEnabled?: boolean },
) => {
  const calls = apiCalls();
  const device = await renderWithDevice({
    route: ROUTES,
    url: TIMELINE,
    frame: true,
    user,
    api: calls.record({ "me.twoFactor": answer }),
  });
  const asked = () => calls.of("me.twoFactor").length;
  await expect.poll(asked).toBe(1);
  return { device, asked };
};

const notice = () => document.querySelector('[data-region="announcement"] [data-two-factor-notice]');
const shown = () => notice()?.getAttribute("data-two-factor-notice") ?? null;
const t = () => textOf(accountSettings);

/** The browser saying it is back online. */
const online = () => window.dispatchEvent(new Event("online"));

describe("the two-factor notice", () => {
  // Each step starts from a notice that shows, so its absence after is the answer's doing.
  test("grace names the date, required says manager actions wait, none or a failed call shows nothing (coming back online asks again), and turning it on hides it at once", async () => {
    let answer: Answer | Response = GRACE;
    const { asked } = await open(() => answer);
    await expect.poll(shown).toBe("grace");
    const date = formatDate(FROM, "weekdayYear", localTimeZone());
    expect(notice()?.textContent).toContain(date);
    expect(notice()?.textContent).toContain(t()("twoFactor.grace", { date }));

    answer = REQUIRED;
    online();
    await expect.poll(asked).toBe(2);
    await expect.poll(shown).toBe("required");
    expect(notice()?.textContent).toContain(t()("twoFactor.required"));

    answer = NONE;
    online();
    await expect.poll(asked).toBe(3);
    await expect.poll(shown).toBeNull();

    answer = GRACE;
    online();
    await expect.poll(shown).toBe("grace");
    answer = refusal("permissions:unauthenticated");
    online();
    await expect.poll(asked).toBe(5);
    await expect.poll(shown).toBeNull();
    answer = REQUIRED;
    online();
    await expect.poll(shown).toBe("required");

    updateSessionUser({ twoFactorEnabled: true });
    await expect.poll(shown).toBeNull();
  });

  test("the link goes to Account settings; navigation asks at most once a minute", async () => {
    fixClock();
    const { device, asked } = await open(() => REQUIRED);
    const link = page.getByRole("link", { name: t()("twoFactor.open") });
    await expect.element(link).toHaveAttribute("href", ACCOUNT);
    await userEvent.click(link);
    const back = page.getByRole("link", { name: "Back to the timeline" });
    await expect.element(back).toBeVisible();
    expect(device.location()).toBe(ACCOUNT);
    expect(asked()).toBe(1);
    expect(shown()).toBe("required");

    vi.setSystemTime(Date.now() + ANNOUNCEMENT_REFETCH_MS);
    await userEvent.click(back);
    await expect.poll(asked).toBe(2);
  });

  test("on already, it never shows, whatever an old answer says", async () => {
    const { device } = await open(() => REQUIRED, { ...TEST_USER, twoFactorEnabled: true });
    await device.settle();
    expect(shown()).toBeNull();
  });
});
