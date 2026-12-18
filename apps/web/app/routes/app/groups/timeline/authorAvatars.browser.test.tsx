import { beforeEach, describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { at, fx, medicationPass, newId } from "../../../../../test/fixtures";
import { found, fixClock, stopsMoving, waitUntil } from "../../../../../test/found";
import { laTime, NOW, openPlanner, PLANNER_URL } from "../planner/plannerWorld";
import {
  chooseAuthorAvatars,
  chooseEasyMode,
  chooseViewOption,
  openTimeline,
  rows,
  rowWith,
  setView,
} from "./timelineWorld";

// Authors on the Timeline and Planner wear their member look: rows, pass rows,
// the read-only circles, the filter chip and the tooltip (easy mode's rows have none). The filter
// link, `data-author` and the screen-reader name stay; a former member stays
// neutral with initials.

const ROSA_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a41";
const IVO_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a42";
const FORMER_ID = "7e1c9a40-2b6d-4f3e-8a15-0c9d4e2f1a49";
const ROSA = fx.user({ id: ROSA_ID, name: "Rosa Delgado", avatarColor: "jade", avatarIcon: "bird" });
const IVO = fx.user({ id: IVO_ID, name: "Ivo Marsh" });
const FORMER = fx.user({ id: FORMER_ID, name: "Noor Haddad" });
const PEOPLE = [ROSA, fx.member({ userId: ROSA_ID }), IVO, fx.member({ userId: IVO_ID }), FORMER];

const minutesAgo = (m: number) => at(new Date(Date.now() - m * 60_000));
const NOTES = [
  fx.note({ occurredAt: minutesAgo(5), createdBy: ROSA_ID, text: "Rosa's walk note" }),
  fx.note({ occurredAt: minutesAgo(10), createdBy: IVO_ID, text: "Ivo's lunch note" }),
  fx.note({ occurredAt: minutesAgo(15), createdBy: FORMER_ID, text: "An older note" }),
];

const avatarIn = (el: Element | null | undefined) => el?.querySelector<HTMLElement>('[aria-hidden="true"]');
const expectRosa = (avatar: HTMLElement | null | undefined) => {
  expect(avatar?.dataset.avatarColor).toBe("jade");
  expect(avatar?.dataset.avatarIcon).toBe("bird");
  expect(avatar?.querySelector("svg")).not.toBeNull();
};

describe("on the Timeline", () => {
  beforeEach(() => chooseAuthorAvatars());

  test("rows, pass rows and cards show the author's look as their filter link; a former member stays neutral", async () => {
    const pass = medicationPass({ name: "Morning", time: "08:00" });
    const medication = fx.medication({ name: "Lisinopril" });
    const logId = newId();
    const dose = fx.dose({
      medicationId: medication.id,
      createdBy: ROSA_ID,
      occurredAt: minutesAgo(2),
      details: JSON.stringify({
        medicationId: medication.id,
        status: "given",
        amount: "1 tablet",
        passId: pass.id,
        passLogId: logId,
      }),
    });
    await openTimeline({ fixtures: [PEOPLE, NOTES, pass, medication, dose] });
    const link = await found(() =>
      rowWith("Rosa's walk note")?.querySelector<HTMLAnchorElement>("a[data-author]"),
    );
    expect(link.dataset.author).toBe(ROSA_ID);
    expect(link.getAttribute("aria-label")).toBe("Show only Rosa Delgado's entries");
    await waitUntil(() => avatarIn(link)?.dataset.avatarIcon === "bird", "Rosa's look");
    expectRosa(avatarIn(link));

    const ivo = avatarIn(rowWith("Ivo's lunch note")?.querySelector("a[data-author]"));
    expect(ivo?.hasAttribute("data-avatar-default")).toBe(true);
    expect(ivo?.textContent).toBe("IM");

    const former = avatarIn(
      await found(() =>
        rowWith("An older note")?.querySelector<HTMLAnchorElement>(`a[data-author="${FORMER_ID}"]`),
      ),
    );
    expect(former?.hasAttribute("data-avatar-neutral")).toBe(true);
    expect(former?.hasAttribute("data-avatar-color")).toBe(false);
    expect(former?.textContent).toMatch(/^[A-Z?]{1,2}$/);

    // A pass row.
    const passLink = await found(() =>
      document.querySelector(`[data-pass-log="${logId}"] a[data-author="${ROSA_ID}"]`),
    );
    expect(passLink.getAttribute("aria-label")).toBe("Show only Rosa Delgado's entries");
    await waitUntil(() => avatarIn(passLink)?.dataset.avatarIcon === "bird", "Rosa's look");
    expectRosa(avatarIn(passLink));

    // Cards (B-1015): the same filter link, in the row's footer.
    await setView("Full");
    const cardLink = await found(() =>
      rowWith("Rosa's walk note")?.querySelector<HTMLAnchorElement>(
        `[data-row-footer] a[data-author="${ROSA_ID}"]`,
      ),
    );
    expect(cardLink.getAttribute("aria-label")).toBe("Show only Rosa Delgado's entries");
    await waitUntil(() => avatarIn(cardLink)?.dataset.avatarIcon === "bird", "Rosa's look");
    expectRosa(avatarIn(cardLink));
  });

  test("easy mode's rows show no author at all", async () => {
    chooseEasyMode();
    await openTimeline({ fixtures: [PEOPLE, NOTES] });
    await waitUntil(() => !!rowWith("Rosa's walk note"), "Rosa's row");
    expect(document.querySelector("main [data-author]")).toBeNull();
  });

  test("the filter chip and the tooltip match the row", async () => {
    await openTimeline({ fixtures: [PEOPLE, NOTES], query: `?author=${ROSA_ID}`, width: 1280 });
    const chip = await found(() =>
      document.querySelector('button[aria-label="Logged by: Rosa Delgado: clear this filter"]'),
    );
    await waitUntil(() => avatarIn(chip)?.dataset.avatarIcon === "bird", "the chip's look");
    expectRosa(avatarIn(chip));

    const link = await found(() =>
      rowWith("Rosa's walk note")?.querySelector<HTMLAnchorElement>("a[data-author]"),
    );
    // A pointer press first: React Aria shows tooltips on hover only once the pointer is in use.
    await userEvent.click(await found(() => document.querySelector("section h3")));
    await stopsMoving(() => link);
    await userEvent.hover(link);
    const tip = await found(() => document.querySelector(`[data-author-tooltip="${ROSA_ID}"]`));
    expectRosa(avatarIn(tip));
    expect(tip.textContent).toContain("Rosa Delgado");
    await userEvent.unhover(link);
  });
});

describe("the author avatars setting", () => {
  /** How many entry rows (not pass logs) show an author. */
  const avatars = () =>
    rows().filter((li) => li.dataset.passLog === undefined && li.querySelector("a[data-author]")).length;
  const passLog = () => {
    const pass = medicationPass({ name: "Morning", time: "08:00" });
    const medication = fx.medication({ name: "Lisinopril" });
    const logId = newId();
    const dose = fx.dose({
      medicationId: medication.id,
      createdBy: ROSA_ID,
      occurredAt: minutesAgo(2),
      details: JSON.stringify({
        medicationId: medication.id,
        status: "given",
        amount: "1 tablet",
        passId: pass.id,
        passLogId: logId,
      }),
    });
    return { logId, fixtures: [pass, medication, dose] };
  };

  /** The round's row once it's in the given look, and its author link (none when hidden). */
  const roundIn = async (logId: string, look: "condensed" | "full") => {
    const li = await found(() =>
      document.querySelector<HTMLElement>(`[data-pass-log="${logId}"][data-look="${look}"]`),
    );
    return li.querySelector<HTMLAnchorElement>("a[data-author]");
  };

  test("unset: no avatar and no line for it on a row or a round, in Condensed and Full", async () => {
    const round = passLog();
    await openTimeline({ fixtures: [PEOPLE, NOTES, round.fixtures] });
    const row = await found(() => rowWith("Rosa's walk note"));
    expect(await roundIn(round.logId, "condensed")).toBeNull();
    expect(row.querySelector("[data-author]")).toBeNull();
    expect(row.querySelector("[data-row-end]")).toBeNull();
    expect(avatars()).toBe(0);
    await setView("Full");
    expect(await roundIn(round.logId, "full")).toBeNull();
  });

  test("Show: a round shows its author's avatar, in Condensed and Full", async () => {
    chooseAuthorAvatars("show");
    const round = passLog();
    await openTimeline({ fixtures: [PEOPLE, NOTES, round.fixtures] });
    await waitUntil(() => avatars() === 3, "every row's avatar");
    expect((await roundIn(round.logId, "condensed"))?.dataset.author).toBe(ROSA_ID);
    await setView("Full");
    expect((await roundIn(round.logId, "full"))?.dataset.author).toBe(ROSA_ID);
  });

  test("filtered by two authors, each row shows its author", async () => {
    await openTimeline({ fixtures: [PEOPLE, NOTES], query: `?author=${ROSA_ID}&author=${IVO_ID}` });
    await waitUntil(() => rows().length === 2, "the two authors' rows");
    await waitUntil(() => avatars() === 2, "both rows' avatars");
    expect(rowWith("Ivo's lunch note")?.querySelector("a[data-author]")?.getAttribute("data-author")).toBe(
      IVO_ID,
    );
  });

  test("View options' Show and Hide switch them", async () => {
    await openTimeline({ fixtures: [PEOPLE, NOTES] });
    await waitUntil(() => rows().length === 3, "rows");
    expect(avatars()).toBe(0);
    await chooseViewOption("Show");
    await waitUntil(() => avatars() === 3, "every row's avatar");
    await chooseViewOption("Hide");
    await waitUntil(() => avatars() === 0, "no avatars");
  });

  test("a Hide chosen earlier wins over the two-author filter", async () => {
    chooseAuthorAvatars("hide");
    await openTimeline({ fixtures: [PEOPLE, NOTES], query: `?author=${ROSA_ID}&author=${IVO_ID}` });
    await waitUntil(() => rows().length === 2, "the two authors' rows");
    expect(avatars()).toBe(0);
  });
});

describe("on the Planner", () => {
  beforeEach(() => fixClock(NOW));
  const event = () =>
    fx.event({ title: "Rosa's clinic visit", occurredAt: laTime(1, 15), createdBy: ROSA_ID });

  test("a card shows no author; the author chip shows the look", async () => {
    const visit = event();
    await openPlanner({ extra: [...PEOPLE, visit], url: `${PLANNER_URL}?author=${ROSA_ID}` });
    const chip = await found(() =>
      document.querySelector('button[aria-label="By: Rosa Delgado: clear this filter"]'),
    );
    await waitUntil(() => avatarIn(chip)?.dataset.avatarIcon === "bird", "Rosa's look");
    expectRosa(avatarIn(chip));
    expect(document.querySelector(`[data-upcoming-item="${visit.id}"] [data-author]`)).toBeNull();
  });
});
