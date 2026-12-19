import type { DeviceRoute } from "../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderInRouter, renderWithDevice } from "../../../test/device";
import { fixClock, waitUntil } from "../../../test/found";
import type { Fixture } from "../../../test/fixtures";
import { fx, medicationPass, pgJson, TEST_GROUP, TEST_TIME_ZONE } from "../../../test/fixtures";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";
import { nothingAtThatTime, nothingLeftToday, passRoundId } from "@caretook/data/schema";
import { runActions } from "~/lib/assistant/quickEntry.sync";
import { clearUndo } from "~/lib/medications/passUndo";
import { plain } from "~/routes/app/groups/medications/medicationWorld";
import * as timeline from "~/routes/app/groups/timeline/timelineWithBox";
import { TIMELINE_URL } from "~/routes/app/groups/timeline/timelineWorld";
import { passRepeatText } from "./quickEntryCards";
import { QuickEntrySuggestButton } from "./QuickEntrySuggestButton";
import type { DuePass } from "@caretook/data/schema";

// Quick entry calls a pass a med time, as the Medications screens do
// (B-695): the Suggestions button's name when one is due, and the refusal
// when the one a line named is gone. The code keeps "pass".

const EVENING: DuePass = {
  key: "pass:evening",
  passId: "6b0f5c1e-3d2a-4e8b-9c7f-1a2b3c4d5e6f",
  name: "Evening",
  time: "20:00",
  at: "2026-11-24T04:00:00.000Z",
  slots: [],
  open: [],
  state: "due",
} as unknown as DuePass;

const button = (duePasses: DuePass[]) =>
  renderInRouter(
    <div className="relative">
      <QuickEntrySuggestButton
        size="md"
        usual={[]}
        recent={["slept well"]}
        duePasses={duePasses}
        onFill={() => undefined}
        onGivePass={() => undefined}
      />
    </div>,
  );

describe("med times in quick entry", () => {
  test("the Suggestions button says a med time is due", async () => {
    await button([EVENING]);
    await expect
      .element(page.getByRole("button", { name: "Suggestions, a med time is due", exact: true }))
      .toBeVisible();
    expect(document.body.textContent ?? "").not.toMatch(/\bpass(es)?\b/i);
  });

  test("with none due it's just Suggestions", async () => {
    await button([]);
    await expect.element(page.getByRole("button", { name: "Suggestions", exact: true })).toBeVisible();
  });

  test("Given all for a med time that's gone is refused, calling it a med time", async () => {
    const gone = medicationPass({ name: "Evening", time: "20:00", deletedAt: new Date().toISOString() });
    const device = await renderWithDevice({ element: <p>Quick entry</p>, fixtures: [gone, fx.medication()] });
    const result = await runActions(device.db, TEST_GROUP.id, [
      { type: "givePass", passId: gone.id, occurredAt: new Date(Date.now() - 60_000).toISOString() },
    ]);
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(/\bmed time\b/) as unknown });
  });
});

