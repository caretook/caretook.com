import { DEFAULT_UNITS } from "@caretook/data/schema";
import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { rgba, textContrast } from "@caretook/ui/test";
import { renderWithDevice } from "../../../../../test/device";
import { found } from "../../../../../test/found";
import { holdTimers } from "../../../../../test/holdTimers";
import { SAVED_HOLD_MS } from "~/lib/core/useSaveOnce";
import { at, fx } from "../../../../../test/fixtures";
import { EntryForm } from "./EntryForm";
import { clientAction } from "./new/route";
import { openTimeline, rowWith, TIMELINE_URL as T } from "./timelineWorld";

// The symptom sheet's severity: eleven tappable numbers, none chosen until one
// is tapped, kept, changed or cleared on an edit; the layout on a narrow phone
// and the numbers' contrast over their colors; a chosen number fills solid in
// its own color, not the kit's primary.

const sheet = () => document.querySelector<HTMLElement>("[data-sheet=panel]");
const scale = () => page.getByRole("radiogroup", { name: "Severity" });
const number = (n: number) => scale().getByRole("radio", { name: String(n), exact: true });
const chosen = () =>
  document.querySelector<HTMLInputElement>('input[name="severity"]:checked')?.value ?? null;
const nameField = () => document.querySelector<HTMLInputElement>('input[name="symptomName"]');
const submit = async () =>
  userEvent.click(await found(() => document.querySelector<HTMLElement>('form button[type="submit"]')));
const save = async () => {
  await submit();
  await expect.poll(sheet).toBeNull();
};
type Device = Awaited<ReturnType<typeof openTimeline>>;
const severityOf = async (device: Device, name: string) =>
  (
    await device.query<{ severity: number | null }>(
      "SELECT json_extract(details, '$.severity') AS severity FROM timeline_entry WHERE json_extract(details, '$.name') = ?",
      [name],
    )
  )[0]?.severity;

const openAdd = (options: Parameters<typeof openTimeline>[0] = {}) =>
  openTimeline({ url: `${T}/new/symptom`, role: "caretaker", fixtures: [], ...options });

const KNEE = "Sore knee";
const RATED = fx.symptom({
  name: KNEE,
  severity: 7,
  occurredAt: at(new Date(Date.UTC(2027, 5, 9, 18, 0))),
});
const openEdit = async () => {
  const device = await openTimeline({ url: `${T}/${RATED.id}/edit`, role: "caretaker", fixtures: [RATED] });
  await expect.element(number(7)).toBeChecked();
  return device;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("adding", () => {
  test("a form that stays open after a save starts unrated again, and an untouched scale saves no severity", async () => {
    const hold = holdTimers(SAVED_HOLD_MS);
    const device = await renderWithDevice({
      route: {
        path: "/app/groups/:groupId/timeline/new/:kind",
        module: { default: () => <EntryForm units={DEFAULT_UNITS} />, clientAction },
      },
      url: `${T}/new/symptom`,
      fixtures: [],
    });
    const name = await found(nameField);
    await userEvent.fill(name, "Fictional itch");
    await userEvent.click(number(4));
    await submit();
    await expect.poll(() => name.value).toBe("");
    expect(chosen()).toBeNull();

    hold.run();
    await userEvent.fill(name, "Fictional rash");
    await submit();
    await expect.poll(() => name.value).toBe("");
    expect(await severityOf(device, "Fictional itch")).toBe(4);
    expect(await severityOf(device, "Fictional rash")).toBeNull();
  });

  test("a screen reader hears the scale's help line with it; arrow keys move the choice, and a chosen number makes closing ask first", async () => {
    await openAdd();
    await expect.element(scale()).toHaveAccessibleDescription("0 means none · 10 means the worst");
    await userEvent.click(number(5));
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(number(6)).toBeChecked();
    await expect.element(number(6)).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    await expect.element(number(4)).toBeChecked();

    await userEvent.click(page.getByRole("button", { name: "Close", exact: true }));
    await expect.element(page.getByRole("heading", { name: "Discard changes?" })).toBeVisible();
    expect(sheet()).not.toBeNull();
  });
});

describe("editing a symptom rated 7", () => {
  test("saved with the scale untouched it stays 7", async () => {
    const device = await openEdit();
    // An edit that changes nothing writes nothing, so the name changes.
    await userEvent.fill(await found(nameField), "Sore knee, worse");
    await save();
    expect(await severityOf(device, "Sore knee, worse")).toBe(7);
  });

  test("a tapped 3 saves 3", async () => {
    const device = await openEdit();
    await userEvent.click(number(3));
    await save();
    expect(await severityOf(device, KNEE)).toBe(3);
  });

  test("Clear rating puts focus on the scale with nothing chosen, and saves no severity", async () => {
    const device = await openEdit();
    await userEvent.click(page.getByRole("button", { name: "Clear rating" }));
    await expect.element(number(0)).toHaveFocus();
    expect(chosen()).toBeNull();
    await save();
    expect(await severityOf(device, KNEE)).toBeNull();
  });
});

describe("the layout and colors", () => {
  test("at 320px nothing scrolls sideways and each number is at least 44px high; a tapped 0 is saved as 0, and the row says so", async () => {
    const device = await openAdd({ width: 320 });
    await userEvent.click(number(10));
    const panel = await found(sheet);
    expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const heights = [...panel.querySelectorAll('[role="radiogroup"] label')].map(
      (label) => label.getBoundingClientRect().height,
    );
    expect(heights).toHaveLength(11);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);

    await userEvent.fill(await found(nameField), "Fictional ache");
    await userEvent.click(number(0));
    await save();
    await expect
      .poll(() => rowWith("Fictional ache")?.querySelector("[data-severity]")?.textContent)
      .toBe("0/10");
    expect(await severityOf(device, "Fictional ache")).toBe(0);
  });

  test.each(["light", "dark"] as const)(
    "the numbers keep 4.5:1 at 0, 5 and 10, chosen or not, and a chosen one fills in its own color, in %s",
    async (theme) => {
      await openAdd({ theme });
      const box = (n: number) => number(n).element().closest("label")!;
      const contrast = (n: number) => textContrast(box(n));
      const fill = (n: number) => rgba(getComputedStyle(box(n)).backgroundColor);
      const primary = rgba(getComputedStyle(document.documentElement).getPropertyValue("--color-primary"));
      for (const n of [0, 5, 10]) {
        expect(contrast(n), `${n}`).toBeGreaterThanOrEqual(4.5);
        const own = rgba(getComputedStyle(box(n)).getPropertyValue("--rating-color"));
        expect(fill(n), `${n} unchosen is a tint`).not.toEqual(own);
        await userEvent.click(number(n));
        // The fill and the number's color fade in, not always from the same frame (the fill can land
        // while the number's fade is still at its start): read both once the box has no fade running.
        const settled = () => (box(n).getAnimations().length ? "fading" : fill(n));
        await expect.poll(settled, { message: `${n} chosen fills its color` }).toEqual(own);
        expect(fill(n), `${n} chosen`).not.toEqual(primary);
        expect(contrast(n), `${n} chosen`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});
