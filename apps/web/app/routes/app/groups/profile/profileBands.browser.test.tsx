import { describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { bandNames, bandsAlternate } from "../../../../../test/bands";
import { fx, hoursAgo } from "../../../../../test/fixtures";
import { getByCss } from "../../../../../test/locators";
import { renderInRouter } from "../../../../../test/device";
import { AllergiesRegion } from "~/components/medications";
import { buttonClass } from "~/components/ui/buttonClass";
import { openProfile } from "./profileWorld";

// The profile in bands: the header band, then each section
// as a named band in today's order. A viewer sees the sections they saw
// before and the "more details" line, and the bands still alternate with the
// writers' sections absent. No card surfaces are left on the page. Each
// band's Edit (or Add) still opens its sheet, and focus comes back to it.

const PULSE = fx.vital({ occurredAt: hoursAgo(2), readings: [{ type: "heartRate", value: 72 }] });
const OPENERS = [
  ["Edit profile", "Edit profile"],
  ["Add a condition", /^Add a condition/],
  ["Edit emergency contacts", "Emergency contacts"],
] as const;
const onPage = () => !!document.querySelector("main[data-bands] [data-profile-header] h1");

const BAND_ACTIONS = [
  "[data-edit-basics]",
  "[data-edit-sheet=location]",
  "[data-edit-sheet=contact]",
  "[data-edit-sheet=insurance]",
  "[data-edit-sheet=emergency]",
  "[data-edit-allergies]",
  "[data-add-condition]",
  "[data-add-document]",
];

/** A button's resting fill and border, beside those of a probe button on the same surface. */
const restingLook = (el: Element) => {
  const { backgroundColor, borderTopColor, borderTopWidth } = getComputedStyle(el);
  return { backgroundColor, borderTopColor, borderTopWidth };
};
const probeLook = (beside: Element, variant: "outlined" | "ghost", size: "sm" | "xs") => {
  const probe = document.createElement("button");
  probe.className = buttonClass({ variant, size });
  beside.parentElement!.append(probe);
  const look = restingLook(probe);
  probe.remove();
  return look;
};

const THEMES = ["light", "dark"] as const;

describe("the profile's bands", () => {
  test("an owner's bands in order, with no cards; each band's Edit (or Add) opens its sheet over the bands and focus returns to it", async () => {
    await openProfile({ fixtures: [PULSE] });
    await expect.poll(() => onPage() && bandNames().includes("Emergency contacts")).toBe(true);
    expect(bandNames()).toEqual([
      "(header)",
      "Basics",
      "Location",
      "Allergies",
      "Conditions",
      "Documents",
      "Note for helpers",
      "Daily routine",
      "Recent vital averages",
      "Contact",
      "Insurance",
      "Emergency contacts",
    ]);
    expect(bandsAlternate()).toBe(true);
    expect(document.querySelector("main .card, main [class~=card]")).toBeNull();

    for (const [opener, sheet] of OPENERS) {
      const link = page.getByRole("link", { name: opener });
      await expect.element(link).toBeVisible();
      await userEvent.click(link);
      await expect.element(page.getByRole("dialog", { name: sheet })).toBeVisible();
      await userEvent.keyboard("{Escape}");
      await expect.element(getByCss("[role=dialog]")).not.toBeInTheDocument();
      await expect.poll(() => document.activeElement).toBe(link.element());
    }
  });

  test.each(THEMES)("every band action is a bordered button with an icon in %s", async (theme) => {
    await openProfile({ fixtures: [PULSE], theme });
    await expect
      .poll(() => BAND_ACTIONS.filter((selector) => !document.querySelector(`main ${selector}`)))
      .toEqual([]);
    for (const selector of BAND_ACTIONS) {
      const action = document.querySelector(`main ${selector}`)!;
      expect(restingLook(action), selector).toEqual(probeLook(action, "outlined", "sm"));
      expect(action.querySelector("svg"), selector).not.toBeNull();
    }
  });

  test.each(THEMES)("Manage is bordered with an icon on a banded page only, in %s", async (theme) => {
    await renderInRouter(
      <>
        <div data-banded="">
          <AllergiesRegion groupId="g" state={{ kind: "none" }} canWrite band />
        </div>
        <div data-listed="">
          <AllergiesRegion groupId="g" state={{ kind: "none" }} canWrite />
        </div>
      </>,
      { theme },
    );
    await expect.poll(() => document.querySelectorAll("[data-manage-allergies]").length).toBe(2);
    const banded = document.querySelector("[data-banded] [data-manage-allergies]")!;
    const listed = document.querySelector("[data-listed] [data-manage-allergies]")!;
    expect(restingLook(banded)).toEqual(probeLook(banded, "outlined", "sm"));
    expect(banded.querySelector("svg")).not.toBeNull();
    expect(restingLook(listed)).toEqual(probeLook(listed, "ghost", "xs"));
    expect(listed.querySelector("svg")).toBeNull();
  });

  test("a viewer sees their sections and the more-details line, still alternating", async () => {
    await openProfile({ role: "viewer" });
    await expect.poll(() => onPage() && bandNames().includes("Note for helpers")).toBe(true);
    expect(bandNames()).toEqual([
      "(header)",
      "Basics",
      "Location",
      "Allergies",
      "Conditions",
      "Note for helpers",
      "(band)",
    ]);
    await expect.element(getByCss("main [data-band]:last-child [data-viewer-more]")).toBeInTheDocument();
    expect(bandsAlternate()).toBe(true);
  });
});
