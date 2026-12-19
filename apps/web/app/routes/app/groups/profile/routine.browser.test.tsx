import { describe, expect, test } from "vitest";
import { fx, TEST_GROUP, hoursAgo } from "../../../../../test/fixtures";
import { found } from "../../../../../test/found";
import { getByCss } from "../../../../../test/locators";
import { JUNE, openProfile, sections, errorOf, PROFILE_URL, rowsFor, sheetUrl } from "./profileWorld";
import { page, userEvent } from "vitest/browser";
import { bandNames, bandsAlternate } from "../../../../../test/bands";
import { renderInRouter } from "../../../../../test/device";
import { AllergiesRegion } from "~/components/medications";
import { buttonClass } from "~/components/ui/buttonClass";

describe("routine band", () => {
  // The profile's "Daily routine" band: each filled field under its label in
  // the fixed order (meals, mobility, sleep, likes, dislikes), text kept with
  // its line breaks, blanks left out, no edit control of its own. Empty, a
  // viewer sees no band and a writer the line saying what to add. It reads the
  // device's copy, so it shows offline too. The routine fields arrive the way
  // sync brings them: a recipient row with the fields set.

  const ROUTINE = {
    routineMeals: "Oatmeal at 8.\nSoft foods; no nuts.",
    routineMobility: "Walker indoors, wheelchair for outings.",
    routineSleep: "   ",
    likes: "Crossword puzzles, big band records",
    dislikes: "Loud television",
  };

  const band = () => document.querySelector<HTMLElement>('main [data-section="routine"]');
  const lines = () =>
    [...document.querySelectorAll<HTMLElement>("main [data-section=routine] [data-routine]")].map((el) => ({
      id: el.dataset.routine,
      label: el.querySelector("dt")?.textContent?.trim(),
      value: el.querySelector("dd")?.textContent,
    }));

  const FILLED_LINES = [
    { id: "routineMeals", label: "Meals", value: ROUTINE.routineMeals },
    { id: "routineMobility", label: "Mobility", value: ROUTINE.routineMobility },
    { id: "likes", label: "Likes", value: ROUTINE.likes },
    { id: "dislikes", label: "Dislikes", value: ROUTINE.dislikes },
  ];

  describe("the daily routine band", () => {
    test("a viewer sees no band when empty, then each filled field under its label, in order, after the note, with no edit control", async () => {
      const device = await openProfile({ role: "viewer" });
      await expect.poll(() => sections().includes("note")).toBe(true);
      expect(band()).toBeNull();
      await device.sync(fx.recipient({ ...JUNE, ...ROUTINE }));
      await expect.poll(lines).toEqual(FILLED_LINES);
      await expect.element(getByCss('main [data-section="routine"] h2')).toHaveTextContent("Daily routine");
      const meals = await found(() => band()?.querySelector("dd"));
      expect(getComputedStyle(meals).whiteSpace).toBe("pre-line");
      expect(sections().indexOf("routine")).toBe(sections().indexOf("note") + 1);
      expect(band()?.querySelector("a, button")).toBeNull();
    });

    const ADD_LINE = "No routine yet. Add how they eat, get around and sleep";

    test("offline, a caretaker sees the band with what to add, and it still shows the routine once it arrives", async () => {
      const device = await openProfile({ role: "caretaker", connected: false });
      await expect.poll(() => sections().includes("routine")).toBe(true);
      expect(lines()).toEqual([]);
      await expect.poll(() => band()?.textContent).toContain(ADD_LINE);
      await device.sync(fx.recipient({ ...JUNE, ...ROUTINE }));
      await expect.poll(lines).toEqual(FILLED_LINES);
    });
  });
});

