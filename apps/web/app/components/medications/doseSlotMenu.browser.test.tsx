import { clockText } from "@caretook/data/domain";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { activeWords } from "~/lib/i18n/useWords";
import { renderWithDevice } from "../../../test/device";
import { fx, TEST_TIME_ZONE } from "../../../test/fixtures";
import { fixClock, found } from "../../../test/found";
import {
  CLOCK,
  clockAt,
  dialogButton,
  DOSES_SQL,
  MEDICATION_ROUTES,
  menuItem,
  OPEN_DIALOG,
  SCHEDULE,
  type DoseRow,
} from "~/routes/app/groups/medications/medicationWorld";

// A dose slot's ⋯ on Today: Skipped and Refused each carry an icon, and
// choosing one still asks for a note and marks the slot.

const SAM = fx.person({ name: "Sam Okafor", role: "caretaker" });
const T1 = clockAt(-6);
const DONEPEZIL = fx.medication({
  name: "Donepezil",
  strength: "5 mg",
  dose: "1 tablet",
  schedule: { type: "scheduled", slots: [{ time: T1 }] },
});

beforeEach(() => {
  fixClock(CLOCK);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a dose slot's ⋯ menu", () => {
  test("lists Skipped and Refused with icons, and Refused still marks the slot", async () => {
    const device = await renderWithDevice({
      route: MEDICATION_ROUTES,
      url: SCHEDULE,
      role: "caretaker",
      fixtures: [SAM, fx.recipient({ timeZone: TEST_TIME_ZONE }), DONEPEZIL],
    });
    const row = await found(() =>
      document.querySelector<HTMLElement>(`main [data-today] [data-slot="${DONEPEZIL.id}@${T1}"]`),
    );
    const shown = clockText(T1, activeWords());
    expect(shown).not.toBe(T1);
    expect(row.dataset.slot).toBe(`${DONEPEZIL.id}@${T1}`);
    expect(row.querySelector("[data-give]")?.getAttribute("aria-label")).toContain(shown);
    expect(row.querySelector('[aria-label^="More for"]')?.getAttribute("aria-label")).toContain(shown);
    await userEvent.click(await found(() => row.querySelector('[aria-label^="More for"]')));
    for (const name of ["Skipped…", "Refused…"]) {
      const item = await found(() => menuItem(name));
      expect(item.querySelector("svg"), name).not.toBeNull();
    }
    await userEvent.click(await found(() => menuItem("Refused…")));
    await userEvent.type(await found(() => OPEN_DIALOG()?.querySelector("textarea")), "Spat it out");
    await userEvent.click(await found(() => dialogButton("Mark refused")));
    await expect
      .poll(() => row.querySelector<HTMLElement>("[data-slot-state]")?.dataset.slotState)
      .toBe("refused");
    expect(await device.query<DoseRow>(DOSES_SQL)).toMatchObject([
      { medicationId: DONEPEZIL.id, status: "refused", note: "Spat it out" },
    ]);
  });
});
