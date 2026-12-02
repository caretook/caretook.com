import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fixClock, waitUntil } from "../../../../../test/found";
import { fx, medicationPass, pgJson, TEST_GROUP, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { addDays, dayInZone, timeInZone, zonedInstant } from "@caretook/data/domain";
import { passRepeatText } from "~/components/quick-entry/quickEntryCards";
import { runActions } from "~/lib/assistant/quickEntry.sync";
import { clearUndo } from "~/lib/medications/passUndo";
import * as newDose from "./new-dose/route";
import * as timeline from "./timelineWithBox";
import { TIMELINE_URL } from "./timelineWorld";

// One line naming a med time twice on the device's runner (B-1400): a later
// give is planned with the doses the line has planned, so a round is never
// given twice. Typed, the second card counts nothing and Save leaves it out. Offline throughout; all data is fictional.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/new/dose", module: newDose }],
  },
];
const TODAY = dayInZone(new Date(), TEST_TIME_ZONE);
const at = (time: string, day = TODAY) => zonedInstant(day, time, TEST_TIME_ZONE).toISOString();

type Rule = "due" | "given" | null;

/** Comfort (Morphine, Senna) every 4 hours from 10:00 on `starts`, or at 10:00 by the clock (null). */
const open = async (rule: Rule, starts = TODAY) => {
  fixClock(new Date(at("14:15")));
  const pass = medicationPass({
    name: "Comfort",
    time: "10:00",
    ...(rule && {
      timing: pgJson({ type: "interval", everyMinutes: 240, from: rule, startsAt: at("10:00", starts) }),
    }),
  });
  const medications = ["Morphine", "Senna"].map((name) =>
    fx.medication({ name, schedule: { type: "scheduled", slots: [{ passId: pass.id }] } }),
  );
  const device = await renderWithDevice({
    route: ROUTES,
    url: TIMELINE_URL,
    fixtures: [pass, ...medications],
  });
  /** Gives Comfort at each moment, in one batch. */
  const give = (...moments: string[]) =>
    runActions(
      device.db,
      TEST_GROUP.id,
      moments.map((occurredAt) => ({ type: "givePass", passId: pass.id, occurredAt })),
    );
  /** Each live dose as "Medication round at time". */
  const doses = async () => {
    const rows = await device.query<{ details: string; occurred_at: string }>(
      "SELECT details, occurred_at FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL",
    );
    return rows
      .map((row) => {
        const d = JSON.parse(row.details) as { medicationId: string; scheduledFor: string };
        const name = medications.find((m) => m.id === d.medicationId)?.row.name as string;
        return `${name} ${d.scheduledFor} at ${timeInZone(new Date(row.occurred_at), TEST_TIME_ZONE)}`;
      })
      .sort();
  };
  return { give, doses };
};

const RULES: [string, Rule][] = [
  ["at a clock time", null],
  ["every 4 hours from due", "due"],
  ["every 4 hours from given", "given"],
];
const errorFor = (rule: Rule) =>
  rule ? "Nothing in Comfort can be given at that time." : "Nothing is left to give in Comfort today.";

afterEach(() => clearUndo());

describe("a med time named twice in one batch", () => {
  test.each(RULES)(
    "%s, at one moment, is refused, naming the second and writing nothing",
    async (_, rule) => {
      const w = await open(rule);
      const res = await w.give(at("10:05"), at("10:05"));
      expect(await w.doses()).toEqual([]);
      expect(res).toMatchObject({ ok: false, index: 1, error: errorFor(rule) });
      expect(await w.give(at("10:05"))).toMatchObject({ ok: true });
      expect(await w.doses()).toEqual(["Morphine 10:00 at 10:05", "Senna 10:00 at 10:05"]);
    },
  );

  test.each(RULES)("%s, at two moments on one round, is refused too", async (_, rule) => {
    const w = await open(rule);
    const res = await w.give(at("10:05"), at("10:20"));
    expect(await w.doses()).toEqual([]);
    expect(res).toMatchObject({ ok: false, index: 1, error: errorFor(rule) });
  });

  test("from given, two moments on two rounds give both, the second counted from the first", async () => {
    const w = await open("given");
    expect(await w.give(at("10:05"), at("14:10"))).toMatchObject({ ok: true });
    expect(await w.doses()).toEqual([
      "Morphine 10:00 at 10:05",
      "Morphine 14:05 at 14:10",
      "Senna 10:00 at 10:05",
      "Senna 14:05 at 14:10",
    ]);
  });

  test("from given, a dose planned days before is where the chain goes on from", async () => {
    const before = addDays(TODAY, -2);
    const w = await open("given", before);
    expect(await w.give(at("10:05", before), at("08:00"))).toMatchObject({ ok: true });
    expect(await w.doses()).toEqual([
      "Morphine 10:00 at 10:05",
      "Morphine 14:05 at 08:00",
      "Senna 10:00 at 10:05",
      "Senna 14:05 at 08:00",
    ]);
  });
});

describe("a typed line naming it twice", () => {
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
  const save = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]")!;

  test.each(["gave comfort meds, comfort meds given", "gave comfort meds at 10:05 and gave meds"])(
    "'%s' shows two cards, the second counting nothing, and Save gives Comfort once",
    async (line) => {
      const w = await open(null);
      await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), line);
      await waitUntil(
        () => cards().length === 2 && cards().every((c) => c.textContent?.includes("Comfort medications")),
        "two Comfort cards",
      );
      await waitUntil(
        () => cards()[1]?.textContent?.includes(passRepeatText("Comfort")),
        "the second card's repeat notice",
      );
      expect(save().disabled).toBe(false);
      await userEvent.click(save());
      await expect.poll(async () => (await w.doses()).length).toBe(2);
      expect((await w.doses()).map((d) => d.split(" ")[0])).toEqual(["Morphine", "Senna"]);
      expect(document.body.textContent).not.toContain("Nothing is left");
    },
  );
});
