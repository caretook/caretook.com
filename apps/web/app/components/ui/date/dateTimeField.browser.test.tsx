import { common } from "@caretook/data/i18n";
import { KIT_GALLERY } from "@caretook/ui/gallery";
import { resetLocalTimeZone, setLocalTimeZone } from "@internationalized/date";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter } from "../../../../test/device";
import { localTimeZone } from "../../../lib/core/format";
import { applyLanguage } from "../../../lib/i18n/language";
import { textOf } from "../../../lib/i18n/text";
import { unfinishedDay } from "@caretook/ui";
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

test.each([
  { server: "UTC", browser: "America/Los_Angeles" },
  { server: "America/Los_Angeles", browser: "UTC" },
])("the gallery's examples, sent by a server in $server, are taken over in $browser", async (zones) => {
  const { Section } = KIT_GALLERY.find(({ id }) => id === "date-time-field")!;
  const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const mended = vi.fn<(error: unknown) => void>();
  const host = document.body.appendChild(document.createElement("div"));
  try {
    setLocalTimeZone(zones.server);
    host.innerHTML = renderToString(<Section />);
    expect(part("timeZoneName")).not.toBeNull();
    setLocalTimeZone(zones.browser);
    const root = hydrateRoot(host, <Section />, { onRecoverableError: mended });
    // Taken over, it goes by the browser's own zone again.
    await expect.poll(() => !part("timeZoneName")).toBe(zones.browser === "UTC");
    // A segment answers only once React has the page.
    part("hour")!.focus();
    await userEvent.keyboard("{ArrowUp}");
    await expect.poll(() => part("hour")!.textContent).toBe("6");
    expect(mended).not.toHaveBeenCalled();
    expect(said).not.toHaveBeenCalled();
    root.unmount();
  } finally {
    resetLocalTimeZone();
    said.mockRestore();
    host.remove();
  }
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

// With the browser's own validation (a sheet's form) and without (a timeline form).
test.each([false, true])(
  "a blank part isn't saved as the earlier time, nor is a field with every part blank (noValidate: %s)",
  async (noValidate) => {
    const onSave = vi.fn<(when: FormDataEntryValue | null) => void>();
    await renderInRouter(
      <form
        noValidate={noValidate}
        onSubmit={(e) => {
          e.preventDefault();
          if (!unfinishedDay(e.currentTarget)) onSave(new FormData(e.currentTarget).get("when"));
        }}
      >
        <DateTimeField
          label="When"
          name="when"
          required
          defaultValue="2026-10-15T17:00:00.000Z"
          timeZone="America/Los_Angeles"
        />
        <button type="submit">Save</button>
      </form>,
    );
    const save = page.getByRole("button", { name: "Save" });
    const message = page.getByText(textOf(common)("kit.dateTimeUnfinished"));
    await expect.element(save).toBeVisible();

    part("hour")!.focus();
    await userEvent.keyboard("{Backspace}{Backspace}");
    // Pressed again while the message shows, it's refused the same way.
    for (let press = 0; press < 2; press++) {
      await userEvent.click(save);
      await expect.element(message).toBeVisible();
      await expect.poll(() => document.activeElement).toBe(part("hour"));
    }
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.keyboard("9");
    await expect.element(message).not.toBeInTheDocument();
    await userEvent.click(save);
    expect(onSave.mock.lastCall).toEqual(["2026-10-15T09:00:00-07:00[America/Los_Angeles]"]);

    onSave.mockClear();
    for (const type of ["month", "day", "year", "hour", "minute", "dayPeriod"]) {
      part(type)!.focus();
      for (let i = 0; i < 4 && !part(type)!.dataset.placeholder; i++) await userEvent.keyboard("{Backspace}");
    }
    await expect.poll(() => document.querySelectorAll("[data-type][data-placeholder]").length).toBe(6);
    await userEvent.click(save);
    await expect.element(message).toBeVisible();
    await expect.poll(() => document.activeElement).toBe(part("month"));
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.keyboard("11202026830p");
    await expect.element(message).not.toBeInTheDocument();
    await userEvent.click(save);
    expect(onSave.mock.lastCall).toEqual(["2026-11-20T20:30:00-08:00[America/Los_Angeles]"]);
  },
);
