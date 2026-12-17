import type { DeviceRoute } from "../../../../../test/device";

import { afterEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { renderWithDevice } from "../../../../../test/device";
import { fixClock, waitUntil } from "../../../../../test/found";
import { fx, medicationPass, pgJson, TEST_GROUP, TEST_TIME_ZONE } from "../../../../../test/fixtures";
import { addDays, dayInZone, timeInZone, zonedInstant } from "@caretook/data/domain";
import { doseWarningText, nothingAtThatTime } from "@caretook/data/schema";
import { activeWords } from "~/lib/i18n/useWords";
import { passGivesText } from "~/components/quick-entry/quickEntryCards";
import { runActions } from "~/lib/assistant/quickEntry.sync";
import { clearUndo } from "~/lib/medications/passUndo";
import * as newDose from "./new-dose/route";
import * as timeline from "./timelineWithBox";
import { TIMELINE_URL } from "./timelineWorld";

// A typed line giving a med time and then a dose that med time gives: the
// dose card says so, and Save writes both, as two saves would. Offline throughout; all
// data is fictional.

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

/**
 * Comfort every 4 hours from 10:00 today, or at 10:00 by the clock (null):
 * Morphine, Senna, and (at a clock time) Zofran, also in Bedtime at 11:30.
 * Ativan is in Bedtime only; Tylenol is as needed.
 */
const open = async (rule: Rule, startsAt = at("10:00")) => {
  fixClock(new Date(at("14:15")));
  const comfort = medicationPass({
    name: "Comfort",
    time: "10:00",
    ...(rule && { timing: pgJson({ type: "interval", everyMinutes: 240, from: rule, startsAt }) }),
  });
  const bedtime = medicationPass({ name: "Bedtime", time: "11:30" });
  const slots = (...passes: { id: string }[]) => ({
    type: "scheduled" as const,
    slots: passes.map((p) => ({ passId: p.id })),
  });
  const medications = [
    fx.medication({ name: "Morphine", schedule: slots(comfort) }),
    fx.medication({ name: "Senna", schedule: slots(comfort) }),
    ...(rule ? [] : [fx.medication({ name: "Zofran", schedule: slots(comfort, bedtime) })]),
    fx.medication({ name: "Ativan", schedule: slots(bedtime) }),
    fx.medication({ name: "Tylenol", schedule: { type: "asNeeded", maxPerDay: 4 } }),
  ];
  const device = await renderWithDevice({
    route: ROUTES,
    url: TIMELINE_URL,
    fixtures: [comfort, bedtime, ...medications],
  });
  /** Saves a given dose apart from the line. */
  const log = async (name: string, occurredAt: string) => {
    const medicationId = medications.find((m) => m.row.name === name)!.id;
    const res = await runActions(device.db, TEST_GROUP.id, [
      { type: "logDose", medicationId, status: "given", occurredAt },
    ]);
    expect(res).toMatchObject({ ok: true });
    await device.settle();
  };
  /** Each live dose as "Medication at time". */
  const doses = async () => {
    const rows = await device.query<{ details: string; occurred_at: string }>(
      "SELECT details, occurred_at FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL",
    );
    return rows
      .map((row) => {
        const d = JSON.parse(row.details) as { medicationId: string };
        const name = medications.find((m) => m.id === d.medicationId)?.row.name as string;
        return `${name} at ${timeInZone(new Date(row.occurred_at), TEST_TIME_ZONE)}`;
      })
      .sort();
  };
  return { device, doses, log };
};

const RULES: [string, Rule][] = [
  ["at a clock time", null],
  ["every 4 hours from due", "due"],
  ["every 4 hours from given", "given"],
];

const cards = () => [...document.querySelectorAll<HTMLElement>("[data-quick-card]")];
const save = () => document.querySelector<HTMLButtonElement>("[data-quick-entry] button[type=submit]")!;
const notices = () => cards().map((c) => c.querySelector("[data-quick-notice]")?.textContent ?? null);
const box = () => page.getByRole("textbox", { name: "What happened?" });
const NOTICE = passGivesText("Comfort");
/** The Dose sheet's warning on a dose card whose 10:00 dose was saved at `givenAt`. */
const alreadyGiven = (givenAt: string) =>
  doseWarningText({ type: "alreadyGiven", time: "10:00", givenAt }, TEST_TIME_ZONE, activeWords());

/** Types the line and waits for a card naming each of `names`, in order. */
const type = async (device: { settle: () => Promise<unknown> }, line: string, ...names: string[]) => {
  await userEvent.fill(box(), line);
  await waitUntil(
    () => cards().length === names.length && names.every((n, i) => !!cards()[i]?.textContent?.includes(n)),
    `cards for ${names.join(", ")}`,
  );
  await device.settle();
};
const saveLine = async () => {
  await waitUntil(() => !save().disabled, "Save");
  await userEvent.click(save());
};
const LINE = "gave comfort meds at 10:05 and gave morphine at 10:05";
const COMFORT = "Comfort medications";

afterEach(() => clearUndo());

describe.each(RULES)("a med time, then its dose, in one line, %s", (_, rule) => {
  const others = (time: string) => [...(rule ? [] : [`Zofran at ${time}`]), `Senna at ${time}`];

  test("says so on the dose card, and Save writes both", async () => {
    const w = await open(rule);
    await type(w.device, LINE, COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, NOTICE]);
    await saveLine();
    await expect.poll(w.doses).toEqual(["Morphine at 10:05", "Morphine at 10:05", ...others("10:05")].sort());
  });

  test("a dose before the med time has none, and is written once", async () => {
    const w = await open(rule);
    await type(w.device, "gave morphine at 10:05 and gave comfort meds at 10:05", "Morphine", COMFORT);
    expect(notices()).toEqual([null, null]);
    await saveLine();
    await expect.poll(w.doses).toEqual(["Morphine at 10:05", ...others("10:05")].sort());
  });

  test("a dose saved before the line leaves the med time without it: none", async () => {
    const w = await open(rule);
    await w.log("Morphine", at("10:05"));
    await type(w.device, LINE, COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, alreadyGiven(at("10:05"))]);
    await saveLine();
    await expect.poll(w.doses).toEqual(["Morphine at 10:05", "Morphine at 10:05", ...others("10:05")].sort());
  });

  // The rule only picks the slot: what the cards do is one rule's.
  if (rule) return;

  test("goes when the dose is saved elsewhere meanwhile", async () => {
    const w = await open(rule);
    await type(w.device, LINE, COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, NOTICE]);
    await w.log("Morphine", at("10:05"));
    await expect.poll(notices).toEqual([null, alreadyGiven(at("10:05"))]);
  });

  // One screen, each line typed in place of the last: the cards are the line's alone.
  test("a dose skipped, as needed or in another med time has none", async () => {
    const w = await open(rule);
    for (const [dose, name] of [
      ["skipped morphine at 10:05", "Morphine"],
      ["gave tylenol at 10:05", "Tylenol"],
      ["gave ativan at 10:05", "Ativan"],
    ] as const) {
      await type(w.device, `gave comfort meds at 10:05 and ${dose}`, COMFORT, name);
      expect(notices(), dose).toEqual([null, null]);
    }
  });

  test("follows the cards removed, the reading chosen and the line", async () => {
    const w = await open(rule);
    const name = "gave morphine at 10:05";
    await type(w.device, LINE, COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, NOTICE]);
    const group = page.getByRole("list", { name: `Other ways to save "${name}"` });
    await userEvent.click(group.getByRole("button", { name: "Make it a note" }));
    await waitUntil(() => cards()[1]?.dataset.quickCard === "note", "a note card");
    expect(notices()).toEqual([null, null]);
    await userEvent.click(group.getByRole("button", { name: "Make it a dose" }));
    await expect.poll(notices).toEqual([null, NOTICE]);
    await userEvent.click(page.getByRole("button", { name: 'Remove "gave comfort meds at 10:05"' }));
    await expect.poll(notices).toEqual([null]);
    // A removed card stays removed while its part of the line is there.
    await userEvent.fill(box(), "");
    await waitUntil(() => cards().length === 0, "the cards to go");
    await type(w.device, "gave comfort meds at 10:05 and gave senna at 10:05", COMFORT, "Senna");
    await expect.poll(notices).toEqual([null, NOTICE]);
    await type(w.device, "gave comfort meds at 10:05", COMFORT);
    expect(notices()).toEqual([null]);
  });
});

