import { beforeEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import {
  entryMember,
  hoursAgo,
  fx,
  recordTag,
  symptomType,
  tag,
  TEST_USER,
} from "../../../../../test/fixtures";
import {
  chooseAuthorAvatars,
  activeChip,
  activeChips,
  authorOf,
  chip,
  chipLabel,
  chips,
  clearAllButton,
  closeFilters,
  currentChips,
  filterButton,
  iconOf,
  LONG_NOTE,
  openFilters,
  openTimeline as openWorld,
  pressedIn,
  PRIMARY_VISIT,
  rowKinds,
  rowOf,
  rows,
  rowWith,
  SAM,
  SAM_SYMPTOM,
  sheetChip,
  sheetChips,
  showButton,
  tapAt,
  TIMELINE_URL,
  unfold,
  world,
} from "./timelineWorld";
import { found, waitUntil } from "../../../../../test/found";
import { fastMotion, realMotion } from "../../../../../test/motion";
import { emptyTimelineText } from "~/lib/timeline/entryLabels";
import { dayKeyIn } from "~/lib/timeline/timelineDays";

// The timeline's filters on the test device (from phase2.mjs: kindIconFilters,
// authorFilters and vitalTypeFilters): the kind icon and the author control
// as links, the Filter button and its shared sheet (Kind with its nested
// types, When, Logged by, Involved, Tag, the footer's count and Clear all),
// the removable chips, both
// filters together, the empty state, the keyboard, rows, writer
// and viewer. The device is offline throughout, so
// "offline: both filters" is every test here. The URLs are
// timelineFilters.test.ts's.

/** The timeline on two days of entries before today's: every kind and both authors, and a third of the rows to draw. */
const openTimeline = (options: Parameters<typeof openWorld>[0] = {}) =>
  openWorld({ fixtures: world(10), ...options });

const KNOWN = [
  "Show only notes",
  "Show only symptoms",
  "Show only events",
  "Show only vitals",
  "Show only doses",
  "Show only medication changes",
];
const vitalsLine = () => document.querySelector('[data-today-row="vitals"]')?.textContent;
const authorChip = () => activeChip("author");
/** The kind's chip: the first one that isn't the author's. */
const kindChip = () => activeChips().find((a) => a.dataset.activeFilter !== "author");
const SYMPTOMS = "Symptoms: clear this filter";
const samLink = () =>
  rows()
    .map(authorOf)
    .find((a) => a?.getAttribute("aria-label") === "Show only Sam Okafor's entries")!;
const BY_SAM = "Logged by: Sam Okafor: clear this filter";
const SAM_NAME = "Sam Okafor";

// The rows' author avatars on (unset, they're off): these tests read them.
beforeEach(() => chooseAuthorAvatars());

describe("the kind icon", () => {
  // As a viewer: the tests below are an owner's.
  test.each(["viewer"] as const)(
    "%s: every icon is a named link; a symptom's shows only symptoms, with its chip; the chip clears it; every author is a named link; one tap shows only theirs, with their chip and avatar",
    async (role) => {
      const device = await openTimeline({ role });
      await waitUntil(() => rows().length > 0);
      const names = rows().map((li) => iconOf(li)?.getAttribute("aria-label") ?? "none");
      expect(names.every((n) => KNOWN.includes(n))).toBe(true);

      await userEvent.click(await found(() => iconOf(rowOf("Symptom")!)));
      await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom`);
      await expect.poll(rowKinds).toBe("Symptom: ");
      expect(currentChips()).toBe(SYMPTOMS);

      await userEvent.click(await found(kindChip));
      await expect.poll(() => device.location()).toBe(TIMELINE_URL);
      await expect.poll(() => rowKinds().split(",").length).toBeGreaterThan(1);
      expect(currentChips()).toBe("");

      expect(
        rows().every((li) => /^Show only .+'s entries$/.test(authorOf(li)?.getAttribute("aria-label") ?? "")),
      ).toBe(true);
      await userEvent.click(samLink());
      await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?author=${SAM.id}`);
      await expect.poll(() => new Set(rows().map((li) => authorOf(li).dataset.author)).size).toBe(1);
      expect(authorOf(await found(() => rows()[0])).dataset.author).toBe(SAM.id);
      expect(currentChips()).toBe(BY_SAM);
      expect(authorChip()?.querySelector("[aria-hidden]")?.textContent?.trim()).toBe("SO");
    },
  );

  test("an old ?kind=symptom&symptom=… link opens with those chips on, and a second tap on the symptom leaves its kind; a second kind in the sheet shows both, and Symptoms off leaves events; the footer's count is the rows the timeline lists, before and after a change; a tap on an event opens it, and Back keeps the filter", async () => {
    const dizzy = symptomType("Dizzy when standing");
    const device = await openTimeline({
      query: `?kind=symptom&symptom=${dizzy.id}`,
      fixtures: [world(10), dizzy],
    });
    await expect.poll(() => rows().length).toBe(1);
    expect(rowKinds()).toBe("Symptom: ");

    await openFilters();
    expect(chip("Symptoms").getAttribute("aria-pressed")).toBe("true");
    await expect.poll(() => pressedIn("Symptom")).toEqual(["Dizzy when standing"]);
    const shownCount = () => Number(/\d+/.exec(showButton()?.textContent ?? "")?.[0]);
    await expect.poll(shownCount).toBe(1);
    // A second kind beside the one symptom: the other symptoms stay out, and the count is of both.
    await userEvent.click(chip("Events"));
    await expect.poll(() => rowKinds().split(",").sort()).toEqual(["Event: ", "Symptom: "]);
    const symptoms = () =>
      rows().filter((li) => iconOf(li)?.getAttribute("aria-label") === "Show only symptoms");
    expect(symptoms()).toHaveLength(1);
    await expect.poll(shownCount).toBe(rows().length);
    await userEvent.click(chip("Events"));
    await expect.poll(shownCount).toBe(1);
    await userEvent.click(await found(() => sheetChip("Symptom", "Dizzy when standing")));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom`);
    await expect.poll(() => rows().length).toBeGreaterThan(1);
    expect(rowKinds()).toBe("Symptom: ");
    expect(currentChips()).toBe(SYMPTOMS);
    await userEvent.click(chip("Events"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom&kind=event`);
    await expect.poll(() => rowKinds().split(",").sort()).toEqual(["Event: ", "Symptom: "]);
    await expect.poll(shownCount).toBe(rows().length);
    await userEvent.click(chip("Symptoms"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=event`);
    await expect.poll(rowKinds).toBe("Event: ");
    expect(chip("Events").getAttribute("aria-pressed")).toBe("true");
    await closeFilters();

    // A tap elsewhere on the row (its text), not on a link.
    await tapAt(() => rowOf("Event")?.querySelector("p"));
    await expect.poll(() => device.location()).toMatch(/\/entries\/[0-9a-f-]{36}$/);
    await userEvent.click(device.screen.getByRole("button", { name: "Go back" }));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=event`);
    await expect.poll(rowKinds).toBe("Event: ");
    expect(currentChips()).toBe("Events: clear this filter");
  });

  test("keyboard: Tab from a row's open link reaches its icon, named; Enter filters; Tab on reaches the author control; Enter adds it", async () => {
    const device = await openTimeline();
    await waitUntil(() => !!rowOf("Note"));
    const note = rowOf("Note")!;
    note.querySelector<HTMLAnchorElement>('a[aria-label^="Open"]')!.focus();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(iconOf(note));
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Show only notes");
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=note`);
    await expect.poll(rowKinds).toBe("Note: ");

    const li = await found(() => rowOf("Note"));
    const author = authorOf(li).dataset.author;
    iconOf(li).focus();
    // Past More (when clamped), the copy link and the ⋯ menu, in reading order.
    for (let i = 0; i < 4 && document.activeElement !== authorOf(li); i++) await userEvent.keyboard("{Tab}");
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Show only .+'s entries$/);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=note&author=${author}`);
  });

  test("tapped while a day jump loads, the icon and then the author keep the day and each other; Undo takes back the author alone", async () => {
    // Entries on the day jumped to, three days back, and before it.
    const device = await openTimeline({ fixtures: world(30) });
    const symptom = await found(() => rowOf("Symptom"));
    const day = dayKeyIn(hoursAgo(72), Intl.DateTimeFormat().resolvedOptions().timeZone);
    await userEvent.click(device.screen.getByRole("button", { name: "Go to a day", exact: true }));
    const input = await found(() => document.querySelector<HTMLInputElement>("[data-day-picker] input"));
    await userEvent.fill(input, day);
    // In one task, so both taps always land while the jump's loader runs.
    input.form?.requestSubmit();
    iconOf(symptom).click();
    authorOf(symptom).click();
    await waitUntil(() => !!authorChip(), "the author's chip");
    const params = () => Object.fromEntries(new URL(device.location(), location.origin).searchParams);
    expect(params()).toEqual({ kind: "symptom", author: SAM.id, day });

    const undos = device.screen.getByRole("button", { name: "Undo", exact: true });
    // The newest toast comes first.
    await userEvent.click(undos.first());
    await expect.poll(params).toEqual({ kind: "symptom", day });
  });
});