// The card counts a med time's doses as Save gives them by name: none
// between an interval's rounds, last night's round just after midnight.
// Offline throughout; all data is fictional.
describe("a med time's card counts what Save writes", () => {
  const ROUTES: DeviceRoute[] = [{ path: "/app/groups/:groupId/timeline", module: timeline }];
  const DAY = dayInZone(new Date(), TEST_TIME_ZONE);
  const at = (time: string, day = DAY) => zonedInstant(day, time, TEST_TIME_ZONE);
  const box = () => page.getByRole("textbox", { name: "What happened?" });
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
  const saveButton = () =>
    document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]")!;
  const suggestButton = () => page.getByRole("button", { name: /^Suggestions/ });
  const DUE_BUTTON = "Suggestions, a med time is due";
  const typeUntil = async (line: string, text: string) => {
    await userEvent.fill(box(), line);
    await waitUntil(() => cards().some((c) => plain(c)?.includes(text)), `a card with "${text}"`);
  };
  const member = (name: string, passId: string) =>
    fx.medication({ name, schedule: { type: "scheduled", slots: [{ passId }] } });
  /** Morphine and Senna in a med time, with `earlier` doses of theirs; `given` is the doses since. */
  const open = async (pass: Fixture, earlier: (ids: string[]) => Fixture[] = () => []) => {
    const medications = [member("Morphine", pass.id), member("Senna", pass.id)];
    const before = earlier(medications.map((m) => m.id));
    const device = await renderWithDevice({
      route: ROUTES,
      url: TIMELINE_URL,
      fixtures: [pass, ...medications, ...before],
    });
    const given = async () =>
      (
        await device.query<{ id: string; details: string }>(
          "SELECT id, details FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL",
        )
      )
        .filter((row) => !before.some((b) => b.id === row.id))
        .map((row) => JSON.parse(row.details) as Record<string, unknown>);
    return { medications, given, db: device.db };
  };

  afterEach(() => clearUndo());

  /** Every 4 hours from due, from 10:00; 10:00's round given late, at 11:00. */
  const comfort = () =>
    medicationPass({
      name: "Comfort",
      time: "07:30",
      timing: pgJson({
        type: "interval",
        everyMinutes: 240,
        from: "due",
        startsAt: at("10:00").toISOString(),
      }),
    });
  const lateTen = (ids: string[]) =>
    ids.map((medicationId) =>
      fx.dose({ medicationId, scheduledFor: "10:00", occurredAt: at("11:00").toISOString() }),
    );

  test("every 4 hours from due, between rounds: no doses offered, no due-now chip", async () => {
    // 14:00's round is in reach, but 11:00's doses are too close before it.
    fixClock(at("12:30"));
    const w = await open(comfort(), lateTen);
    // An interval Med time says when none of its doses is allowed now (B-1401).
    await typeUntil("gave comfort meds", nothingAtThatTime("Comfort"));
    expect(cards()[0]?.textContent).not.toContain("Given all ·");
    expect(saveButton().disabled).toBe(true);
    await userEvent.fill(box(), "");
    await expect.element(box()).toHaveValue("");
    await expect.element(page.getByRole("button", { name: DUE_BUTTON })).not.toBeInTheDocument();
    expect(await w.given()).toEqual([]);
  });

  test("every 4 hours from due, in its round: offers the count Save writes, and Save writes those", async () => {
    fixClock(at("14:05"));
    const w = await open(comfort(), lateTen);
    await expect.element(suggestButton()).toHaveAccessibleName(DUE_BUTTON);
    await typeUntil("gave comfort meds", "Given all · 2 medications");
    await userEvent.click(saveButton());
    await expect.poll(async () => (await w.given()).length).toBe(2);
    const given = await w.given();
    expect(given.map((d) => d.medicationId).sort()).toEqual(w.medications.map((m) => m.id).sort());
    expect(given.every((d) => d.scheduledFor === "14:00" && d.status === "given")).toBe(true);
  });

  test("a 23:30 clock med time at 00:10 offers last night's round, and Save gives it", async () => {
    fixClock(at("00:10"));
    const bedtime = medicationPass({ name: "Bedtime", time: "23:30" });
    // Senna was given last night: its round has Morphine left, tonight's both.
    const sennaLastNight = ([, senna]: string[]) => [
      fx.dose({
        medicationId: senna!,
        scheduledFor: "23:30",
        occurredAt: at("23:35", addDays(DAY, -1)).toISOString(),
      }),
    ];
    const w = await open(bedtime, sennaLastNight);
    await typeUntil("gave bedtime meds", "Given all · 1 medication");
    await userEvent.click(saveButton());
    await expect.poll(async () => (await w.given()).length).toBe(1);
    expect((await w.given()).map((d) => [d.medicationId, d.scheduledFor, d.passLogId])).toEqual([
      [w.medications[0]!.id, "23:30", passRoundId(`pass:${bedtime.id}`, addDays(DAY, -1))],
    ]);
  });

  test("a typed time counts that moment's round, following the line, and Save writes that count", async () => {
    // Now (10:00) tonight's round has both; last night's has only Morphine left.
    fixClock(at("10:00"));
    const bedtime = medicationPass({ name: "Bedtime", time: "23:30" });
    const sennaLastNight = ([, senna]: string[]) => [
      fx.dose({
        medicationId: senna!,
        scheduledFor: "23:30",
        occurredAt: at("23:35", addDays(DAY, -1)).toISOString(),
      }),
    ];
    const w = await open(bedtime, sennaLastNight);
    await typeUntil("gave bedtime meds", "Given all · 2 medications");
    await typeUntil("gave bedtime meds yesterday at 11:30 pm", "Given all · 1 medication");
    await typeUntil("gave bedtime meds", "Given all · 2 medications");
    await typeUntil("gave bedtime meds yesterday at 11:30 pm", "Given all · 1 medication");
    await userEvent.click(saveButton());
    await expect.poll(async () => (await w.given()).length).toBe(1);
    expect((await w.given()).map((d) => [d.medicationId, d.scheduledFor])).toEqual([
      [w.medications[0]!.id, "23:30"],
    ]);
  });

  describe("two med times sharing a medication on one line", () => {
    /** Comfort at 10:00 (Morphine, Zofran) and Bedtime at 11:30 (Zofran, Ativan); now 14:15. */
    const both = async () => {
      fixClock(at("14:15"));
      const comfort = medicationPass({ name: "Comfort", time: "10:00" });
      const bedtime = medicationPass({ name: "Bedtime", time: "11:30" });
      const slots = (...passes: Fixture[]) => ({
        type: "scheduled" as const,
        slots: passes.map((p) => ({ passId: p.id })),
      });
      const medications = [
        fx.medication({ name: "Morphine", schedule: slots(comfort) }),
        fx.medication({ name: "Zofran", schedule: slots(comfort, bedtime) }),
        fx.medication({ name: "Ativan", schedule: slots(bedtime) }),
      ];
      const device = await renderWithDevice({
        route: ROUTES,
        url: TIMELINE_URL,
        fixtures: [comfort, bedtime, ...medications],
      });
      /** Each live dose as "Medication for its slot's time". */
      const doses = async () =>
        (await device.query<{ details: string }>("SELECT details FROM timeline_entry WHERE kind = 'dose'"))
          .map((row) => JSON.parse(row.details) as { medicationId: string; scheduledFor: string })
          .map(
            (d) =>
              `${String(medications.find((m) => m.id === d.medicationId)?.row.name)} for ${d.scheduledFor}`,
          )
          .sort();
      return { doses };
    };
    const counts = () => cards().map((c) => /Given all · (\d+)/.exec(c.textContent ?? "")?.[1] ?? null);

    test.each([
      ["now", "gave comfort meds and gave bedtime meds"],
      ["at typed times", "gave comfort meds at 10:05 and gave bedtime meds at 11:25"],
    ])("%s: each card counts the doses Save writes for it", async (_, line) => {
      const w = await both();
      await userEvent.fill(box(), line);
      await waitUntil(() => cards().length === 2 && counts().every(Boolean), "two counted med time cards");
      expect(counts()).toEqual(["2", "2"]);
      await userEvent.click(saveButton());
      await expect
        .poll(w.doses)
        .toEqual(["Ativan for 11:30", "Morphine for 10:00", "Zofran for 10:00", "Zofran for 11:30"]);
    });
  });

  describe("a dose, then its med time, on one line", () => {
    const counts = () => cards().map((c) => /Given all · (\d+)/.exec(c.textContent ?? "")?.[1] ?? null);

    test.each([
      ["now", "10:05", "gave morphine and gave comfort meds"],
      ["at typed times", "14:15", "gave morphine at 10:05 and gave comfort meds at 10:05"],
    ])("%s: the med time's card counts the doses Save writes", async (_, clock, line) => {
      fixClock(at(clock));
      const w = await open(medicationPass({ name: "Comfort", time: "10:00" }));
      await userEvent.fill(box(), line);
      await waitUntil(() => cards().length === 2 && !!counts()[1], "a dose card and a counted med time card");
      // Save gives Comfort without the Morphine the line logs first: Senna only.
      expect(counts()).toEqual([null, "1"]);
      await userEvent.click(saveButton());
      await expect.poll(async () => (await w.given()).length).toBe(2);
      const given = (await w.given()).map((d) => d.medicationId);
      expect(given.sort()).toEqual(w.medications.map((m) => m.id).sort());
    });
  });

  describe("the same med time twice on one line", () => {
    const counts = () => cards().map((c) => /Given all · (\d+)/.exec(c.textContent ?? "")?.[1] ?? null);

    test.each([
      ["now", "10:05", "gave comfort meds and gave comfort meds"],
      ["at typed times", "14:15", "gave comfort meds at 10:05 and gave comfort meds at 10:05"],
    ])("%s: the second counts nothing, and Save gives the med time once", async (_, clock, line) => {
      fixClock(at(clock));
      const w = await open(medicationPass({ name: "Comfort", time: "10:00" }));
      await userEvent.fill(box(), line);
      await waitUntil(() => cards().length === 2 && !!counts()[0], "two med time cards, the first counted");
      expect(counts()).toEqual(["2", null]);
      expect(cards()[1]?.textContent).toContain(passRepeatText("Comfort"));
      expect(saveButton().disabled).toBe(false);
      await userEvent.click(saveButton());
      await expect.poll(async () => (await w.given()).length).toBe(2);
      const given = (await w.given()).map((d) => d.medicationId);
      expect(given.sort()).toEqual(w.medications.map((m) => m.id).sort());
      expect(document.body.textContent).not.toContain("Nothing is left to give");
    });
  });

  describe("a clock med time with nothing left", () => {
    /** Comfort at 10:00, its round given at 10:00. */
    const given = async () => {
      fixClock(at("14:15"));
      const pass = medicationPass({ name: "Comfort", time: "10:00" });
      const w = await open(pass, (ids) =>
        ids.map((medicationId) =>
          fx.dose({ medicationId, scheduledFor: "10:00", occurredAt: at("10:00").toISOString() }),
        ),
      );
      const refusal = (occurredAt: string, typedTimes?: ReadonlySet<number>) =>
        runActions(w.db, TEST_GROUP.id, [{ type: "givePass", passId: pass.id, occurredAt }], {
          ...(typedTimes && { typedTimes }),
        });
      return { ...w, refusal };
    };

    test("at a typed time: Save refuses with the card's words", async () => {
      const w = await given();
      await typeUntil("gave comfort meds at 10:05", nothingAtThatTime("Comfort"));
      const card = cards()[0]!;
      expect(card.querySelector("[data-quick-blocking]")?.textContent).toBe(nothingAtThatTime("Comfort"));
      expect(saveButton().disabled).toBe(true);
      // Save's runner, given the card's line: the same text.
      const result = await w.refusal(at("10:05").toISOString(), new Set([0]));
      expect(result).toMatchObject({ ok: false, error: nothingAtThatTime("Comfort"), index: 0 });
      expect(await w.given()).toEqual([]);
    });

    test("with no typed time: Save refuses with the card's words, nothing left today", async () => {
      const w = await given();
      await typeUntil("gave comfort meds", nothingLeftToday("Comfort"));
      const card = cards()[0]!;
      expect(card.querySelector("[data-quick-blocking]")?.textContent).toBe(
        "Nothing is left to give in Comfort today.",
      );
      expect(saveButton().disabled).toBe(true);
      // Save's runner, given the card's line: the same text.
      const result = await w.refusal(new Date().toISOString());
      expect(result).toMatchObject({ ok: false, error: nothingLeftToday("Comfort"), index: 0 });
      expect(await w.given()).toEqual([]);
    });
  });

  test("a typed time between an interval's rounds warns on the card, as Save gives none", async () => {
    // Now (14:05) 14:00's round has both; at 12:30 11:00's doses are too close.
    fixClock(at("14:05"));
    const w = await open(comfort(), lateTen);
    await typeUntil("gave comfort meds", "Given all · 2 medications");
    await typeUntil("gave comfort meds at 12:30 pm", nothingAtThatTime("Comfort"));
    const card = cards()[0]!;
    expect(card.querySelector("[data-quick-blocking]")?.textContent).toContain(nothingAtThatTime("Comfort"));
    expect(card.textContent).not.toContain("Given all ·");
    // Neither the card nor Save offers Given all before the tap.
    expect(card.querySelector<HTMLButtonElement>("[data-quick-save-card]")?.disabled).toBe(true);
    expect(saveButton().disabled).toBe(true);
    // Back to now, its round is offered again.
    await typeUntil("gave comfort meds", "Given all · 2 medications");
    expect(saveButton().disabled).toBe(false);
    expect(await w.given()).toEqual([]);
  });
});