describe("routine edit", () => {
  // The daily routine in the Basics sheet: its fields start from the device's
  // copy, a save sends the routine fields that changed (an emptied one as null)
  // and the sheet reopens with them, one another member changed while it was open
  // and left alone isn't sent, and text over a field's limit is refused
  // on that field. The parsing rules are in basicsFormData.test.ts; the
  // routine's lines on the page are recipientDisplay's.

  const LIKES = "Crosswords, the radio in the morning, peppermint tea.";
  const DISLIKES = "Loud television; being rushed at mealtimes.";
  const MEALS = "Small breakfast at 8; soft foods; lunch is the main meal.";

  const field = (name: string) => getByCss(`[role=dialog] [name="${name}"]`);
  const textbox = (name: string) => page.getByRole("textbox", { name, exact: true });

  /** A caretaker's profile with likes and dislikes already filled in, synced from the server. */
  const openWithRoutine = async () => {
    const device = await openProfile({ role: "caretaker" });
    Object.assign(device.server.recipient, { likes: LIKES, dislikes: DISLIKES });
    await device.sync(rowsFor(device.server, "caretaker"));
    await device.settle();
    return device;
  };

  const openSheet = async () => {
    await userEvent.click(page.getByRole("link", { name: "Edit profile" }));
    await expect.element(page.getByRole("dialog", { name: "Edit profile" })).toBeVisible();
  };

  describe("the daily routine in the Basics sheet", () => {
    test("text over a field's limit shows its error, takes focus, and saves nothing; a caretaker then fills meals and clears likes; only those are sent, and the sheet reopens with them", async () => {
      const device = await openWithRoutine();
      await openSheet();
      await expect
        .element(getByCss("[role=dialog] [data-routine-fields] legend"))
        .toHaveTextContent("Daily routine");
      const labels = [...document.querySelectorAll("[role=dialog] [data-routine-fields] textarea")].map(
        (el) => document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim(),
      );
      expect(labels).toEqual(["Meals", "Mobility", "Sleep", "Likes", "Dislikes"]);
      await expect.element(textbox("Likes")).toHaveValue(LIKES);
      await expect.element(textbox("Dislikes")).toHaveValue(DISLIKES);
      await expect.element(textbox("Meals")).toHaveValue("");

      await userEvent.fill(textbox("Sleep"), "x".repeat(501));
      await userEvent.click(page.getByRole("button", { name: "Save" }));
      await expect.element(field("routineSleep")).toHaveAttribute("aria-invalid", "true");
      expect(errorOf(field("routineSleep").query())).toBe("Use 500 characters or fewer.");
      await expect.element(field("routineSleep")).toHaveFocus();
      expect(device.calls.of("careGroup.updateRecipient")).toEqual([]);
      expect(device.server.recipient).not.toHaveProperty("routineSleep");
      await userEvent.fill(textbox("Sleep"), "");

      await userEvent.fill(textbox("Meals"), MEALS);
      await userEvent.fill(textbox("Likes"), "");
      await userEvent.click(page.getByRole("button", { name: "Save" }));
      await expect.poll(device.location).toBe(PROFILE_URL);
      await expect.poll(() => document.querySelector("[role=dialog]")).toBeNull();

      const [sent] = device.calls.of("careGroup.updateRecipient") as Record<string, unknown>[];
      expect(device.calls.of("careGroup.updateRecipient")).toHaveLength(1);
      expect(sent).toMatchObject({ groupId: TEST_GROUP.id, routineMeals: MEALS, likes: null });
      for (const unchanged of ["routineMobility", "routineSleep", "dislikes"])
        expect(sent).not.toHaveProperty(unchanged);
      expect(device.server.recipient).toMatchObject({ routineMeals: MEALS, likes: null, dislikes: DISLIKES });

      await device.settle();
      await openSheet();
      await expect.poll(device.location).toBe(sheetUrl("basics"));
      await expect.element(textbox("Meals")).toHaveValue(MEALS);
      await expect.element(textbox("Likes")).toHaveValue("");
      await expect.element(textbox("Dislikes")).toHaveValue(DISLIKES);
    });

    test("a routine field another member changed while the sheet was open, left alone, isn't sent back", async () => {
      const device = await openWithRoutine();
      await openSheet();
      await expect.element(textbox("Dislikes")).toHaveValue(DISLIKES);

      const theirs = "Cold rooms; loud television.";
      Object.assign(device.server.recipient, { dislikes: theirs });
      await device.sync(rowsFor(device.server, "caretaker"));
      await device.settle();

      await userEvent.fill(textbox("Meals"), MEALS);
      await userEvent.click(page.getByRole("button", { name: "Save" }));
      await expect.poll(device.location).toBe(PROFILE_URL);

      const [sent] = device.calls.of("careGroup.updateRecipient") as Record<string, unknown>[];
      expect(sent).toMatchObject({ routineMeals: MEALS });
      expect(sent).not.toHaveProperty("dislikes");
      expect(device.server.recipient).toMatchObject({ routineMeals: MEALS, dislikes: theirs, likes: LIKES });
    });
  });
});

describe("profile bands", () => {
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
});
