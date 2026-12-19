import type { FilterSheetSection, ListChoiceSpec, ListExtraChip } from "./index";

import { useState } from "react";
import { useLocation } from "react-router";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { plainInputFontSize } from "../../../test/inputProbe";
import { sheetFits } from "../../../test/sheet";
import { readListChoices, SearchFilterBar, ToastRegion } from "./index";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";

// The shared search and filter bar's sheet: a fixture list hands it its
// sections, where each lives in the URL, and the count; the bar opens the
// shared filter sheet as a short card, shows the chips on under the row, and
// writes every change to the URL with the box's text kept. All names are fictional.

const t = textOf(common);

const SPECS: ListChoiceSpec[] = [
  { section: "type", param: "type", pick: "any", values: ["pill", "patch", "drops"] },
  { section: "status", param: "status", pick: "one", values: ["active", "stopped"] },
];
const SECTIONS: FilterSheetSection[] = [
  {
    id: "type",
    title: "Type",
    pick: "any",
    options: [
      { id: "pill", label: "Pill" },
      { id: "patch", label: "Patch" },
      { id: "drops", label: "Drops" },
    ],
  },
  {
    id: "status",
    title: "Status",
    pick: "one",
    options: [
      { id: "active", label: "Active" },
      { id: "stopped", label: "Stopped" },
    ],
  },
];

const withParam = (search: string, key: string, value: string | null) => {
  const params = new URLSearchParams(search);
  if (value) params.set(key, value);
  else params.delete(key);
  const text = params.toString();
  return text ? `?${text}` : "";
};

/** A list reading its choices, text and author from the URL, as each list's route does. */
function FixtureList() {
  const { search } = useLocation();
  const urlQuery = new URLSearchParams(search).get("q") ?? "";
  const author = new URLSearchParams(search).get("author");
  const [text, setText] = useState(urlQuery);
  const extra: ListExtraChip[] = author
    ? [
        {
          id: "author",
          label: `By ${author}`,
          remove: (s) => withParam(s, "author", null),
          restore: (s) => withParam(s, "author", author),
        },
      ]
    : [];
  return (
    <>
      <SearchFilterBar
        searchLabel="Search medications"
        placeholder="Type to search medications"
        value={text}
        urlQuery={urlQuery}
        onChange={setText}
        withQuery={(s, q) => withParam(s, "q", q.trim())}
        sheet={{
          title: "Filter medications",
          sections: SECTIONS,
          specs: SPECS,
          state: readListChoices(search, SPECS),
          count: 3,
          noun: "medications",
          extra,
        }}
      />
      <ToastRegion />
    </>
  );
}

const open = (url = "/") => renderInRouter(<FixtureList />, { url });
type Location = Awaited<ReturnType<typeof open>>["location"];
/** The URL's parameters, each with all its values. */
const params = (location: Location) => {
  const all = new URLSearchParams(location().split("?")[1] ?? "");
  return Object.fromEntries([...new Set(all.keys())].map((key) => [key, all.getAll(key)]));
};
const filterButton = () => page.getByRole("button", { name: /^Filter(, \d+ on)?$/ });
const sheet = () => page.getByRole("dialog", { name: "Filter medications" });
const choice = (label: string) => sheet().getByRole("button", { name: label, exact: true });
const chip = (label: string) => page.getByRole("button", { name: t("kit.clearFilter", { label }) });
const openSheet = async () => {
  await userEvent.click(filterButton());
  await expect.element(sheet()).toBeVisible();
  await sheetFits();
};
const undo = (message: string) =>
  userEvent.click(
    page
      .getByRole("alertdialog", { name: message, exact: true })
      .getByRole("button", { name: t("kit.undo") }),
  );

test("on a phone the field is as tall as the Filter button beside it, level with it, its text not shrunk", async () => {
  await open();
  const box = page.getByRole("searchbox", { name: "Search medications" }).element();
  const field = box.closest(".input")!.getBoundingClientRect();
  const button = filterButton().element().getBoundingClientRect();
  expect(field.height).toBe(button.height);
  expect(field.top).toBe(button.top);
  expect(getComputedStyle(box).fontSize).toBe(plainInputFontSize());
});

