import type { ReactNode } from "react";

import { common } from "@caretook/data/i18n";
import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { blankPart, clearDay, dayError, dayPart, postedDay, typeDay } from "../../../../test/dayField";
import { renderInRouter } from "../../../../test/device";
import { found } from "../../../../test/found";
import { applyLanguage } from "../../../lib/i18n/language";
import { textOf } from "../../../lib/i18n/text";
import { unfinishedDay } from "@caretook/ui";
import { DayField } from "./index";

const kit = textOf(common);
const day = () => postedDay("day");
const clearButton = () => page.getByRole("button", { name: textOf(common)("kit.clearDate") });

/** A form that saves the day unless it's unfinished. */
const renderForm = async (field: ReactNode, noValidate = true) => {
  const onSave = vi.fn<(day: FormDataEntryValue | null) => void>();
  await renderInRouter(
    <form
      noValidate={noValidate}
      onSubmit={(e) => {
        e.preventDefault();
        if (!unfinishedDay(e.currentTarget)) onSave(new FormData(e.currentTarget).get("day"));
      }}
    >
      {field}
      <button type="submit">Save</button>
    </form>,
  );
  const save = page.getByRole("button", { name: "Save" });
  await expect.element(save).toBeVisible();
  return { onSave, save: () => userEvent.click(save) };
};

afterEach(() => applyLanguage("en"));

test("in Spanish, typed straight through, the day comes before the month", async () => {
  await applyLanguage("es");
  await renderForm(<DayField label="Day" name="day" />);
  (await found(() => dayPart("day", "day"))).focus();
  await userEvent.keyboard("14062027");
  await expect.poll(day).toBe("2027-06-14");
});

test("typing, the calendar, Clear and emptying each part post the right day, each heard once finished", async () => {
  const onChange = vi.fn<(day: string) => void>();
  await renderForm(<DayField label="Day" name="day" onChange={onChange} />);
  expect(day()).toBe("");
  await expect.element(clearButton()).not.toBeInTheDocument();

  // Typed straight through.
  (await found(() => dayPart("day", "month"))).focus();
  await userEvent.keyboard("0614");
  expect(day()).toBe("");
  expect(onChange).not.toHaveBeenCalled();
  await userEvent.keyboard("2027");
  await expect.poll(day).toBe("2027-06-14");
  expect(onChange).toHaveBeenLastCalledWith("2027-06-14");

  await userEvent.click(
    page.getByRole("button", { name: new RegExp(`^${textOf(common)("kit.chooseDate")}`) }),
  );
  await found(() => document.querySelector('[role="application"]'));
  await userEvent.keyboard("{ArrowRight}{Enter}");
  await expect.poll(day).toBe("2027-06-15");
  expect(onChange).toHaveBeenLastCalledWith("2027-06-15");

  await clearDay("day");
  await expect.poll(day).toBe("");
  expect(onChange).toHaveBeenLastCalledWith("");
  await expect.poll(() => document.activeElement).toBe(dayPart("day", "month"));
  await expect.element(clearButton()).not.toBeInTheDocument();

  await typeDay("day", "2027-01-31");
  await expect.poll(day).toBe("2027-01-31");
  for (const part of ["month", "day", "year"] as const) await blankPart("day", part);
  await expect.poll(day).toBe("");
  expect(onChange).toHaveBeenLastCalledWith("");
});

test("a half-typed day stops the save and takes focus; finishing or clearing it, by the button or by hand, ends the message; an empty one saves", async () => {
  const { onSave, save } = await renderForm(<DayField label="Day" name="day" defaultValue="2027-06-14" />);
  const refused = async (part: "month" | "day" | "year") => {
    await save();
    await expect.poll(() => dayError("day")).toBe(kit("kit.dayUnfinished"));
    await expect.poll(() => document.activeElement).toBe(dayPart("day", part));
    expect(onSave).not.toHaveBeenCalled();
  };
  await blankPart("day", "day");
  await refused("day");
  await userEvent.keyboard("20");
  await expect.poll(() => dayError("day")).toBeNull();
  await save();
  expect(onSave.mock.lastCall).toEqual(["2027-06-20"]);

  onSave.mockClear();
  await blankPart("day", "year");
  await refused("year");
  await clearDay("day");
  await expect.poll(() => dayError("day")).toBeNull();

  // Half typed from empty, where the value never changes.
  await userEvent.keyboard("6");
  await refused("day");
  await clearDay("day");
  await expect.poll(() => dayError("day")).toBeNull();
  await expect.poll(() => dayPart("day", "month")?.dataset.placeholder).toBeTruthy();
  (await found(() => dayPart("day", "month"))).focus();
  await userEvent.keyboard("6");
  await refused("day");
  await blankPart("day", "month");
  await expect.poll(() => dayError("day")).toBeNull();
  await save();
  expect(onSave.mock.lastCall).toEqual([""]);
});

// The browser's own validation on (a series' edit form).
test("a required day has no Clear; left empty or before its first day, it says so instead of refusing in silence", async () => {
  const { onSave, save } = await renderForm(
    <DayField label="Day" name="day" defaultValue="2027-06-14" min="2027-06-09" required />,
    false,
  );
  await expect.element(clearButton()).not.toBeInTheDocument();
  expect(dayPart("day", "month")?.getAttribute("aria-required")).toBe("true");
  for (const part of ["month", "day", "year"] as const) await blankPart("day", part);
  await save();
  await expect.poll(() => dayError("day")).toBe(kit("kit.dateMissing"));

  await typeDay("day", "2027-06-08");
  await save();
  await expect.poll(() => dayError("day")).toBeTruthy();
  expect(dayError("day")).not.toBe(kit("kit.dateMissing"));
  expect(onSave).not.toHaveBeenCalled();

  await typeDay("day", "2027-06-09");
  await save();
  expect(onSave.mock.lastCall).toEqual(["2027-06-09"]);
  await expect.poll(() => dayError("day")).toBeNull();
});

test("in a parent as wide as its content, the day keeps one line; in a narrow one it stays inside", async () => {
  await applyLanguage("es");
  await renderInRouter(
    <>
      <div className="flex">
        <form>
          <DayField label="Día" name="day" defaultValue="2027-09-28" />
        </form>
      </div>
      <div style={{ width: 120 }} data-narrow="">
        <DayField label="Día" name="narrow" defaultValue="2027-09-28" />
      </div>
    </>,
  );
  const tops = () =>
    (["day", "month", "year"] as const).map((part) =>
      Math.round(dayPart("day", part)?.getBoundingClientRect().top ?? 0),
    );
  await expect.poll(() => new Set(tops()).size).toBe(1);
  const narrow = await found(() => document.querySelector<HTMLElement>("[data-narrow]"));
  expect(narrow.scrollWidth).toBeLessThanOrEqual(120);
});

test("the help and the error describe the parts", async () => {
  await renderInRouter(<DayField label="Day" name="day" help="Leave it empty." error="Too early." />);
  const month = await found(() => dayPart("day", "month"));
  await expect.element(month).toHaveAccessibleDescription(/Leave it empty\..*Too early\./);
  expect(month.getAttribute("aria-invalid")).toBe("true");
});
