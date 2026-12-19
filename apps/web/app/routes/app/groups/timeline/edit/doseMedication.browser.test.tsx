import type { Fixture, GroupRole } from "../../../../../../test/fixtures";

import { medications } from "@caretook/data/i18n";
import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fx, hoursAgo } from "../../../../../../test/fixtures";
import { found } from "../../../../../../test/found";
import { plain } from "../../medications/medicationWorld";
import { openTimeline, TIMELINE_ROUTES, TIMELINE_URL } from "../timelineWorld";

// The medication named at the top of a dose's edit sheet. Every name is made up.

const MED = fx.medication({ name: "Ibuprofen", strength: "200 mg", type: "otc" });
const DOSE = fx.dose({ medicationId: MED.id, occurredAt: hoursAgo(1) });
const LABEL = "Ibuprofen 200 mg";

/** Stands in for the medication's page: without a route there, the link's URL is a 404. */
const MEDICATION_PAGE = {
  path: "/app/groups/:groupId/medications/:medicationId",
  module: { default: () => <h1>Medication page</h1> },
};

const open = (role: GroupRole = "caretaker", fixtures: Fixture[] = [MED]) =>
  openTimeline({
    route: [...TIMELINE_ROUTES, MEDICATION_PAGE],
    role,
    url: `${TIMELINE_URL}/${DOSE.id}/edit`,
    fixtures: [...fixtures, DOSE],
  });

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
    expect(plain(await found(NAME))).toBe(LABEL);
    expect(NAME()?.closest("a")).toBeNull();
  });

  test("as grey text with a plain icon once it's removed", async () => {
    // The delete took its name and strength.
    const gone = { id: MED.id, name: "", strength: null, type: "otc", deletedAt: hoursAgo(2) } as const;
    await open("caretaker", [fx.medication(gone)]);
    expect((await found(NAME)).textContent).toBe(medications.text.card.removed);
    expect(NAME()?.closest("a")).toBeNull();
    expect(ICON_TYPE()).toBeNull();
  });
});
