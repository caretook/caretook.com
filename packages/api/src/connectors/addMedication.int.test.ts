import { careGroupService, medicationPassService, medicationService, providerService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { addDays, zonedInstant } from "@caretook/data/domain";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  textOf,
  TEST_ORIGIN,
  toolRequest,
} from "./testing";

// add_medication through /mcp with tokens from the real OAuth dance: the Add
// medication sheet's schemas and checks, med times by name (timed ones only
// alone), past medications (stored stopped, their started entry dated when
// they started), the started entry's "via", no second copy of a current
// medication, and the grant's limits. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const CLIENT = "Test Claude";

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const provider = async (type: "clinician" | "pharmacy", name: string) =>
    ok(await providerService.create(owner.ctx, { groupId: group.id, type, name }))!;
  const clinician = await provider("clinician", "Dr. Example Fern");
  const pharmacy = await provider("pharmacy", "Maple Corner Pharmacy");
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope, clientName: CLIENT }))
      .tokens.access_token;
  const medications = async () => ok(await medicationService.list(owner.ctx, { groupId: group.id })).data;
  // Two timed med times beside the default clock ones: every 4 hours on a long-standing grid, and as needed.
  const timedPasses = async () => {
    const comfort = ok(
      await medicationPassService.create(owner.ctx, {
        groupId: group.id,
        name: "Comfort",
        time: "10:00",
        timing: {
          type: "interval",
          everyMinutes: 240,
          from: "due",
          startsAt: "2026-01-01T18:00:00.000Z",
        },
      }),
    )!;
    const rescue = ok(
      await medicationPassService.create(owner.ctx, {
        groupId: group.id,
        name: "Rescue",
        time: "12:00",
        timing: { type: "asNeeded", maxPerDay: 3 },
      }),
    )!;
    return { comfort, rescue };
  };
  const branded = async () =>
    ok(
      await medicationService.create(owner.ctx, {
        groupId: group.id,
        name: "Examplol",
        ingredients: { lines: [{ name: "acetaminophen", strength: "325 mg" }] },
        schedule: { type: "asNeeded" },
      }),
    )!;
  return { group, clinician, pharmacy, connect, medications, timedPasses, branded };
};

type Listed = {
  id: string;
  type: string | null;
  schedule: string | null;
  maxPerDay: number | null;
  prescriber: { id: string; name: string | null } | null;
  pharmacy: { id: string; name: string | null } | null;
};
type Round = { name: string; time: string; medications: { medicationId: string }[] };

