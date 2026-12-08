import type { FilterSheetSection, FilterState } from "./index";

import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { renderInRouter } from "../../../test/device";
import { ActiveFilters } from "./index";
import { common } from "@caretook/data/i18n";
import { textOf } from "~/lib/i18n/text";

// The active filter chips' focus after an x: one x can leave a different
// chip (a section's last sub-choice leaves its parent's), so focus follows
// what the new state shows. All names are fictional.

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
];

/** A caller holding the state, as the timeline does. */
function Harness({ start, onEmptied }: { start: FilterState; onEmptied: () => void }) {
  const [state, setState] = useState(start);
  return (
    <ActiveFilters sections={SECTIONS} state={state} onChange={setState} count={3} onEmptied={onEmptied} />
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
});
