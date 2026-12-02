import type { SyncDb } from "~/lib/sync";
import type { DeviceRoute } from "../../../../../test/device";

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { openTestDatabase, syncDown } from "../../../../../test/database";
import { renderWithDevice } from "../../../../../test/device";
import { fixClock, waitUntil } from "../../../../../test/found";
import {
  flattenFixtures,
  fx,
  medicationPass,
  pgJson,
  TEST_GROUP,
  TEST_TIME_ZONE,
  TEST_USER,
} from "../../../../../test/fixtures";
import { addDays, dayInZone, timeInZone, zonedInstant } from "@caretook/data/domain";
import { runActions } from "~/lib/assistant/quickEntry.sync";
import { clearUndo } from "~/lib/medications/passUndo";
import { installTestDatabase } from "~/lib/sync";
import { timelineEntries } from "~/lib/sync/schema";
import * as newDose from "./new-dose/route";
import * as timeline from "./timelineWithBox";
import { TIMELINE_URL } from "./timelineWorld";

// One batch logging doses and then giving their med time, on the device's
// runner: it writes the doses the same actions write saved one after the
// other. Offline throughout; all data is fictional. The batch tests run the
// actions on the device's database alone, with no screen: a rendered timeline
// adds nothing they read and reruns its live queries on every write (about
// three times the time). The typed lines render the timeline.

const ROUTES: DeviceRoute[] = [
  {
    path: "/app/groups/:groupId/timeline",
    module: timeline,
    children: [{ path: "/app/groups/:groupId/timeline/new/dose", module: newDose }],
  },
];
const TODAY = dayInZone(new Date(), TEST_TIME_ZONE);
const BEFORE = addDays(TODAY, -3);
const at = (time: string, day = TODAY) => zonedInstant(day, time, TEST_TIME_ZONE).toISOString();

type Rule = "due" | "given" | null;
type Mark = { name: string; when: string; status?: string; amount?: string; note?: string };
/** A med time given at a moment, or a dose logged. */
type Step = { give: string } | Mark;

/** Databases opened without a screen, closed after each test. */
const bare = new Set<SyncDb>();

/** The device's database with `fixtures` and the signed-in owner's group, installed as the app's, and no screen. */
const openBare = async (fixtures: Parameters<typeof flattenFixtures>[0]) => {
  const db = await openTestDatabase(TEST_USER.id);
  bare.add(db);
  await syncDown(
    db,
    flattenFixtures([
      fx.user({ id: TEST_USER.id, name: TEST_USER.name }),
      fx.group(),
      fx.recipient(),
      fx.member({ userId: TEST_USER.id, role: "owner" }),
      fixtures,
    ]),
  );
  await installTestDatabase(db);
  return { db, query: <T,>(sql: string, params: unknown[] = []) => db.powersync.getAll<T>(sql, params) };
};

/**
 * Comfort (Morphine, Senna, Zofran) every 4 hours from 10:00 three days ago,
 * or at 10:00 by the clock (null); on the timeline with `screen`, else on the database alone.
 */
const open = async (rule: Rule, { screen = false } = {}) => {
  fixClock(new Date(at("14:15")));
  const comfort = medicationPass({
    name: "Comfort",
    time: "10:00",
    ...(rule && {
      timing: pgJson({ type: "interval", everyMinutes: 240, from: rule, startsAt: at("10:00", BEFORE) }),
    }),
  });
  const bedtime = medicationPass({ name: "Bedtime", time: "11:30" });
  const slots = (...passes: { id: string }[]) => ({
    type: "scheduled" as const,
    slots: passes.map((p) => ({ passId: p.id })),
  });
  const medications = [
    fx.medication({ name: "Morphine", schedule: slots(comfort) }),
    fx.medication({ name: "Senna", schedule: slots(comfort) }),
    // One in an interval med time is in no other.
    fx.medication({ name: "Zofran", schedule: rule ? slots(comfort) : slots(comfort, bedtime) }),
    fx.medication({ name: "Tylenol", schedule: { type: "asNeeded", maxPerDay: 4 } }),
  ];
  const fixtures = [comfort, bedtime, ...medications];
  const device = screen
    ? await renderWithDevice({ route: ROUTES, url: TIMELINE_URL, fixtures })
    : await openBare(fixtures);
  const nameOf = (id: unknown) => medications.find((m) => m.id === id)?.row.name as string;
  const passName = (id: unknown) => [comfort, bedtime].find((p) => p.id === id)?.row.name as string;
  const run = (...steps: Step[]) =>
    runActions(
      device.db,
      TEST_GROUP.id,
      steps.map((step) =>
        "give" in step
          ? { type: "givePass", passId: comfort.id, occurredAt: step.give }
          : {
              type: "logDose",
              medicationId: medications.find((m) => m.row.name === step.name)!.id,
              status: step.status ?? "given",
              occurredAt: step.when,
              ...(step.amount && { amount: step.amount }),
              ...(step.note && { note: step.note }),
            },
      ),
    );
  /** Each live dose whole, but for what differs by run: its id as slot or random, its round as in one or not. */
  const doses = async () => {
    const rows = await device.query<{ id: string; details: string; occurred_at: string }>(
      "SELECT id, details, occurred_at FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL",
    );
    return rows
      .map((row) => {
        const d = JSON.parse(row.details) as Record<string, string | null | undefined>;
        const when = new Date(row.occurred_at);
        return [
          `${nameOf(d.medicationId)} ${d.status} ${dayInZone(when, TEST_TIME_ZONE)} ${timeInZone(when, TEST_TIME_ZONE)}`,
          `for ${d.passId ? passName(d.passId) : "-"} ${d.scheduledFor ?? "-"}`,
          `${d.amount ?? "-"} ${d.note ?? "-"}`,
          `${d.passLogId ? "in a round" : "alone"}, ${row.id[14] === "5" ? "slot" : "random"} id`,
        ].join("; ");
      })
      .sort();
  };
  const clear = () => device.db.drizzle.delete(timelineEntries).where(eq(timelineEntries.kind, "dose"));
  /**
   * Runs `steps` in one batch and saved one after the other, both after
   * `first` one by one, and expects the same doses; a refusal in the second
   * way is the batch's, at its index, with nothing written. Returns the batch's answer.
   */
  const sameAsApart = async (steps: Step[], first: Step[] = []) => {
    const begin = async () => {
      await clear();
      for (const step of first) expect(await run(step)).toMatchObject({ ok: true });
      return doses();
    };
    const started = await begin();
    let refused: { error: string; index: number } | null = null;
    for (const [index, step] of steps.entries()) {
      const res = await run(step);
      if (res.ok) continue;
      refused = { error: res.error, index };
      break;
    }
    const apart = await doses();
    await begin();
    const res = await run(...steps);
    expect(await doses()).toEqual(refused ? started : apart);
    expect(res.ok ? null : { error: res.error, index: res.index }).toEqual(refused);
    return res;
  };
  return { run, doses, sameAsApart };
};