describe("SearchFilterBar's sheet", () => {
  test("Filter opens a centred card with every section open; a one-value link reads as that choice, an unknown value drops, and the badge counts sections on", async () => {
    await open("/?type=patch&type=bogus&status=gone");
    await expect.element(filterButton()).toHaveAccessibleName(t("kit.filterOn", { count: 1 }));
    expect(document.querySelector("[data-filter-button] [data-count]")?.textContent).toBe("1");
    await expect.element(chip("Patch")).toBeVisible();
    expect(document.querySelectorAll("[data-active-filter]")).toHaveLength(1);

    await openSheet();
    expect(document.querySelector('[data-sheet="overlay"]')?.getAttribute("data-placement")).toBe("center");
    for (const title of ["Type", "Status"])
      await expect.element(sheet().getByRole("list", { name: title })).toBeVisible();
    expect(document.querySelectorAll("[data-filter-section] [aria-expanded]")).toHaveLength(0);
    await expect.element(choice("Patch")).toHaveAttribute("aria-pressed", "true");
    await expect.element(choice("Stopped")).toHaveAttribute("aria-pressed", "false");
  });

  test("an any-of choice writes a repeated parameter with the box's text kept; a pick-one choice's second tap clears it", async () => {
    const { location } = await open("/?q=aspirin");
    const box = page.getByRole("searchbox", { name: "Search medications" });
    await userEvent.fill(box, "aspirin low");
    await expect.poll(() => params(location).q).toEqual(["aspirin low"]);

    await openSheet();
    await userEvent.click(choice("Pill"));
    await userEvent.click(choice("Drops"));
    await expect.poll(() => params(location)).toEqual({ q: ["aspirin low"], type: ["pill", "drops"] });
    await expect.element(filterButton()).toHaveAccessibleName(t("kit.filterOn", { count: 1 }));

    await userEvent.click(choice("Active"));
    await expect.poll(() => params(location).status).toEqual(["active"]);
    await expect.element(filterButton()).toHaveAccessibleName(t("kit.filterOn", { count: 2 }));
    await userEvent.click(choice("Active"));
    await expect.poll(() => params(location)).toEqual({ q: ["aspirin low"], type: ["pill", "drops"] });
    await expect.element(box).toHaveValue("aspirin low");
  });

  test("a chip's x pressed before the box's text reaches the URL still writes that text to ?q=", async () => {
    const { location } = await open("/?type=pill&type=drops");
    await expect.element(chip("Pill")).toBeVisible();
    const box = document.querySelector<HTMLInputElement>('input[name="q"]');
    const x = document.querySelector<HTMLButtonElement>('[data-active-filter="type:pill"]');
    // Typed, then the x, in one task: the box's navigation hasn't reached the router's location yet.
    const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (!box || !x || !value?.set) throw new Error("the box, the chip or the value setter is missing");
    value.set.call(box, "eye drops");
    box.dispatchEvent(new Event("input", { bubbles: true }));
    x.click();
    await expect.poll(() => params(location)).toEqual({ type: ["drops"], q: ["eye drops"] });
  });

  test("a chip's x and Clear all show Undo, and Undo puts the choice back, the text and extra chip kept", async () => {
    const { location } = await open("/?q=eye&type=pill&type=drops&status=active&author=Sam");
    await expect.element(chip("Drops")).toBeVisible();

    await userEvent.click(chip("Drops"));
    await expect.poll(() => params(location).type).toEqual(["pill"]);
    await undo(t("kit.activeFilters.removed", { label: "Drops" }));
    await expect.poll(() => params(location).type).toEqual(["pill", "drops"]);

    await userEvent.click(page.getByRole("button", { name: t("kit.filterSheet.clearAll") }));
    await expect.poll(() => params(location)).toEqual({ q: ["eye"], author: ["Sam"] });
    await expect.element(filterButton()).toHaveAccessibleName(t("kit.filter"));
    await undo(t("kit.activeFilters.cleared"));
    await expect
      .poll(() => params(location))
      .toEqual({ q: ["eye"], type: ["pill", "drops"], status: ["active"], author: ["Sam"] });

    // A chip that isn't a section's goes through the list's own search changes.
    await userEvent.click(chip("By Sam"));
    await expect.poll(() => params(location).author).toBeUndefined();
    await undo(t("kit.activeFilters.removed", { label: "By Sam" }));
    await expect.poll(() => params(location).author).toEqual(["Sam"]);
  });

  test("an extra chip alone shows the result line, naming the list's rows, with no Clear all; so does Show", async () => {
    await open("/?author=Sam");
    await expect.element(chip("By Sam")).toBeVisible();
    await expect.element(filterButton()).toHaveAccessibleName(t("kit.filter"));
    await expect
      .element(page.getByText(t("kit.activeFilters.result.medications", { count: 3 })))
      .toBeVisible();
    expect(document.querySelector("[data-filter-clear-all]")).toBeNull();

    await openSheet();
    await expect
      .element(sheet().getByRole("button", { name: t("kit.filterSheet.show.medications", { count: 3 }) }))
      .toBeVisible();
  });
});
