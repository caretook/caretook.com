import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../../../test/device";
import { localTimeZone } from "../../../lib/core/format";
import { applyLanguage } from "../../../lib/i18n/language";
import { DateTimeField } from "./index";

/** A zone that isn't this device's. */
const ELSEWHERE = localTimeZone() === "Asia/Tokyo" ? "Europe/London" : "Asia/Tokyo";
const WHEN = "2026-11-18T19:05:00.000Z";

const part = (type: string) => document.querySelector<HTMLElement>(`[data-type="${type}"]`);
/** What the field's segments read as, in order. */
const shown = () =>
  document.querySelector("[data-type=month]")!.parentElement!.textContent.replace(/[\u2066-\u2069]/g, "");

afterEach(() => applyLanguage("en"));

describe.each(["en", "es"] as const)("DateTimeField in %s", (language) => {
  test("a gap, not a comma, between the date and the time", async () => {
    await applyLanguage(language);
    await renderInRouter(<DateTimeField label="When" defaultValue={WHEN} />);
    await expect.poll(() => part("minute")).not.toBeNull();
    expect(shown()).not.toContain(",");
    // The date and the time stay apart, and "/" and ":" stay.
    expect(shown()).toMatch(/\d\/\d+\/2026\s{2}\d+:05/);
  });
});

test("the zone shows only when it isn't the device's", async () => {
  await renderInRouter(<DateTimeField label="Here" defaultValue={WHEN} timeZone={localTimeZone()} />);
  await expect.poll(() => part("minute")).not.toBeNull();
  expect(part("timeZoneName")).toBeNull();

  await renderInRouter(<DateTimeField label="There" defaultValue={WHEN} timeZone={ELSEWHERE} />);
  await expect.poll(() => part("timeZoneName")?.textContent).toBeTruthy();
});

test("typing and arrow keys move through the parts, and the zoned value posts", async () => {
  const onChange = vi.fn<(iso: string) => void>();
  await renderInRouter(
    <form aria-label="Visit">
      <DateTimeField
        label="When"
        name="when"
        defaultValue="2026-10-15T17:00:00.000Z"
        timeZone="America/Los_Angeles"
        onChange={onChange}
      />
    </form>,
  );
  const form = page.getByRole("form", { name: "Visit" });
  await expect.element(form).toBeVisible();
  const posted = () => new FormData(form.element() as HTMLFormElement).get("when");
  expect(posted()).toBe("2026-10-15T10:00:00-07:00[America/Los_Angeles]");

  part("month")!.focus();
  // A typed month and day each move on to the next part.
  await userEvent.keyboard("1120");
  await expect.poll(() => document.activeElement).toBe(part("year"));
  // Right crosses the gap into the time.
  await userEvent.keyboard("{ArrowRight}");
  await expect.poll(() => document.activeElement).toBe(part("hour"));
  await userEvent.keyboard("{ArrowRight}{ArrowUp}");
  await expect.poll(posted).toBe("2026-11-20T10:01:00-08:00[America/Los_Angeles]");
  await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
  await expect.poll(() => document.activeElement).toBe(part("year"));
});
