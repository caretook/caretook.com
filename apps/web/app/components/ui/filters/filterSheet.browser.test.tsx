import type { FilterSheetSection, FilterState } from "../index";

import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../../test/device";
import { NO_FILTERS } from "../index";
import { FilterSheet } from "./index";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";

// The shared filter sheet: folding (the first section open, one with a
// choice open, a folded one naming what is on), the "Keep sections open"
// switch and setting, the short card, chips handing back the new state,
// Clear all and the footer's count. All names are fictional.

const t = textOf(common);

const SECTIONS: FilterSheetSection[] = [
  {
    id: "kind",
    title: "Kind",
    pick: "any",
    options: [
      { id: "note", label: "Notes" },
      {
        id: "vital",
        label: "Vitals",
        sub: {
          id: "vital-type",
          title: "Vital type",
          pick: "any",
          options: [
            { id: "pulse", label: "Heart rate" },
            { id: "weight", label: "Weight" },
          ],
        },
      },
    ],
  },
  {
    id: "when",
    title: "When",
    pick: "one",
    options: [
      { id: "7d", label: "Last 7 days" },
      { id: "custom", label: "Custom", range: true },
    ],
  },
  {
    id: "author",
    title: "Logged by",
    pick: "any",
    people: true,
    options: [
      { id: "u-ines", label: "Ines Varga", person: { id: "u-ines", name: "Ines Varga" } },
      { id: "u-oren", label: "Oren Pell", person: { id: "u-oren", name: "Oren Pell" } },
    ],
  },
  { id: "tag", title: "Tag", pick: "any", options: [{ id: "t-sleep", label: "Sleep" }] },
];

/** A caller holding the state, as the timeline does; every change is also reported. */
function Harness({
  start = NO_FILTERS,
  onChange,
  ...rest
}: {
  start?: FilterState;
  onChange?: (next: FilterState) => void;
  keepOpen?: boolean;
  onKeepOpenChange?: (on: boolean) => void;
  short?: boolean;
}) {
  const [state, setState] = useState(start);
  return (
    <FilterSheet
      isOpen
      onOpenChange={() => undefined}
      title="Filter entries"
      sections={SECTIONS}
      state={state}
      onChange={(next) => {
        setState(next);
        onChange?.(next);
      }}
      count={12}
      anyLabels={{ when: "Any time" }}
      {...rest}
    />
  );
}

const fold = (screen: Awaited<ReturnType<typeof renderInRouter>>["screen"], title: string) =>
  screen.getByRole("heading", { name: title, exact: false }).getByRole("button");
const section = (id: string) => document.querySelector(`[data-filter-section="${id}"]`);
/** A folded section's line (none while open). */
const summary = (id: string) => section(id)?.querySelector("[data-filter-summary]")?.textContent;