describe("which slot the dose is for", () => {
  test.each<[string, Rule, string | null]>([
    ["every 4 hours from due", "due", null],
    ["every 4 hours from given", "given", null],
    ["at a clock time", null, NOTICE],
  ])("at 14:10, %s", async (_, rule, notice) => {
    const w = await open(rule);
    await type(w.device, "gave comfort meds at 10:05 and gave morphine at 14:10", COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, notice]);
    await saveLine();
    await expect
      .poll(async () => (await w.doses()).slice(0, 2))
      .toEqual(["Morphine at 10:05", "Morphine at 14:10"]);
  });

  test("a late clock med time and dose, both now: past the slot's reach, still said", async () => {
    const w = await open(null);
    await type(w.device, "gave comfort meds and gave morphine", COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, NOTICE]);
    await saveLine();
    await expect
      .poll(async () => (await w.doses()).slice(0, 2))
      .toEqual(["Morphine at 14:15", "Morphine at 14:15"]);
  });

  test.each(RULES)("a moment before the med time's, typed after it, %s: said", async (_, rule) => {
    const w = await open(rule);
    await type(w.device, "gave comfort meds at 10:05 and gave morphine at 9:50", COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, NOTICE]);
    await saveLine();
    await expect
      .poll(async () => (await w.doses()).slice(0, 2))
      .toEqual(["Morphine at 09:50", "Morphine at 10:05"]);
  });

  test("from given, the second of two rounds given on the line: said", async () => {
    const w = await open("given");
    const line = "gave comfort meds at 10:05, gave comfort meds at 14:10, gave morphine at 14:10";
    await type(w.device, line, COMFORT, COMFORT, "Morphine");
    await expect.poll(notices).toEqual([null, null, NOTICE]);
    await saveLine();
    await expect
      .poll(async () => (await w.doses()).slice(0, 3))
      .toEqual(["Morphine at 10:05", "Morphine at 14:10", "Morphine at 14:10"]);
  });

  test("a medication in two med times: none for its other one", async () => {
    const w = await open(null);
    await type(w.device, "gave comfort meds at 10:05 and gave zofran at 11:25", COMFORT, "Zofran");
    expect(notices()).toEqual([null, null]);
  });
});

describe("a med time that gives nothing here", () => {
  test("on an earlier day has no notice", async () => {
    const w = await open("due", at("10:00", addDays(TODAY, -3)));
    await type(
      w.device,
      "gave comfort meds yesterday at 10:05 and gave morphine yesterday at 10:05",
      COMFORT,
      "Morphine",
    );
    expect(notices()).toEqual([null, null]);
    await saveLine();
    await expect.poll(w.doses).toEqual(["Morphine at 10:05", "Morphine at 10:05", "Senna at 10:05"]);
  });

  test("with nothing left, the med time's card warns before Save, which writes nothing", async () => {
    const w = await open("due");
    await w.log("Morphine", at("10:00"));
    await w.log("Senna", at("10:00"));
    await type(w.device, LINE, COMFORT, "Morphine");
    const blocking = () => cards().map((c) => c.querySelector("[data-quick-blocking]")?.textContent ?? null);
    await expect.poll(blocking).toEqual([nothingAtThatTime("Comfort"), null]);
    expect(notices()).toEqual([null, alreadyGiven(at("10:00"))]);
    expect(save().disabled).toBe(true);
    await expect.poll(w.doses).toEqual(["Morphine at 10:00", "Senna at 10:00"]);
  });
});
