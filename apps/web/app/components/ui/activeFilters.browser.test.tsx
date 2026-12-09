import type { FilterSheetSection, FilterState } from "./index";

import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { ActiveFilters, ToastRegion } from "./index";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";

// The active filter chips' focus after an x: one x can leave a different
// chip (a section's last sub-choice leaves its parent's), so focus follows
// what the new state shows; and a chip's Undo puts back only that chip, even
// after its row has gone with the last chip. All names are fictional.

const t = textOf(common);

const SECTIONS: FilterSheetSection[] = [
  {
    id: "kind",
    title: "Kind",
    pick: "any",
    options: [
      {
        id: "vital",
        label: "Vitals",
        sub: {
          id: "vital-type",
          title: "Vital type",
          pick: "any",
          options: [{ id: "bp", label: "Blood pressure" }],
        },
      },
    ],
  },
  {
    id: "tag",
    title: "Tag",
    pick: "any",
    options: [
      { id: "errands", label: "Errands" },
      { id: "rides", label: "Rides" },
    ],
  },
];

/** A caller holding the state, as the timeline does. */
function Harness({ start, onEmptied }: { start: FilterState; onEmptied: () => void }) {
  const [state, setState] = useState(start);
  return (
    <>
      <ActiveFilters sections={SECTIONS} state={state} onChange={setState} count={3} onEmptied={onEmptied} />
      <ToastRegion />
    </>
  );
}

/** A caller that, like the timeline, mounts the row only while a filter is on, with a stand-in for its sheet. */
function Unmounting({ start }: { start: FilterState }) {
  const [state, setState] = useState(start);
  const on = Object.values(state.chosen).some((ids) => ids.length > 0);
  return (
    <>
      {on && <ActiveFilters sections={SECTIONS} state={state} onChange={setState} count={3} />}
      <button
        type="button"
        onClick={() => setState((now) => ({ ...now, chosen: { ...now.chosen, tag: ["rides"] } }))}
      >
        Choose Rides
      </button>
      <ToastRegion />
    </>
  );
}

const chip = (label: string) => t("kit.clearFilter", { label });

describe("ActiveFilters", () => {
  test("a last sub-choice's x keeps focus in the row on its parent's chip; the last chip's calls onEmptied", async () => {
    const onEmptied = vi.fn<() => void>();
    const { screen } = await renderInRouter(
      <Harness start={{ chosen: { kind: ["vital"], "vital-type": ["bp"] } }} onEmptied={onEmptied} />,
    );
    const row = document.querySelector("[data-active-filters]");

    await userEvent.click(screen.getByRole("button", { name: chip("Blood pressure") }));
    await expect.element(screen.getByRole("button", { name: chip("Vitals") })).toBeVisible();
    expect(document.activeElement).toBe(row);
    expect(onEmptied).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: chip("Vitals") }));
    await expect.poll(() => onEmptied.mock.calls.length).toBe(1);
  });

  test("a chip's Undo puts back only that chip, keeping a later x", async () => {
    const { screen } = await renderInRouter(
      <Harness start={{ chosen: { tag: ["errands", "rides"] } }} onEmptied={() => {}} />,
    );
    await userEvent.click(screen.getByRole("button", { name: chip("Errands") }));
    await userEvent.click(screen.getByRole("button", { name: chip("Rides") }));
    await expect.element(screen.getByRole("button", { name: chip("Rides") })).not.toBeInTheDocument();

    const removed = page.getByRole("alertdialog", {
      name: t("kit.activeFilters.removed", { label: "Errands" }),
      exact: true,
    });
    await userEvent.click(removed.getByRole("button", { name: t("kit.undo") }));
    await expect.element(screen.getByRole("button", { name: chip("Errands") })).toBeVisible();
    expect(screen.getByRole("button", { name: chip("Rides") }).query()).toBeNull();
  });

  test("the last chip's Undo, after its row is gone and the sheet chose another, keeps both", async () => {
    const { screen } = await renderInRouter(<Unmounting start={{ chosen: { tag: ["errands"] } }} />);
    await userEvent.click(screen.getByRole("button", { name: chip("Errands") }));
    await expect.element(screen.getByRole("list", { name: t("kit.filtersOn") })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Choose Rides" }));
    await expect.element(screen.getByRole("button", { name: chip("Rides") })).toBeVisible();

    const removed = page.getByRole("alertdialog", {
      name: t("kit.activeFilters.removed", { label: "Errands" }),
      exact: true,
    });
    await userEvent.click(removed.getByRole("button", { name: t("kit.undo") }));
    await expect.element(screen.getByRole("button", { name: chip("Errands") })).toBeVisible();
    await expect.element(screen.getByRole("button", { name: chip("Rides") })).toBeVisible();
  });
});