const RULES: [string, Rule][] = [
  ["at a clock time", null],
  ["every 4 hours from due", "due"],
  ["every 4 hours from given", "given"],
];

afterEach(async () => {
  clearUndo();
  if (bare.size === 0) return;
  await installTestDatabase(null);
  for (const db of bare) await db.powersync.close();
  bare.clear();
});

describe.each(RULES)("a dose, then its med time, in one batch, %s", (_, rule) => {
  // For an interval med time, yesterday's last round given: what today's go on from.
  const first: Step[] = rule ? [{ give: at("10:00", BEFORE) }, { give: at("06:00") }] : [];
  const give: Step = { give: at("10:05") };
  const morphine: Mark = { name: "Morphine", when: at("10:05") };

  test("is written once", async () => {
    const w = await open(rule);
    const res = await w.sameAsApart([morphine, give], first);
    expect(res.ok && res.byAction.map((ids) => ids.length)).toEqual([1, 2]);
    expect(res.ok && new Set(res.ids).size).toBe(3);
  });

  test.each<[string, Step[]]>([
    ["skipped", [{ ...morphine, status: "skipped" }, give]],
    ["refused", [{ ...morphine, status: "refused" }, give]],
    ["with an amount and a note", [{ ...morphine, amount: "2 tablets", note: "With food" }, give]],
    ["as needed", [{ name: "Tylenol", when: at("10:05") }, give]],
    ["off schedule, after", [{ ...morphine, when: at("13:20") }, give]],
    ["off schedule, before", [{ ...morphine, when: at("07:10") }, give]],
    ["late, the med time at the same moment", [{ ...morphine, when: at("11:10") }, { give: at("11:10") }]],
    ["in two med times, nearer this one", [{ name: "Zofran", when: at("10:20") }, give]],
    ["in two med times, nearer the other", [{ name: "Zofran", when: at("11:20") }, give]],
    ["written in another zone's time", [{ ...morphine, when: at("10:05").replace("Z", "+00:00") }, give]],
    ["two of the round", [morphine, { name: "Senna", when: at("10:01") }, give]],
    ["the same one twice", [morphine, { ...morphine, amount: "2 tablets" }, give]],
    ["a day before", [{ ...morphine, when: at("10:05", addDays(TODAY, -1)) }, give]],
    ["days before", [{ ...morphine, when: at("14:00", BEFORE) }, give]],
    ["the next round", [morphine, { give: at("14:10") }]],
    ["with something else between", [morphine, { name: "Tylenol", when: at("09:50") }, give]],
  ])("%s, writes what two saves write", async (_name, steps) => {
    const w = await open(rule);
    await w.sameAsApart(steps, first);
  });

  test("that is the whole round, leaves nothing: refused at the med time, nothing written", async () => {
    const w = await open(rule);
    const all = ["Morphine", "Senna", "Zofran"].map((name): Step => ({ name, when: at("10:05") }));
    expect(await w.sameAsApart([...all, give])).toMatchObject({
      ok: false,
      index: 3,
      error: rule
        ? "Nothing in Comfort can be given at that time."
        : "Nothing is left to give in Comfort today.",
    });
    expect(await w.doses()).toEqual([]);
  });
});

describe("a typed line", () => {
  const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
  const save = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]")!;

  test.each([
    "gave morphine at 10:05 and gave comfort meds at 10:05",
    "morphine given at 10:05, comfort meds at 10:05",
  ])("'%s' is a dose and its med time, the dose written once", async (line) => {
    const w = await open(null, { screen: true });
    await userEvent.fill(page.getByRole("textbox", { name: "What happened?" }), line);
    await waitUntil(
      () =>
        cards().length === 2 &&
        !!cards()[0]?.textContent?.includes("Morphine") &&
        !!cards()[1]?.textContent?.includes("Comfort medications"),
      "a Morphine card and a Comfort card",
    );
    await waitUntil(() => !save().disabled, "Save");
    await userEvent.click(save());
    await expect
      .poll(async () => (await w.doses()).map((dose) => dose.split(" ")[0]))
      .toEqual(["Morphine", "Senna", "Zofran"]);
  });
});
