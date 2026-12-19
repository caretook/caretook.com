import type { Fixture, GroupRole } from "../../../../../../test/fixtures";

import { medications } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { at, fx, hoursAgo } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { openTimeline, TIMELINE_URL } from "../timelineWorld";

// The medication named at the top of a dose's edit sheet. Every name is made up.

const MED = fx.medication({ name: "Ibuprofen", strength: "200 mg", type: "otc" });
const DOSE = fx.dose({ medicationId: MED.id, occurredAt: hoursAgo(1) });
const LABEL = "Ibuprofen 200 mg";

const open = (role: GroupRole = "caretaker", fixtures: Fixture[] = [MED]) =>
  openTimeline({ role, url: `${TIMELINE_URL}/${DOSE.id}/edit`, fixtures: [...fixtures, DOSE] });

const SHEET = () => document.querySelector<HTMLElement>('[data-sheet="panel"]');
const NAME = () => SHEET()?.querySelector<HTMLElement>("[data-dose-medication]") ?? null;
const ICON_TYPE = () => NAME()?.parentElement?.querySelector("[data-medication-type]") ?? null;
const link = () => page.getByRole("dialog").getByRole("link", { name: LABEL, exact: true });
const notes = () => page.getByRole("dialog").getByRole("textbox", { name: "Notes", exact: true });

describe("a dose's sheet names its medication", () => {
  test("with its type's icon and a link to its page, which asks before dropping what's typed", async () => {
    const device = await open();
    await expect.element(link()).toBeVisible();
    expect(ICON_TYPE()?.getAttribute("data-medication-type")).toBe("otc");

    await userEvent.fill(notes(), "With lunch");
    await userEvent.click(link());
    await userEvent.click(page.getByRole("button", { name: "Keep editing" }));
    await expect.element(notes()).toHaveValue("With lunch");
    expect(device.location()).toContain(`${DOSE.id}/edit`);

    await userEvent.click(link());
    await userEvent.click(page.getByRole("button", { name: "Discard" }));
    await expect.poll(() => device.location()).toContain(`/medications/${MED.id}`);
  });

  test("as text for an Easy helper, who can't open its page", async () => {
    await open("easy_helper");
    expect((await found(NAME)).textContent).toBe(LABEL);
    expect(NAME()?.closest("a")).toBeNull();
  });

  test("as grey text with a plain icon once it's removed", async () => {
    // The delete took its name and strength.
    const gone = { id: MED.id, name: "", strength: null, type: "otc", deletedAt: at(new Date()) } as const;
    await open("caretaker", [fx.medication(gone)]);
    expect((await found(NAME)).textContent).toBe(medications.text.card.removed);
    expect(NAME()?.closest("a")).toBeNull();
    expect(ICON_TYPE()).toBeNull();
  });
});