describe("add_medication", () => {
  it("adds a prescription in a med time and at a time of its own, listed, planned and tagged via", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Lisinopril",
      type: "prescription",
      strength: "10 mg",
      form: "tablet",
      dose: "1 tablet",
      directions: "With water",
      reason: "Blood pressure",
      prescriberId: w.clinician.id,
      pharmacyId: w.pharmacy.id,
      schedule: { type: "scheduled", slots: [{ medTime: "mORNING" }, { time: "14:00" }] },
    });
    expect(added.isError).toBeFalsy();
    const medicationId = added.structuredContent.medicationId as string;
    const url = `${TEST_ORIGIN}/app/groups/${w.group.id}/medications/${medicationId}`;
    expect(textOf(added)).toBe(
      [
        "Added medication: Lisinopril · 10 mg · Tablet · With water",
        "Schedule: Morning and 14:00",
        url,
        `Shown as "via ${CLIENT}" on its started entry.`,
      ].join("\n"),
    );
    expect(added.structuredContent).toMatchObject({
      medicationId,
      url,
      via: CLIENT,
      schedule: "Morning and 14:00",
      preview: { title: "Lisinopril", detail: "10 mg · Tablet · With water" },
    });

    const listed = await callTool(handler, token, "list_medications");
    const meds = listed.structuredContent.medications as Listed[];
    expect(meds.find((m) => m.id === medicationId)).toMatchObject({
      type: "prescription",
      schedule: "Morning and 14:00",
      prescriber: { id: w.clinician.id, name: "Dr. Example Fern" },
      pharmacy: { id: w.pharmacy.id, name: "Maple Corner Pharmacy" },
    });

    const plan = await callTool(handler, token, "dose_schedule");
    const rounds = (plan.structuredContent.days as { rounds: Round[] }[]).flatMap((d) => d.rounds);
    const holding = rounds.filter((r) => r.medications.some((m) => m.medicationId === medicationId));
    expect(new Set(holding.map((r) => r.time))).toEqual(new Set(["08:00", "14:00"]));
    expect(holding.find((r) => r.time === "08:00")?.name).toBe("Morning");

    const timeline = await callTool(handler, token, "list_timeline", { kinds: ["medicationChange"] });
    const entries = timeline.structuredContent.entries as {
      details: { medicationId?: string; change?: string };
      via: string | null;
    }[];
    const started = entries.filter((e) => e.details.medicationId === medicationId);
    expect(started.map((e) => [e.details.change, e.via])).toEqual([["started", CLIENT]]);
  });

  it("adds an as-needed one with a most a day", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Acetaminophen",
      type: "otc",
      strength: "500 mg",
      schedule: { type: "asNeeded", maxPerDay: 4 },
    });
    expect(added.isError).toBeFalsy();
    expect(added.structuredContent.schedule).toBe("As needed, up to 4 in 24 hours");
    const meds = (await callTool(handler, token, "list_medications")).structuredContent
      .medications as Listed[];
    expect(meds.find((m) => m.id === added.structuredContent.medicationId)).toMatchObject({
      type: "otc",
      maxPerDay: 4,
      schedule: "As needed, up to 4 in 24 hours",
    });
  });

  it("adds an as-needed one with a least gap, stored in minutes and worded", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Ibuprofen",
      type: "otc",
      strength: "200 mg",
      schedule: { type: "asNeeded", maxPerDay: 4, minHoursBetween: 6 },
    });
    expect(added.isError).toBeFalsy();
    expect(added.structuredContent.schedule).toBe("As needed, up to 4 in 24 hours, at least 6 hours apart");
    expect(textOf(added)).toContain("Schedule: As needed, up to 4 in 24 hours, at least 6 hours apart");
    const [stored] = await w.medications();
    expect(stored?.schedule).toEqual({ type: "asNeeded", maxPerDay: 4, minMinutes: 360 });
  });

  it("stores no gap when none is given, and no type when none is said", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Loratadine",
      schedule: { type: "asNeeded" },
    });
    expect(added.isError).toBeFalsy();
    expect(added.structuredContent.schedule).toBe("As needed");
    const [stored] = await w.medications();
    expect(stored?.schedule).toEqual({ type: "asNeeded" });
    expect(stored?.type).toBeNull();
  });

  it.each([
    [0, "At least 1 hour"],
    [25, "At most 24 hours"],
    [1.5, "Use whole hours"],
  ])("refuses a least gap of %s hours, writing nothing", async (minHoursBetween, message) => {
    const w = await world();
    const token = await w.connect();
    const refused = await callTool(handler, token, "add_medication", {
      name: "Ibuprofen",
      type: "otc",
      schedule: { type: "asNeeded", minHoursBetween },
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "connectorTool:invalid", issues: [{ path: "schedule.minHoursBetween", message }] },
    });
    expect(await w.medications()).toHaveLength(0);
  });

  it("adds one with an unknown schedule: never due, a dose of it on its own, changed to set times and back", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Famotidine",
      type: "otc",
      schedule: { type: "unknown" },
    });
    expect(added.isError).toBeFalsy();
    expect(added.structuredContent.schedule).toBe("Schedule unknown");
    const medicationId = added.structuredContent.medicationId as string;

    const listed = await callTool(handler, token, "list_medications");
    expect(listed.structuredContent.medications).toMatchObject([
      { id: medicationId, schedule: "Schedule unknown", asNeeded: false },
    ]);
    for (const tool of ["todays_doses", "dose_schedule"]) {
      const plan = await callTool(handler, token, tool);
      expect(plan.isError).toBeFalsy();
      expect(JSON.stringify(plan.structuredContent)).not.toContain(medicationId);
    }

    const dose = { medicationId, status: "given" };
    const first = await callTool(handler, token, "log_dose", dose);
    const second = await callTool(handler, token, "log_dose", dose);
    expect([first.isError, second.isError]).toEqual([undefined, undefined]);
    const idsOf = (answer: typeof first) => (answer.structuredContent as { entryIds: string[] }).entryIds;
    expect(idsOf(second)).not.toEqual(idsOf(first));
    const timeline = await callTool(handler, token, "list_timeline", { kinds: ["dose"] });
    const doses = timeline.structuredContent.entries as { details: Record<string, unknown> }[];
    expect(doses).toHaveLength(2);
    for (const { details } of doses) {
      expect(details.passId).toBeUndefined();
      expect(details.scheduledFor).toBeUndefined();
    }

    for (const schedule of [{ type: "scheduled", slots: [{ time: "08:00" }] }, { type: "unknown" }]) {
      const changed = await callTool(handler, token, "update_medication", { medicationId, schedule });
      expect(changed.isError).toBeFalsy();
      const [stored] = await w.medications();
      expect(stored?.schedule).toEqual(schedule);
    }

    const imported = await callTool(handler, token, "import_records", {
      records: [
        { kind: "medication", externalId: "1", name: "Examplol", type: "otc", schedule: { type: "unknown" } },
      ],
    });
    expect(imported.structuredContent.records).toMatchObject([{ outcome: "added" }]);
    expect((await w.medications()).map((m) => m.schedule)).toEqual([
      { type: "unknown" },
      { type: "unknown" },
    ]);
  });

  it("adds one every 4 hours from the due time, listed with its text and due in todays_doses", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Ondansetron",
      type: "prescription",
      strength: "4 mg",
      dose: "1 tablet",
      schedule: { type: "interval", everyHours: 4, from: "due" },
    });
    expect(added.isError).toBeFalsy();
    const medicationId = added.structuredContent.medicationId as string;
    expect(added.structuredContent.schedule).toBe("Every 4 hours, from the due time");
    expect(textOf(added)).toContain("Schedule: Every 4 hours, from the due time");
    const [stored] = await w.medications();
    // Its first dose is now, by default.
    expect(stored?.schedule).toMatchObject({ type: "interval", everyMinutes: 240, from: "due" });

    const listed = await callTool(handler, token, "list_medications");
    expect(
      (listed.structuredContent.medications as Listed[]).find((m) => m.id === medicationId),
    ).toMatchObject({
      schedule: "Every 4 hours, from the due time",
      maxPerDay: null,
    });
    expect(textOf(listed)).toContain(
      "Ondansetron 4 mg · Prescription · 1 tablet · Every 4 hours, from the due time",
    );

    const today = await callTool(handler, token, "todays_doses");
    const slots = (
      today.structuredContent.passes as {
        slots: { medicationId: string; state: string; interval: string | null }[];
      }[]
    ).flatMap((p) => p.slots);
    const mine = slots.filter((s) => s.medicationId === medicationId);
    expect(mine.length).toBeGreaterThanOrEqual(1);
    expect(mine[0]).toMatchObject({ state: "due", interval: "every 4 hours, from the due time" });
    expect(textOf(today)).toContain("Ondansetron 4 mg, 1 tablet (every 4 hours, from the due time)");
  });

  it.each([0, 25])("refuses an interval of %i hours, writing nothing", async (everyHours) => {
    const w = await world();
    const token = await w.connect();
    const refused = await callTool(handler, token, "add_medication", {
      name: "Ondansetron",
      type: "prescription",
      schedule: { type: "interval", everyHours, from: "given" },
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({
      error: { code: "connectorTool:invalid", issues: [{ path: "schedule.everyHours" }] },
    });
    expect(await w.medications()).toHaveLength(0);
  });

  it("adds one into an every-few-hours med time and one into an as-needed med time, each its one slot", async () => {
    const w = await world();
    const { comfort, rescue } = await w.timedPasses();
    const token = await w.connect();

    const everyFew = await callTool(handler, token, "add_medication", {
      name: "Ondansetron",
      type: "prescription",
      strength: "4 mg",
      schedule: { type: "scheduled", slots: [{ medTime: "comfort" }] },
    });
    expect(everyFew.isError).toBeFalsy();
    const asNeeded = await callTool(handler, token, "add_medication", {
      name: "Albuterol",
      type: "prescription",
      schedule: { type: "scheduled", slots: [{ medTime: "Rescue" }] },
    });
    expect(asNeeded.isError).toBeFalsy();
    const everyFewId = everyFew.structuredContent.medicationId as string;
    const asNeededId = asNeeded.structuredContent.medicationId as string;

    const rows = await w.medications();
    const stored = new Map(rows.map((m) => [m.id, m.schedule]));
    expect(stored.get(everyFewId)).toEqual({ type: "scheduled", slots: [{ passId: comfort.id }] });
    expect(stored.get(asNeededId)).toEqual({ type: "scheduled", slots: [{ passId: rescue.id }] });

    // Read back on the med time's rhythm: the interval one due in Comfort's round, the
    // as-needed one counted against Rescue's most a day. Read two days after it was added
    // (the database's clock): on that day a round shows only from then, so late in the
    // recipient's day the next falls tomorrow and today has none.
    const added = rows.find((m) => m.id === everyFewId)!.createdAt;
    const later = new Date(new Date(added).getTime() + 2 * 24 * 60 * 60 * 1000);
    const today = await callTool(mcpHandler({ now: () => later }), token, "todays_doses");
    const rounds = today.structuredContent.passes as {
      passId: string | null;
      slots: { medicationId: string; interval: string | null }[];
    }[];
    const comfortSlots = rounds
      .filter((r) => r.passId === comfort.id)
      .flatMap((r) => r.slots)
      .filter((s) => s.medicationId === everyFewId);
    expect(comfortSlots.length).toBeGreaterThanOrEqual(1);
    expect(comfortSlots[0]?.interval).toBe("every 4 hours, from the due time");
    expect(rounds.flatMap((r) => r.slots).some((s) => s.medicationId === asNeededId)).toBe(false);
    const asNeededRows = today.structuredContent.asNeeded as {
      medicationId: string;
      maxPerDay: number | null;
    }[];
    expect(asNeededRows.find((a) => a.medicationId === asNeededId)).toMatchObject({ maxPerDay: 3 });
  });

  it("refuses a timed med time beside another slot, naming it, writing nothing; clock ones still mix", async () => {
    const w = await world();
    await w.timedPasses();
    const token = await w.connect();

    for (const [medTime, other] of [
      ["Rescue", { time: "14:00" }],
      ["Comfort", { medTime: "Morning" }],
    ] as const) {
      const refused = await callTool(handler, token, "add_medication", {
        name: "Albuterol",
        type: "prescription",
        schedule: { type: "scheduled", slots: [other, { medTime }] },
      });
      expect(refused.isError).toBe(true);
      const issues = refused.structuredContent.error as {
        code: string;
        issues: { path: string; message: string }[];
      };
      expect(issues).toMatchObject({ code: "connectorTool:invalid", issues: [{ path: "schedule.slots" }] });
      expect(issues.issues[0]?.message).toContain(medTime);
    }
    expect(await w.medications()).toHaveLength(0);

    const clock = await callTool(handler, token, "add_medication", {
      name: "Metformin",
      type: "prescription",
      schedule: {
        type: "scheduled",
        slots: [{ medTime: "Morning" }, { medTime: "Evening" }, { time: "14:00" }],
      },
    });
    expect(clock.isError).toBeFalsy();
    expect(await w.medications()).toHaveLength(1);
  });

  it("refuses an unknown med time, a slot with both, and a clinician as pharmacy, writing nothing", async () => {
    const w = await world();
    const token = await w.connect();
    const base = { name: "Metformin", type: "prescription", schedule: { type: "asNeeded" } };

    const unknown = await callTool(handler, token, "add_medication", {
      ...base,
      schedule: { type: "scheduled", slots: [{ time: "12:00" }, { medTime: "Bedtime" }] },
    });
    expect(unknown.isError).toBe(true);
    expect(unknown.structuredContent).toMatchObject({
      error: {
        code: "connectorTool:invalid",
        issues: [
          {
            path: "schedule.slots.1.medTime",
            message: "No med time called Bedtime. Med times: Morning (08:00), Evening (20:00).",
          },
        ],
      },
    });

    const both = await callTool(handler, token, "add_medication", {
      ...base,
      schedule: { type: "scheduled", slots: [{ medTime: "Morning", time: "08:00" }] },
    });
    expect(both.isError).toBe(true);
    expect(both.structuredContent).toMatchObject({ error: { code: "mcp:invalidArguments" } });

    const badPharmacy = await callTool(handler, token, "add_medication", {
      ...base,
      pharmacyId: w.clinician.id,
    });
    expect(badPharmacy.isError).toBe(true);
    expect(badPharmacy.structuredContent).toMatchObject({
      error: { code: "medicationService:badPharmacy", issues: [{ path: "pharmacyId" }] },
    });

    expect(await w.medications()).toHaveLength(0);
  });

  it("adds nothing for the same name and strength again, answering with the first one", async () => {
    const w = await world();
    const token = await w.connect();
    const first = await callTool(handler, token, "add_medication", {
      name: "Vitamin D3",
      type: "supplement",
      strength: "1000 IU",
      schedule: { type: "scheduled", slots: [{ medTime: "Morning" }] },
    });
    const firstId = first.structuredContent.medicationId as string;

    const again = await callTool(handler, token, "add_medication", {
      name: "  vitamin   d3 ",
      type: "supplement",
      strength: "1000 iu",
      schedule: { type: "asNeeded" },
    });
    expect(again.isError).toBeFalsy();
    expect(again.structuredContent).toMatchObject({ medicationId: firstId, alreadyThere: true });
    expect(textOf(again)).toBe(
      `Already on the medication list, nothing added: Vitamin D3 1000 IU\n${TEST_ORIGIN}/app/groups/${w.group.id}/medications/${firstId}`,
    );
    expect(await w.medications()).toHaveLength(1);

    // Another strength is another medication.
    const other = await callTool(handler, token, "add_medication", {
      name: "Vitamin D3",
      type: "supplement",
      schedule: { type: "asNeeded" },
    });
    expect(other.structuredContent.alreadyThere).toBeUndefined();
    expect(await w.medications()).toHaveLength(2);
  });

  it("knows a brand kept with its ingredient by that ingredient's strength alone", async () => {
    const w = await world();
    const token = await w.connect();
    const { id } = await w.branded();
    const add = (strength: string) =>
      callTool(handler, token, "add_medication", {
        name: "Examplol",
        type: "otc",
        strength,
        schedule: { type: "asNeeded" },
      });
    for (const same of ["325 mg", "325MG", "acetaminophen 325 mg"])
      expect((await add(same)).structuredContent).toMatchObject({ medicationId: id, alreadyThere: true });
    expect((await add("500 mg")).structuredContent.alreadyThere).toBeUndefined();
    expect(await w.medications()).toHaveLength(2);
  });

  describe("with its ingredients", () => {
    const ACETAMINOPHEN = { name: "acetaminophen", strength: "325 mg" };
    const GUAIFENESIN = { name: "guaifenesin", strength: "200 mg" };
    const cold = { name: "Example Cold", type: "otc", schedule: { type: "asNeeded" } };

    it("stores a line for each, knows the same ones in any order, and adds one with others", async () => {
      const w = await world();
      const token = await w.connect();
      const add = (rest: Record<string, unknown>) =>
        callTool(handler, token, "add_medication", { ...cold, ...rest });
      const first = await add({ ingredients: [ACETAMINOPHEN, GUAIFENESIN], amountsPer: "15 mL" });
      expect(first.isError).toBeFalsy();
      const { medicationId } = first.structuredContent;
      expect((await w.medications())[0]?.ingredients).toEqual({
        per: "15 mL",
        lines: [ACETAMINOPHEN, GUAIFENESIN],
      });
      const again = await add({
        ingredients: [GUAIFENESIN, { name: "Acetaminophen", strength: "325mg" }],
        amountsPer: "15 mL",
      });
      expect(again.structuredContent).toMatchObject({ medicationId, alreadyThere: true });
      const other = await add({
        ingredients: [ACETAMINOPHEN, { name: "phenylephrine", strength: "5 mg" }],
        amountsPer: "15 mL",
      });
      expect(other.structuredContent.alreadyThere).toBeUndefined();
      expect(await w.medications()).toHaveLength(2);
    });

    it("takes a line with no name as a strength, and adds it once", async () => {
      const w = await world();
      const token = await w.connect();
      const args = { ...cold, ingredients: [{ name: null, strength: "325 mg" }] };
      const first = await callTool(handler, token, "add_medication", args);
      const again = await callTool(handler, token, "add_medication", args);
      expect(again.structuredContent).toMatchObject({
        medicationId: first.structuredContent.medicationId as string,
        alreadyThere: true,
      });
      expect(await w.medications()).toHaveLength(1);
    });

    it("refuses a strength beside them, and amounts for nothing, writing nothing", async () => {
      const w = await world();
      const token = await w.connect();
      const refusedAt = async (rest: Record<string, unknown>) => {
        const out = await callTool(handler, token, "add_medication", { ...cold, ...rest });
        expect(out.isError).toBe(true);
        return (out.structuredContent.error as { issues: { path: string }[] }).issues.map((one) => one.path);
      };
      expect(await refusedAt({ strength: "325 mg", ingredients: [ACETAMINOPHEN] })).toEqual(["strength"]);
      expect(await refusedAt({ amountsPer: "15 mL" })).toEqual(["amountsPer"]);
      expect(await w.medications()).toEqual([]);
    });

    it("comes with an import too", async () => {
      const w = await world();
      const out = await callTool(handler, await w.connect(), "import_records", {
        source: "Test list",
        records: [
          { kind: "medication", externalId: "cold-1", ...cold, ingredients: [ACETAMINOPHEN, GUAIFENESIN] },
        ],
      });
      expect(out.isError).toBeFalsy();
      expect((await w.medications())[0]?.ingredients).toEqual({ lines: [ACETAMINOPHEN, GUAIFENESIN] });
    });
  });

  it("adds a completed one and a discontinued one, stopped, out of todays_doses, started when they started", async () => {
    const w = await world();
    const token = await w.connect();
    const completed = await callTool(handler, token, "add_medication", {
      name: "Amoxicillin",
      type: "prescription",
      strength: "500 mg",
      startedOn: "2025-03-10",
      status: "completed",
      stoppedOn: "2025-03-20",
      schedule: { type: "scheduled", slots: [{ medTime: "Morning" }] },
    });
    expect(completed.isError).toBeFalsy();
    expect(completed.structuredContent).toMatchObject({ status: "completed" });
    expect(textOf(completed).split("\n")[0]).toBe("Added a stopped medication: Amoxicillin · 500 mg");

    // Stopped yesterday with no start day: the due feed still loads it, today must not show it.
    const before = await callTool(handler, token, "todays_doses");
    const yesterday = addDays(before.structuredContent.day as string, -1);
    const discontinued = await callTool(handler, token, "add_medication", {
      name: "Sertraline",
      type: "prescription",
      status: "discontinued",
      stoppedOn: yesterday,
      stopReason: "sideEffects",
      stopNote: "Dizzy in the mornings",
      schedule: { type: "scheduled", slots: [{ medTime: "Morning" }, { time: "14:00" }] },
    });
    expect(discontinued.isError).toBeFalsy();
    const completedId = completed.structuredContent.medicationId as string;
    const discontinuedId = discontinued.structuredContent.medicationId as string;

    const stored = new Map((await w.medications()).map((m) => [m.id, m]));
    expect(stored.get(completedId)).toMatchObject({
      status: "completed",
      startedOn: "2025-03-10",
      stoppedOn: "2025-03-20",
      stopReason: null,
    });
    expect(stored.get(discontinuedId)).toMatchObject({
      status: "discontinued",
      stoppedOn: yesterday,
      stopReason: "sideEffects",
      stopNote: "Dizzy in the mornings",
    });

    const today = await callTool(handler, token, "todays_doses");
    const ids = JSON.stringify(today.structuredContent);
    expect(ids).not.toContain(completedId);
    expect(ids).not.toContain(discontinuedId);

    const timeline = await callTool(handler, token, "list_timeline", {
      kinds: ["medicationChange"],
      from: "2025-01-01T00:00:00Z",
    });
    const entries = timeline.structuredContent.entries as {
      occurredAt: string;
      details: { medicationId?: string; change?: string };
      via: string | null;
    }[];
    const startedOf = (id: string) =>
      entries
        .filter((e) => e.details.medicationId === id)
        .map((e) => [e.details.change, Date.parse(e.occurredAt), e.via]);
    expect(startedOf(completedId)).toEqual([["started", Date.parse("2025-03-10T00:00:00-07:00"), CLIENT]]);
    expect(startedOf(discontinuedId)).toEqual([
      ["started", zonedInstant(yesterday, "00:00", "America/Los_Angeles").getTime(), CLIENT],
    ]);
  });

  it("adds a completed one with no stop day, saying it's unknown, out of todays_doses", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Amoxicillin",
      type: "prescription",
      status: "completed",
      schedule: { type: "scheduled", slots: [{ medTime: "Morning" }] },
    });
    expect(added.isError).toBeFalsy();
    expect(textOf(added)).toContain("Completed, date unknown");
    const [stored] = await w.medications();
    expect(stored).toMatchObject({ status: "completed", stoppedOn: null });

    const today = await callTool(handler, token, "todays_doses");
    expect(JSON.stringify(today.structuredContent)).not.toContain(added.structuredContent.medicationId);
  });

  it("dates a current one's started entry the day it started", async () => {
    const w = await world();
    const token = await w.connect();
    const added = await callTool(handler, token, "add_medication", {
      name: "Lisinopril",
      type: "prescription",
      startedOn: "2025-06-01",
      schedule: { type: "scheduled", slots: [{ medTime: "Morning" }] },
    });
    const id = added.structuredContent.medicationId as string;
    const timeline = await callTool(handler, token, "list_timeline", {
      kinds: ["medicationChange"],
      from: "2025-01-01T00:00:00Z",
    });
    const entries = timeline.structuredContent.entries as {
      occurredAt: string;
      details: { medicationId?: string; change?: string };
    }[];
    expect(entries.filter((e) => e.details.medicationId === id).map((e) => Date.parse(e.occurredAt))).toEqual(
      [zonedInstant("2025-06-01", "00:00", "America/Los_Angeles").getTime()],
    );
  });

  it("refuses a past one that stopped before it started or a discontinued one without a reason, writing nothing", async () => {
    const w = await world();
    const token = await w.connect();
    const base = { name: "Sertraline", type: "prescription", schedule: { type: "asNeeded" } };
    for (const [extra, path] of [
      [{ status: "completed", startedOn: "2025-05-02", stoppedOn: "2025-05-01" }, "stoppedOn"],
      [{ status: "discontinued", stoppedOn: "2025-05-01" }, "stopReason"],
    ] as const) {
      const refused = await callTool(handler, token, "add_medication", { ...base, ...extra });
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toMatchObject({ error: { issues: [{ path }] } });
    }
    expect(await w.medications()).toHaveLength(0);
  });

  it("adds a past one with a current one's name and strength", async () => {
    const w = await world();
    const token = await w.connect();
    const current = await callTool(handler, token, "add_medication", {
      name: "Lisinopril",
      type: "prescription",
      strength: "10 mg",
      schedule: { type: "scheduled", slots: [{ medTime: "Morning" }] },
    });
    const past = await callTool(handler, token, "add_medication", {
      name: "Lisinopril",
      type: "prescription",
      strength: "10 mg",
      status: "completed",
      stoppedOn: "2025-02-01",
      schedule: { type: "scheduled", slots: [{ medTime: "Evening" }] },
    });
    expect(past.isError).toBeFalsy();
    expect(past.structuredContent.alreadyThere).toBeUndefined();
    expect(past.structuredContent.medicationId).not.toBe(current.structuredContent.medicationId);
    expect((await w.medications()).map((m) => m.status).sort()).toEqual(["completed", "current"]);
  });

  it("isn't for a read grant", async () => {
    const w = await world();
    const reader = await w.connect("read");
    const refused = await mcpPost(
      handler,
      reader,
      toolRequest("add_medication", { name: "Nope", type: "other", schedule: { type: "asNeeded" } }),
    );
    expect(refused.status).toBe(403);
    expect(refused.headers.get("www-authenticate")).toContain("insufficient_scope");
    expect(await w.medications()).toHaveLength(0);
  });
});
