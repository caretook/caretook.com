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
  openTimeline,
  pressedIn,
  PRIMARY_VISIT,
  rowKinds,
  rowOf,
  rows,
  rowWith,
  SAM,
  SAM_SYMPTOM,
  setView,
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
// filters together, the empty state, the keyboard, rows and cards, writer
// and viewer. The device is offline throughout, so
// "offline: both filters" is every test here. The URLs are
// timelineFilters.test.ts's.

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

  test("a reload keeps the filter; a second kind in the sheet shows both, and Symptoms off leaves events; a tap on an event opens it, and Back keeps the filter", async () => {
    const device = await openTimeline({ query: "?kind=symptom" });
    await expect.poll(rowKinds).toBe("Symptom: ");
    expect(currentChips()).toBe(SYMPTOMS);

    await openFilters();
    expect(chip("Symptoms").getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(chip("Events"));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom&kind=event`);
    await expect.poll(() => rowKinds().split(",").sort()).toEqual(["Event: ", "Symptom: "]);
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
    await device.settle();

    const li = await found(() => rowOf("Note"));
    const author = authorOf(li).dataset.author;
    iconOf(li).focus();
    // Past More (when clamped), the copy link and the ⋯ menu, in reading order.
    for (let i = 0; i < 4 && document.activeElement !== authorOf(li); i++) await userEvent.keyboard("{Tab}");
    expect(document.activeElement?.getAttribute("aria-label")).toMatch(/^Show only .+'s entries$/);
    await userEvent.keyboard("{Enter}");
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=note&author=${author}`);
  });

  test("cards: the author's avatar is the control, as on rows, and the same icon filters", async () => {
    const device = await openTimeline();
    await waitUntil(() => rows().length > 0);
    await setView("Full");
    expect(samLink().getAttribute("aria-label")).toBe("Show only Sam Okafor's entries");
    expect(samLink().closest("[data-row-footer]")).not.toBeNull();
    await userEvent.click(samLink());
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?author=${SAM.id}`);
    expect(currentChips()).toBe(BY_SAM);
    await userEvent.click(await found(() => iconOf(rowOf("Symptom")!)));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom&author=${SAM.id}`);
    await expect.poll(rowKinds).toBe("Symptom: ");
    expect(currentChips()).toBe(`${SYMPTOMS},${BY_SAM}`);
  });

  test("tapped while a day jump loads, the icon and then the author keep the day and each other; Undo takes back the author alone", async () => {
    const device = await openTimeline();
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
  test("then a kind on top; the author chip clears only the author, the kind chip only the kind; the same author again changes nothing", async () => {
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

    await userEvent.click(await found(authorChip));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom`);
    expect(currentChips()).toBe(SYMPTOMS);
    expect(authorChip()).toBeNull();

    await userEvent.click(samLink());
    // Wait for the author to apply: under load, the kind chip's link was read before it did and dropped the author too.
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?kind=symptom&author=${SAM.id}`);
    await device.settle();
    await userEvent.click(await found(kindChip));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?author=${SAM.id}`);
    expect(currentChips()).toBe(BY_SAM);
    await expect.poll(() => rowKinds().split(",").length).toBeGreaterThan(1);

    const count = rows().length;
    await userEvent.click(samLink());
    await device.settle();
    expect(device.location()).toBe(`${TIMELINE_URL}?author=${SAM.id}`);
    expect(rows().length).toBe(count);
  });

  test('with both filters on, an event\'s "with …" line still shows', async () => {
    await openTimeline({ query: `?kind=event&author=${SAM.id}` });
    await waitUntil(() => rows().length > 0);
    const li = rows().find((r) => r.textContent?.includes(PRIMARY_VISIT.row.title as string))!;
    expect(li.querySelectorAll("[data-with] [data-with-name]").length).toBe(2);
    expect(li.querySelector("[data-with-more]")?.textContent?.trim()).toBe("+1");
  });

  test("a wrapped name in the with line keeps its comma on its last word's line (B-2879)", async () => {
    const visit = fx.event({ title: "Discharge planning", occurredAt: hoursAgo(1) });
    // Both long enough to wrap, so whichever comes first has the comma.
    const north = fx.provider({ name: "Northern Valley Regional Rehabilitation and Home Nursing Center" });
    const south = fx.provider({ name: "Southern Valley Regional Rehabilitation and Home Nursing Center" });
    await openTimeline({
      fixtures: [world(0), visit, north, south, fx.link(visit.id, north.id), fx.link(visit.id, south.id)],
    });
    const names = () => [
      ...(rowWith("Discharge planning")?.querySelectorAll<HTMLElement>("[data-with-name]") ?? []),
    ];
    await waitUntil(() => names().length === 2, "both names");
    const [first, last] = names() as [HTMLElement, HTMLElement];
    const lines = [...first.getClientRects()];
    expect(lines.length).toBeGreaterThan(1);
    const range = document.createRange();
    range.setStartAfter(first);
    range.setEndBefore(last);
    expect(range.toString()).toBe(", ");
    // The comma's own box: the first text after the name.
    const walker = document.createTreeWalker(first.closest("[data-with]")!, NodeFilter.SHOW_TEXT);
    walker.currentNode = first.lastChild!;
    const comma = document.createRange();
    const text = walker.nextNode()!;
    comma.setStart(text, 0);
    comma.setEnd(text, 1);
    expect(comma.toString()).toBe(",");
    const mark = comma.getBoundingClientRect();
    expect(mark.top).toBeCloseTo(lines.at(-1)!.top, 0);
    expect(mark.left).toBeCloseTo(lines.at(-1)!.right, 0);
  });

  test("a filter with no matches says so, and the chips stay", async () => {
    // The signed-in user wrote no symptoms.
    const device = await openTimeline({ query: `?kind=symptom&author=${TEST_USER.id}` });
    await expect.element(device.screen.getByText(emptyTimelineText("symptom", TEST_USER.name))).toBeVisible();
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
    const device = await openTimeline({ fixtures: [world(), med, ...doses] });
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
    expect(rows()[0]?.textContent).toMatch(/BP \d+\/\d+ mmHg/);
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

  test("a When preset and a care period narrow without a search", async () => {
    const days = (d: number) => hoursAgo(24 * d);
    const tenDays = fx.note({ occurredAt: days(10), text: "Ten days back" });
    const fortyDays = fx.note({ occurredAt: days(40), text: "Forty days back" });
    const rehab = fx.period({ type: "rehab", startedAt: days(45) });
    const home = fx.period({ type: "home", startedAt: days(35) });
    const device = await openTimeline({ fixtures: [world(10), tenDays, fortyDays, rehab, home] });
    await waitUntil(() => rows().length > 0);
    await openFilters();
    await unfold("when");

    await userEvent.click(await found(() => sheetChip("When", "Last 7 days")));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?when=7d`);
    await expect.poll(() => !!rowWith("Ten days back")).toBe(false);
    expect(rows().length).toBeGreaterThan(0);

    await userEvent.click(await found(() => sheetChip("When", "Last 30 days")));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?when=30d`);
    await expect.poll(() => !!rowWith("Ten days back")).toBe(true);
    expect(rowWith("Forty days back")).toBeUndefined();

    await userEvent.click(
      await found(() => sheetChips("When").find((b) => b.textContent?.includes("Rehab"))),
    );
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?period=${rehab.id}`);
    await expect
      .poll(() => rows().map((li) => !!li.textContent?.includes("Forty days back")))
      .toEqual([true]);
  });

  test("Logged by lists the members; Involved the members and the group's typed names, and a typed name shows its entries", async () => {
    const robin = entryMember(PRIMARY_VISIT.id, "going", { name: "Robin Lowe" });
    const device = await openTimeline({ fixtures: [world(10), robin] });
    await waitUntil(() => rows().length > 0);
    await openFilters();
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

    await userEvent.click(await found(() => sheetChip("Logged by", SAM_NAME)));
    await expect.poll(() => device.location()).toBe(`${TIMELINE_URL}?author=${SAM.id}&with=robin+lowe`);
    expect(rows().length).toBe(1);
  });

  test("two tags show the entries carrying either", async () => {
    const urgent = tag("Urgent");
    const knee = tag("Knee");
    const device = await openTimeline({
      fixtures: [
        world(10),
        urgent,
        knee,
        recordTag(urgent.id, LONG_NOTE.id),
        recordTag(knee.id, SAM_SYMPTOM.id),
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
  });

  test("an old ?kind=symptom&symptom=… link opens with those chips on; the footer's count is the rows the timeline lists, before and after a change", async () => {
    const dizzy = symptomType("Dizzy when standing");
    await openTimeline({ query: `?kind=symptom&symptom=${dizzy.id}`, fixtures: [world(10), dizzy] });
    await expect.poll(() => rows().length).toBe(1);
    await openFilters();
    expect(pressed(chip("Symptoms"))).toBe(true);
    await expect.poll(() => pressedIn("Symptom")).toEqual(["Dizzy when standing"]);
    const shownCount = () => Number(/\d+/.exec(showButton()?.textContent ?? "")?.[0]);
    await expect.poll(shownCount).toBe(rows().length);
    await userEvent.click(chip("Notes"));
    await expect.poll(() => rowKinds().split(",").sort()).toEqual(["Note: ", "Symptom: "]);
    await expect.poll(shownCount).toBe(rows().length);
  });

  test("a cold link's vital type is pressed in the sheet; removing a chip updates the URL and the count; the vital type's chip leaves its kind's", async () => {
    const device = await openTimeline({ query: `?kind=vital&author=${SAM.id}&vital=bloodPressure` });
    await waitUntil(() => activeChips().length === 2);
    expect(buttonName()).toBe("Filter, 2 on");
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

  test("icon-only, one circle with the date button: “Filter” with nothing on and no chip row at phone width until a filter is set; a row's kind icon has the kit's button feel and filters without opening the entry (B-617); with a kind and an author, “Filter, 2 on”, the kit's IconButton with a badge of 2 (B-617); it opens the sheet", async () => {
    const device = await openTimeline({ width: 420 });
    await waitUntil(() => rows().length > 0);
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

    await device.screen.unmount();
    const filtered = await openTimeline({ width: 420, query: `?kind=symptom&author=${SAM.id}` });
    await waitUntil(() => activeChips().length === 2);
    const button = filtered.screen.getByRole("button", { name: "Filter, 2 on", exact: true });
    await expect.element(button).toBeVisible();
    expect(badge()).toBe("2");
    expect(filterButton().getAttribute("title")).toBe("Filter, 2 on");
    expect(filterButton().querySelector("[data-count]")?.getAttribute("aria-hidden")).toBe("true");
    await userEvent.click(button);
    await expect.element(filtered.screen.getByRole("dialog", { name: "Filter entries" })).toBeVisible();
    await closeFilters();
    expect(document.activeElement).toBe(filterButton());
  });
});
