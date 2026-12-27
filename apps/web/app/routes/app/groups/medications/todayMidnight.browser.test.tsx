import type { Fixture } from "../../../../../test/fixtures";
import type { DoseRow } from "./medicationWorld";

import { afterEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { fixClock, found } from "../../../../../test/found";
import { renderWithDevice } from "../../../../../test/device";
import { fx, medicationPass, pgJson, TEST_GROUP, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";
import { givenByName, nothingAtThatTime, passRoundId } from "@caretook/data/schema";
import { loadDueDoses, toDueDosesInput } from "~/lib/medications/dueDoses.sync";
import { clearUndo } from "~/lib/medications/passUndo";
import { DOSES_SQL, MEDICATION_ROUTES, SCHEDULE } from "./medicationWorld";

// Given all on the Schedule tab just after midnight writes the round giving
// the med time by name writes then (quick entry's Save): a 23:30 one at 00:10
// is last night's round, never tonight's; one already given writes nothing
// and says why. One medicine's own Given, Skipped and Refused do the same.
// Intervals across midnight too. Offline; all data is fictional.

const DAY = dayInZone(new Date(), TEST_TIME_ZONE);
const LAST_NIGHT = addDays(DAY, -1);
const at = (time: string, day = DAY) => zonedInstant(day, time, TEST_TIME_ZONE);

const TODAY = () => document.querySelector<HTMLElement>("main [data-today]");
const cards = (passId: string) => [
  ...(TODAY()?.querySelectorAll<HTMLElement>(`[data-pass^="pass:${passId}"]`) ?? []),
];
const undoToast = (message: string) => page.getByRole("alertdialog", { name: message });

const member = (name: string, passId: string) =>
  fx.medication({ name, schedule: { type: "scheduled", slots: [{ passId }] } });
/** A dose of `medicationId` given at `time` last night for its `round`. */
const lastNight = (medicationId: string, passId: string, time: string, round: string) =>
  fx.dose({
    medicationId,
    occurredAt: at(time, LAST_NIGHT).toISOString(),
    details: JSON.stringify({ medicationId, status: "given", scheduledFor: round, passId }),
  });

/** Morphine and Senna in `pass`, with `earlier` doses of theirs, on the Schedule tab at `now`. */
const open = async (now: Date, pass: Fixture, earlier: (ids: string[]) => Fixture[] = () => []) => {
  fixClock(now);
  const medications = [member("Morphine", pass.id), member("Senna", pass.id)];
  const before = earlier(medications.map((m) => m.id));
  const device = await renderWithDevice({
    route: MEDICATION_ROUTES,
    url: SCHEDULE,
    role: "caretaker",
    fixtures: [fx.recipient({ timeZone: TEST_TIME_ZONE }), pass, ...medications, ...before],
  });
  await expect.poll(() => cards(pass.id).length).toBeGreaterThan(0);
  const given = async () =>
    (await device.query<DoseRow>(DOSES_SQL))
      .filter((d) => !before.some((b) => b.id === d.id))
      .map((d) => [d.medicationId, d.scheduledFor, d.passLogId]);
  /** What giving the pass by name writes now (quick entry's Save), as `given` reads it. */
  const byName = async () => {
    const input = toDueDosesInput(await loadDueDoses(device.db, TEST_GROUP.id, now), now);
    return givenByName(input, input.passes, pass.id).writes.map((w) => [
      w.medicationId,
      w.scheduledFor,
      w.passLogId,
    ]);
  };
  return { device, medications, given, byName };
};

const giveAll = async (card: HTMLElement) =>
  userEvent.click(await found(() => card.querySelector<HTMLElement>("[data-given-all]")));

afterEach(() => {
  clearUndo();
  vi.useRealTimers();
});

describe("a 23:30 med time at 00:10", () => {
  test("Given all on tonight's card gives last night's round, as by name; Undo takes it back", async () => {
    const bedtime = medicationPass({ name: "Bedtime", time: "23:30" });
    const w = await open(at("00:10"), bedtime);
    const [card] = cards(bedtime.id);
    expect(card?.dataset.passState).toBe("upcoming");
    const expected = await w.byName();
    const round = passRoundId(`pass:${bedtime.id}`, LAST_NIGHT);
    expect(expected).toEqual(w.medications.map((m) => [m.id, "23:30", round]));

    await giveAll(card!);
    await expect.poll(async () => (await w.given()).length).toBe(2);
    expect(await w.given()).toEqual(expect.arrayContaining(expected));
    // Tonight's round is still to come.
    expect(cards(bedtime.id)[0]?.dataset.passState).toBe("upcoming");
    await expect.element(undoToast("Bedtime logged for last night, 11:30 PM")).toBeVisible();
    await expect
      .element(page.getByRole("alert").filter({ hasText: nothingAtThatTime("Bedtime") }))
      .not.toBeInTheDocument();
    await userEvent.click(
      undoToast("Bedtime logged for last night, 11:30 PM").getByRole("button", { name: "Undo" }),
    );
    await expect.poll(async () => (await w.given()).length).toBe(0);
  });

  test("with last night's round partly given, Given all gives the rest of it, then nothing", async () => {
    const bedtime = medicationPass({ name: "Bedtime", time: "23:30" });
    const w = await open(at("00:10"), bedtime, ([, senna]) => [
      lastNight(senna!, bedtime.id, "23:35", "23:30"),
    ]);
    const round = passRoundId(`pass:${bedtime.id}`, LAST_NIGHT);
    await giveAll(cards(bedtime.id)[0]!);
    await expect.poll(w.given).toEqual([[w.medications[0]!.id, "23:30", round]]);
    await expect.element(undoToast("Bedtime logged for last night, 11:30 PM")).toBeVisible();
  });

  test("with last night's round given, Given all writes nothing and says why: tonight's isn't given early", async () => {
    const bedtime = medicationPass({ name: "Bedtime", time: "23:30" });
    const w = await open(at("00:10"), bedtime, (ids) =>
      ids.map((id) => lastNight(id, bedtime.id, "23:35", "23:30")),
    );
    expect(await w.byName()).toEqual([]);
    const button = await found(() =>
      cards(bedtime.id)[0]?.querySelector<HTMLButtonElement>("[data-given-all]"),
    );
    await userEvent.click(button);
    await expect.poll(() => button.disabled).toBe(false);
    expect(await w.given()).toEqual([]);
    expect(document.querySelector("[data-undo-toast]")).toBeNull();
    // Never a silent tap: the card says why, as quick entry does.
    await expect
      .element(page.getByRole("alert").filter({ hasText: nothingAtThatTime("Bedtime") }))
      .toBeVisible();
  });
});

describe("one medicine on tonight's 20:00 card at 00:45", () => {
  const LAST = "last night, 8:00 PM";
  /** The world at 00:45, with the Evening card opened. */
  const openCard = async () => {
    const evening = medicationPass({ name: "Evening", time: "20:00" });
    const w = await open(at("00:45"), evening);
    await userEvent.click(page.getByRole("button", { name: "Show each medication: Evening" }));
    return { ...w, evening };
  };
  const give = () => userEvent.click(page.getByRole("button", { name: /^Given: Morphine/ }));

  test("Given says last night's was logged, a second tap writes nothing and says why; Undo opens it again", async () => {
    const w = await openCard();
    const dose = [w.medications[0]!.id, "20:00", passRoundId(`pass:${w.evening.id}`, LAST_NIGHT)];
    await give();
    await expect.element(undoToast(`Morphine logged for ${LAST}`)).toBeVisible();
    expect(await w.given()).toEqual([dose]);
    // Tonight's is still to come.
    expect(cards(w.evening.id)[0]?.dataset.passState).toBe("upcoming");

    await give();
    const refused = page.getByRole("alert").filter({ hasText: `Morphine was already given for ${LAST}` });
    await expect.element(refused).toBeVisible();
    expect(await w.given()).toEqual([dose]);

    await userEvent.click(undoToast(`Morphine logged for ${LAST}`).getByRole("button", { name: "Undo" }));
    await expect.poll(async () => (await w.given()).length).toBe(0);
    await give();
    await expect.poll(async () => (await w.given()).length).toBe(1);
    await expect.element(refused).not.toBeInTheDocument();
  });

  test.each([
    ["Skipped", "skipped"],
    ["Refused", "refused"],
  ])("%s marks last night's once: again, the dialog says why", async (item, status) => {
    const w = await openCard();
    const mark = async () => {
      await userEvent.click(page.getByRole("button", { name: /^More for Morphine/ }));
      await userEvent.click(page.getByRole("menuitem", { name: new RegExp(item) }));
      await userEvent.click(page.getByRole("button", { name: `Mark ${status}` }));
    };
    await mark();
    await expect.element(undoToast(`Morphine marked ${status} for ${LAST}`)).toBeVisible();
    expect(await w.given()).toHaveLength(1);
    await mark();
    await expect
      .element(page.getByText(`Morphine was already marked ${status} for ${LAST}`, { exact: false }))
      .toBeVisible();
    expect(await w.given()).toHaveLength(1);
  });
});

describe("an interval med time across midnight", () => {
  test("every 4 hours from due, 20:00 left open: Given all on its card at 23:50 gives 20:00, not midnight's", async () => {
    const comfort = medicationPass({
      name: "Comfort",
      time: "20:00",
      timing: pgJson({
        type: "interval",
        everyMinutes: 240,
        from: "due",
        startsAt: at("20:00").toISOString(),
      }),
    });
    const w = await open(at("23:50"), comfort);
    // Giving it by name now would be midnight's round.
    expect((await w.byName()).map(([, time]) => time)).toEqual(["00:00", "00:00"]);
    const card = cards(comfort.id).find((c) => c.querySelector("[data-given-all]"));
    expect(card?.dataset.passState).toBe("overdue");
    await giveAll(card!);
    await expect.poll(async () => (await w.given()).map(([, time]) => time)).toEqual(["20:00", "20:00"]);
    await expect.element(undoToast("Comfort logged")).toBeVisible();
  });

  test.each(["due", "given"] as const)(
    "every 4 hours from %s, given at 20:05: Given all at 00:10 gives the round by name gives",
    async (from) => {
      const comfort = medicationPass({
        name: "Comfort",
        time: "20:00",
        timing: pgJson({
          type: "interval",
          everyMinutes: 240,
          from,
          startsAt: at("20:00", LAST_NIGHT).toISOString(),
        }),
      });
      const w = await open(at("00:10"), comfort, (ids) =>
        ids.map((id) => lastNight(id, comfort.id, "20:05", "20:00")),
      );
      const expected = await w.byName();
      expect(expected).toHaveLength(2);
      const card = cards(comfort.id).find((c) => c.querySelector("[data-given-all]"));
      await giveAll(card!);
      await expect.poll(async () => (await w.given()).length).toBe(2);
      expect(await w.given()).toEqual(expect.arrayContaining(expected));
    },
  );
});