describe("FilterSheet", () => {
  test("folds all but the first section and any with a choice; a folded line names what is on", async () => {
    const onKeepOpenChange = vi.fn<(on: boolean) => void>();
    const { screen } = await renderInRouter(
      <Harness start={{ chosen: { author: ["u-ines", "u-oren"] } }} onKeepOpenChange={onKeepOpenChange} />,
    );
    await expect.element(fold(screen, "Kind")).toHaveAttribute("aria-expanded", "true");
    await expect.element(fold(screen, "Logged by")).toHaveAttribute("aria-expanded", "true");
    await expect.element(fold(screen, "When")).toHaveAttribute("aria-expanded", "false");
    await expect.element(fold(screen, "Tag")).toHaveAttribute("aria-expanded", "false");
    // Nothing on: the caller's words, else the kit's.
    expect(summary("when")).toBe("Any time");
    expect(summary("tag")).toBe(t("kit.filterSheet.any"));

    // Folded, a person section shows its people as a stack and by name.
    await userEvent.click(fold(screen, "Logged by"));
    await expect.element(fold(screen, "Logged by")).toHaveAttribute("aria-expanded", "false");
    expect(summary("author")).toBe("Ines Varga, Oren Pell");
    const stacked = [...(section("author")?.querySelectorAll("[data-person]") ?? [])].map(
      (el) => (el as HTMLElement).dataset.person,
    );
    expect(stacked).toEqual(["u-ines", "u-oren"]);

    // The switch opens every section and says so.
    await userEvent.click(screen.getByRole("switch", { name: t("kit.filterSheet.keepOpen") }));
    expect(onKeepOpenChange).toHaveBeenLastCalledWith(true);
    for (const title of ["Kind", "When", "Logged by", "Tag"])
      await expect.element(fold(screen, title)).toHaveAttribute("aria-expanded", "true");
  });

  test("keepOpen opens every section; short is a card with every section and no switch", async () => {
    const first = await renderInRouter(<Harness keepOpen onKeepOpenChange={() => undefined} />);
    for (const title of ["Kind", "When", "Logged by", "Tag"])
      await expect.element(fold(first.screen, title)).toHaveAttribute("aria-expanded", "true");
    await expect.element(first.screen.getByRole("switch")).toBeChecked();
    await first.screen.unmount();

    const { screen } = await renderInRouter(<Harness short onKeepOpenChange={() => undefined} />);
    await expect.element(screen.getByRole("dialog", { name: "Filter entries" })).toBeVisible();
    expect(document.querySelector('[data-sheet="overlay"]')?.getAttribute("data-placement")).toBe("center");
    for (const title of ["Kind", "When", "Logged by", "Tag"])
      await expect.element(screen.getByRole("list", { name: title })).toBeVisible();
    expect(document.querySelectorAll("[data-filter-section] [aria-expanded]")).toHaveLength(0);
    expect(document.querySelector('[role="switch"]')).toBeNull();
  });

  test("a chip toggles and hands back the new state; Clear all clears; the footer shows the count", async () => {
    const onChange = vi.fn<(next: FilterState) => void>();
    const { screen } = await renderInRouter(<Harness onChange={onChange} />);
    await expect
      .element(screen.getByRole("button", { name: t("kit.filterSheet.show.entries", { count: 12 }) }))
      .toBeVisible();
    // Nothing on: no Clear all.
    expect(screen.getByRole("button", { name: t("kit.filterSheet.clearAll") }).query()).toBeNull();

    const vitals = screen.getByRole("button", { name: "Vitals", exact: true });
    await userEvent.click(vitals);
    expect(onChange).toHaveBeenLastCalledWith({ chosen: { kind: ["vital"] } });
    await expect.element(vitals).toHaveAttribute("aria-pressed", "true");
    // Its sub-choices nest under it; one narrows it.
    await userEvent.click(screen.getByRole("button", { name: "Weight", exact: true }));
    expect(onChange).toHaveBeenLastCalledWith({ chosen: { kind: ["vital"], "vital-type": ["weight"] } });

    // The custom range's dates go into the state.
    await userEvent.click(fold(screen, "When"));
    await userEvent.click(screen.getByRole("button", { name: "Custom", exact: true }));
    await userEvent.fill(screen.getByLabelText(t("kit.filterSheet.from")), "2027-06-01");
    expect(onChange).toHaveBeenLastCalledWith({
      chosen: { kind: ["vital"], "vital-type": ["weight"], when: ["custom"] },
      range: { from: "2027-06-01" },
    });

    // A second tap turns a chip off, and its sub-choices with it.
    await userEvent.click(vitals);
    await expect.element(vitals).toHaveAttribute("aria-pressed", "false");
    expect(onChange.mock.lastCall?.[0].chosen).toEqual({ when: ["custom"] });

    await userEvent.click(screen.getByRole("button", { name: t("kit.filterSheet.clearAll") }));
    expect(onChange).toHaveBeenLastCalledWith(NO_FILTERS);
    await expect
      .element(screen.getByRole("button", { name: "Custom", exact: true }))
      .toHaveAttribute("aria-pressed", "false");
  });
});