describe("the author filter", () => {
  test('then a kind on top; the same author again changes nothing; with both filters on, an event\'s "with …" line still shows', async () => {
    const device = await openTimeline();
    await waitUntil(() => rows().length > 0);
    const vitals = vitalsLine();
    await userEvent.click(samLink());
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?author=${SAM.id}`);
    expect(vitalsLine()).toBe(vitals); // The Today card's vitals ignore the author filter.

    await userEvent.click(await found(() => iconOf(rowOf("Symptom")!)));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom&author=${SAM.id}`);
    await expect.poll(rowKinds).toBe("Symptom: ");
    expect(currentChips()).toBe(`${SYMPTOMS},${BY_SAM}`);

    const count = rows().length;
    await userEvent.click(samLink());
    await device.settle();
    expect(device.location()).toBe(`${TIMELINE_URL}?kind=symptom&author=${SAM.id}`);
    expect(rows().length).toBe(count);

    await openFilters();
    await userEvent.click(chip("Events"));
    await userEvent.click(chip("Symptoms"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=event&author=${SAM.id}`);
    await closeFilters();
    await expect.poll(rowKinds).toBe("Event: ");
    const li = rows().find((r) => r.textContent?.includes(PRIMARY_VISIT.row.title as string))!;
    expect(li.querySelectorAll("[data-with] [data-with-name]").length).toBe(2);
    expect(li.querySelector("[data-with-more]")?.textContent?.trim()).toBe("+1");
  });

  test("a filter with no matches says so, and the chips stay", async () => {
    // The signed-in user wrote no symptoms.
    const device = await openTimeline({ query: `?kind=symptom&author=${TEST_USER.id}` });
    await expect
      .element(device.screen.getByText(emptyTimelineText({ kinds: ["symptom"], authors: [TEST_USER.name] })))
      .toBeVisible();
    expect(rows().length).toBe(0);
    expect(currentChips()).toBe(`${SYMPTOMS},Logged by: ${TEST_USER.name}: clear this filter`);
  });
});

describe("the Filter button and its sheet", () => {
  const types = () => sheetChips("Vital type");
  const typeChip = (label: string) => types().find((b) => b.textContent?.trim() === label)!;
  /** The button's name: "Filter", or "Filter, N on" (its badge shows N). */
  const buttonName = () => filterButton().getAttribute("aria-label");
  const badge = () => filterButton().querySelector("[data-count]")?.textContent ?? null;
  const chipRow = () => document.querySelector("[data-active-filters] ul");
  const labels = (title: string) => sheetChips(title).map(chipLabel);
  const pressed = (el: Element | undefined) => el?.getAttribute("aria-pressed") === "true";
  const ofKind = (label: string) =>
    rows().filter((li) => li.querySelector(".sr-only")?.textContent === `${label}: `);

  test("Vitals, then Blood pressure under it: both apply at once, the button counts 1 section, the type's chip stands for its kind; Show closes it, focus back on the button; Doses on beside it lists every dose and only that vital type", async () => {
    const med = fx.medication({ name: "Quinapril" });
    const doses = [1, 2].map((d) => fx.dose({ medicationId: med.id, occurredAt: hoursAgo(d) }));
    const device = await openTimeline({ fixtures: [world(10), med, ...doses] });
    await waitUntil(() => rows().length > 0);
    await openFilters();
    expect(device.screen.getByRole("dialog", { name: "Filter entries" }).element()).toBeTruthy();
    expect(chips().some(pressed)).toBe(false);
    expect(types()).toEqual([]);

    await userEvent.click(chip("Vitals"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=vital`);
    await expect.poll(() => types().map((b) => b.textContent?.trim())).toContain("Blood pressure");
    expect(types().some(pressed)).toBe(false);

    await userEvent.click(typeChip("Blood pressure"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=vital&vital=bloodPressure`);
    await expect.poll(() => rows().length).toBe(1);
    expect(rows()[0]?.textContent).toMatch(/BP \d+\/\d+\smmHg/);
    expect(pressed(typeChip("Blood pressure"))).toBe(true);

    await closeFilters();
    expect(document.activeElement).toBe(filterButton());
    expect(buttonName()).toBe("Filter, 1 on");
    expect(activeChips().map((a) => a.textContent?.trim())).toEqual(["Blood pressure"]);

    await openFilters();
    await userEvent.click(chip("Doses"));
    await expect
      .poll(() => device.location())
      .toBe(`${TIMELINE_URL}?kind=vital&kind=dose&vital=bloodPressure`);
    await expect.poll(() => ofKind("Dose").length).toBe(2);
    expect(ofKind("Vitals").length).toBe(1);
    expect(rows().length).toBe(3);
  });

  test("two tags show the entries carrying either; Logged by lists the members; Involved the members and the group's typed names, and a typed name shows its entries; a When preset narrows without a search", async () => {
    const urgent = tag("Urgent");
    const knee = tag("Knee");
    const robin = entryMember(PRIMARY_VISIT.id, "going", { name: "Robin Lowe" });
    const tenDays = fx.note({ occurredAt: hoursAgo(24 * 10), text: "Ten days back" });
    const device = await openTimeline({
      fixtures: [
        world(10),
        urgent,
        knee,
        recordTag(urgent.id, LONG_NOTE.id),
        recordTag(knee.id, SAM_SYMPTOM.id),
        robin,
        tenDays,
      ],
    });
    await waitUntil(() => rows().length > 0);
    await openFilters();
    await unfold("tag");
    await userEvent.click(await found(() => sheetChip("Tag", "Knee")));
    await expect.poll(() => rows().length).toBe(1);
    await userEvent.click(await found(() => sheetChip("Tag", "Urgent")));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?tag=${knee.id}&tag=${urgent.id}`);
    await expect.poll(() => rows().length).toBe(2);
    expect(rowWith("Dizzy when standing")).toBeDefined();
    await userEvent.click(await found(clearAllButton));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);

    await unfold("author");
    await expect.poll(() => labels("Logged by")).toEqual(expect.arrayContaining([SAM_NAME, TEST_USER.name]));
    await unfold("with");
    await expect
      .poll(() => labels("Involved"))
      .toEqual(expect.arrayContaining([SAM_NAME, TEST_USER.name, "Robin Lowe"]));

    // A typed name rides in the URL folded, as it matches.
    await userEvent.click(await found(() => sheetChip("Involved", "Robin Lowe")));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?with=robin+lowe`);
    await expect.poll(() => rows().length).toBe(1);
    expect(rows()[0]?.textContent).toContain(PRIMARY_VISIT.row.title as string);

    await userEvent.click(await found(clearAllButton));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);

    await unfold("when");
    await userEvent.click(await found(() => sheetChip("When", "Last 7 days")));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?when=7d`);
    await expect.poll(() => !!rowWith("Ten days back")).toBe(false);
    expect(rows().length).toBeGreaterThan(0);
  });

  test("a cold link's button is “Filter, 2 on” with a badge of 2 (B-617), and its vital type is pressed in the sheet; removing a chip updates the URL and the count; the vital type's chip leaves its kind's; with nothing on it's “Filter”, icon-only, one circle with the date button, and no chip row until a filter is set; a row's kind icon has the kit's button feel and filters without opening the entry (B-617)", async () => {
    const device = await openTimeline({ query: `?kind=vital&author=${SAM.id}&vital=bloodPressure` });
    await waitUntil(() => activeChips().length === 2);
    expect(buttonName()).toBe("Filter, 2 on");
    expect(badge()).toBe("2");
    expect(filterButton().getAttribute("title")).toBe("Filter, 2 on");
    expect(filterButton().querySelector("[data-count]")?.getAttribute("aria-hidden")).toBe("true");
    await openFilters();
    await expect.poll(() => pressedIn("Vital type")).toEqual(["Blood pressure"]);
    await closeFilters();

    await userEvent.click(
      await found(() => activeChips().find((a) => a.textContent?.trim() === "Blood pressure")),
    );
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=vital&author=${SAM.id}`);
    await expect.poll(buttonName).toBe("Filter, 2 on");
    expect(currentChips()).toBe(`Vitals: clear this filter,${BY_SAM}`);

    await userEvent.click(device.screen.getByRole("button", { name: BY_SAM }));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=vital`);
    await expect.poll(buttonName).toBe("Filter, 1 on");

    await userEvent.click(device.screen.getByRole("button", { name: "Vitals: clear this filter" }));
    await expect.poll(() => device.location()).toBe(TIMELINE_URL);
    await expect.poll(buttonName).toBe("Filter");
    expect(chipRow()).toBeNull();

    // With nothing on, at phone width.
    const named = (name: string) => device.screen.getByRole("button", { name, exact: true });
    await expect.element(named("Filter")).toBeVisible();
    expect(named("Filter").element()).toBe(filterButton());
    expect(filterButton().getAttribute("aria-haspopup")).toBe("dialog");
    expect(filterButton().textContent?.trim()).toBe("");
    expect(badge()).toBeNull();
    const dayButton = device.screen.getByRole("button", { name: "Go to a day" }).element();
    const [d, f] = [dayButton, filterButton()].map((el) => el.getBoundingClientRect()) as [DOMRect, DOMRect];
    expect([f.width, f.height]).toEqual([d.width, d.height]);
    expect(getComputedStyle(filterButton()).borderRadius).toBe(getComputedStyle(dayButton).borderRadius);
    expect(chipRow()).toBeNull();
    expect(chips()).toEqual([]);

    // A row's kind icon has the kit's button feel (B-617), at the press's real length.
    const note = await found(() => rowOf("Note"));
    const icon = iconOf(note);
    realMotion();
    expect(icon.classList).toContain("motion-press");
    expect(getComputedStyle(icon).transitionDuration.split(",").map(parseFloat)).toContain(0.12);
    expect(getComputedStyle(icon).zIndex).toBe("10");
    expect(authorOf(note).classList).toContain("motion-press");
    const rest = getComputedStyle(icon).boxShadow;
    await userEvent.hover(icon);
    await expect.poll(() => getComputedStyle(icon).boxShadow).not.toBe(rest);
    fastMotion();

    // It filters without opening the entry.
    await userEvent.click(icon);
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=note`);
    await expect.poll(buttonName).toBe("Filter, 1 on");
    expect(chipRow()?.checkVisibility()).toBe(true);
    await expect.poll(rowKinds).toBe("Note: ");
    await device.settle();
    expect(device.location()).toBe(`${TIMELINE_URL}?kind=note`);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  test("Clear all takes off every choice but the search; Escape closes the sheet, focus back on the button", async () => {
    // With the search index on, a `?q=` load reads it at once, not after the loader's wait for an index.
    const device = await openTimeline({
      query: `?kind=vital&author=${SAM.id}&q=reading&when=7d&vital=weight&with=Robin`,
      search: true,
    });
    await openFilters();
    await userEvent.click(await found(clearAllButton));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?q=reading`);
    await expect.poll(() => pressed(chip("Vitals"))).toBe(false);
    expect(types()).toEqual([]);

    await userEvent.keyboard("{Escape}");
    await waitUntil(() => !document.querySelector('[role="dialog"]'), "the sheet to close");
    await expect.poll(() => document.activeElement).toBe(filterButton());
    expect(buttonName()).toBe("Filter");
    // The search stays, shown in its field (no chip stands for it).
    expect(chipRow()).toBeNull();
    expect(document.querySelector<HTMLInputElement>("[data-search-field]")?.value).toBe("reading");
  });
});
