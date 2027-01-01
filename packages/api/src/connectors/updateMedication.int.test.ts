import { careGroupService, medicationPassService, medicationService } from "@caretook/data";
import { describe, expect, it } from "vitest";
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

// update_medication through /mcp with tokens from the real OAuth dance: an
// edit stored with "via" on its change entry, the service's stop rules (a
// stop leaves todays_doses, a discontinue needs a reason, a restart clears
// the stop fields), and the grant's limits. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });
const CLIENT = "Test Claude";

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const medication = async (groupId: string) =>
    ok(
      await medicationService.create(owner.ctx, {
        groupId,
        name: "Lisinopril",
        type: "prescription",
        strength: "10 mg",
        dose: "1 tablet",
        directions: "With water",
        // As needed, so today lists it whatever the hour.
        schedule: { type: "asNeeded", maxPerDay: 4 },
      }),
    )!;
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope, clientName: CLIENT }))
      .tokens.access_token;
  const stored = async (id: string) => ok(await medicationService.getById(owner.ctx, id))!;
  return { owner, caretaker, group, medication, connect, stored };
};

type Entry = { details: { medicationId?: string; change?: string }; via: string | null };

const changesOf = async (token: string, medicationId: string) => {
  const timeline = await callTool(handler, token, "list_timeline", { kinds: ["medicationChange"] });
  return (timeline.structuredContent.entries as Entry[])
    .filter((e) => e.details.medicationId === medicationId)
    .map((e) => [e.details.change, e.via]);
};

const onToday = async (token: string, medicationId: string) => {
  const today = await callTool(handler, token, "todays_doses");
  const { passes, asNeeded } = today.structuredContent as {
    passes: { slots: { medicationId: string }[] }[];
    asNeeded: { medicationId: string }[];
  };
  return [...passes.flatMap((p) => p.slots), ...asNeeded].some((s) => s.medicationId === medicationId);
};

describe("update_medication", () => {
  it("stores a dose and directions edit, its change entry via the assistant", async () => {
    const w = await world();
    const med = await w.medication(w.group.id);
    const token = await w.connect();

    const updated = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      dose: "2 tablets",
      directions: "With food",
      reason: "Blood pressure",
    });
    expect(updated.isError).toBeFalsy();
    const url = `${TEST_ORIGIN}/app/groups/${w.group.id}/medications/${med.id}`;
    expect(updated.structuredContent).toMatchObject({ medicationId: med.id, url, via: CLIENT });
    expect(textOf(updated)).toContain(url);
    expect(await w.stored(med.id)).toMatchObject({
      dose: "2 tablets",
      directions: "With food",
      reason: "Blood pressure",
      status: "current",
    });
    expect(await changesOf(token, med.id)).toEqual(
      expect.arrayContaining([
        ["started", null],
        ["changed", CLIENT],
      ]),
    );
  });

  it("stops it with a day and reason, off todays_doses, and back to current clears the stop", async () => {
    const w = await world();
    const med = await w.medication(w.group.id);
    const token = await w.connect();
    expect(await onToday(token, med.id)).toBe(true);

    const noReason = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      status: "discontinued",
      stoppedOn: "2026-11-30",
    });
    expect(noReason.isError).toBe(true);
    expect(noReason.structuredContent).toMatchObject({
      error: { code: "medicationService:invalid", issues: [{ path: "stopReason" }] },
    });
    expect((await w.stored(med.id)).status).toBe("current");

    const stopped = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      status: "discontinued",
      stoppedOn: "2026-11-30",
      stopReason: "sideEffects",
      stopNote: "Dizzy in the mornings",
    });
    expect(stopped.isError).toBeFalsy();
    expect(await w.stored(med.id)).toMatchObject({
      status: "discontinued",
      stoppedOn: "2026-11-30",
      stopReason: "sideEffects",
      stopNote: "Dizzy in the mornings",
    });
    expect(await onToday(token, med.id)).toBe(false);

    const resumed = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      status: "current",
    });
    expect(resumed.isError).toBeFalsy();
    expect(await w.stored(med.id)).toMatchObject({
      status: "current",
      stoppedOn: null,
      stopReason: null,
      stopNote: null,
    });
    expect(await changesOf(token, med.id)).toEqual(
      expect.arrayContaining([
        ["stopped", CLIENT],
        ["resumed", CLIENT],
      ]),
    );
  });

  it("refuses another group's medication, even one the member sees there, and no change at all", async () => {
    const w = await world();
    const { group: other } = await createGroup(w.owner, [{ user: w.caretaker.user, role: "caretaker" }]);
    const theirs = await w.medication(other.id);
    const mine = await w.medication(w.group.id);
    const token = await w.connect();

    const refused = await callTool(handler, token, "update_medication", {
      medicationId: theirs.id,
      dose: "5 tablets",
    });
    expect(refused.isError).toBe(true);
    expect(refused.structuredContent).toMatchObject({ error: { code: "medicationService:notFound" } });
    expect((await w.stored(theirs.id)).dose).toBe("1 tablet");

    const empty = await callTool(handler, token, "update_medication", { medicationId: mine.id });
    expect(empty.isError).toBe(true);
    expect(empty.structuredContent).toMatchObject({ error: { code: "connectorTool:invalid" } });
  });

  it("isn't for a read grant", async () => {
    const w = await world();
    const med = await w.medication(w.group.id);
    const reader = await w.connect("read");
    const refused = await mcpPost(
      handler,
      reader,
      toolRequest("update_medication", { medicationId: med.id, dose: "2 tablets" }),
    );
    expect(refused.status).toBe(403);
    expect(refused.headers.get("www-authenticate")).toContain("insufficient_scope");
    expect((await w.stored(med.id)).dose).toBe("1 tablet");
  });

  it("moves a medication's schedule from a clock time to a Med time, every few hours and as needed, one change entry each", async () => {
    const w = await world();
    const med = ok(
      await medicationService.create(w.owner.ctx, {
        groupId: w.group.id,
        name: "Metformin",
        type: "prescription",
        schedule: { type: "scheduled", slots: [{ time: "14:00" }] },
      }),
    )!;
    const token = await w.connect();
    const passes = ok(await medicationPassService.list(w.owner.ctx, { groupId: w.group.id })).data;
    const evening = passes.find((p) => p.name === "Evening")!;
    const changes = async () => (await changesOf(token, med.id)).filter(([c]) => c === "changed");

    const named = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      schedule: { type: "scheduled", slots: [{ medTime: "evening" }] },
    });
    expect(named.isError).toBeFalsy();
    expect(await w.stored(med.id)).toMatchObject({
      schedule: { type: "scheduled", slots: [{ passId: evening.id }] },
    });
    expect(await changes()).toHaveLength(1);

    const interval = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      schedule: { type: "interval", everyHours: 6, from: "given" },
    });
    expect(interval.isError).toBeFalsy();
    expect(await w.stored(med.id)).toMatchObject({
      schedule: { type: "interval", everyMinutes: 360, from: "given" },
    });
    expect(await changes()).toHaveLength(2);

    const asNeeded = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      schedule: { type: "asNeeded", maxPerDay: 3 },
    });
    expect(asNeeded.isError).toBeFalsy();
    expect(await w.stored(med.id)).toMatchObject({ schedule: { type: "asNeeded", maxPerDay: 3 } });
    expect(await changes()).toHaveLength(3);
  });

  it("says a strength wasn't changed on one that names its ingredients, and lists them all", async () => {
    const w = await world();
    const med = await w.medication(w.group.id);
    const ingredients = {
      per: "2 tablets",
      lines: ["zinc", "iron", "iodine", "copper", "calcium"].map((name) => ({ name, strength: "1 mg" })),
    };
    ok(await medicationService.update(w.owner.ctx, med.id, { name: "Daily Multi", ingredients }));
    const token = await w.connect();
    const answer = await callTool(handler, token, "update_medication", {
      medicationId: med.id,
      strength: "20 mg",
      dose: "2 tablets",
    });
    expect(answer.structuredContent).toMatchObject({ strengthNotChanged: expect.any(String) as string });
    expect(await w.stored(med.id)).toMatchObject({ ingredients, dose: "2 tablets" });

    const list = await callTool(handler, token, "list_medications", {});
    const said = ["Zinc", "Iron", "Iodine", "Copper", "Calcium"]
      .map((name) => `${name} 1 mg/2 tablets`)
      .join(", ");
    expect(list.structuredContent.medications).toMatchObject([
      { title: `Daily Multi (${said})`, strength: said, amountsPer: "2 tablets" },
    ]);
    expect(textOf(list)).toContain(said);
  });

  it("changes ingredients and what they are for, each change said in the answer and the history; null clears them", async () => {
    const w = await world();
    const med = await w.medication(w.group.id);
    const token = await w.connect();
    const update = async (args: Record<string, unknown>) => {
      const answer = await callTool(handler, token, "update_medication", { medicationId: med.id, ...args });
      expect(answer.isError).toBeFalsy();
      const { ingredients } = await w.stored(med.id);
      return { ingredients, said: (answer.structuredContent.changed as string[]).join() };
    };
    const zinc = { name: "zinc", strength: "11 mg" };
    const iron = (strength: string) => ({ name: "iron", strength });

    await update({ name: "Daily Multi", ingredients: [zinc, iron("81 mg")], amountsPer: "2 tablets" });
    // One strength put right: what the amounts are for stays.
    const fixed = await update({ ingredients: [zinc, iron("18 mg")] });
    expect(fixed.ingredients).toEqual({ per: "2 tablets", lines: [zinc, iron("18 mg")] });
    expect(fixed.said).toMatch(/Iron 81 mg.*→.*Iron 18 mg/);
    const { entries } = (await callTool(handler, token, "list_timeline", { kinds: ["medicationChange"] }))
      .structuredContent as { entries: { details: Record<string, Record<string, string>> }[] };
    const correction = entries.find(({ details }) => details.after?.strength?.includes("Iron 18 mg"));
    expect(correction?.details.before?.strength).toContain("Iron 81 mg");
    const per = await update({ amountsPer: "1 tablet" });
    expect(per.ingredients).toEqual({ per: "1 tablet", lines: [zinc, iron("18 mg")] });
    expect(per.said).toContain("11 mg/1 tablet");

    // With no strengths, and under a name that says them all, the strength's own text never changes.
    await update({ name: "Zinc and iron", ingredients: [{ name: "zinc" }], amountsPer: null });
    expect((await update({ ingredients: [{ name: "zinc" }, { name: "iron" }] })).said).toContain(
      "Zinc, Iron",
    );
    expect((await update({ amountsPer: "2 gummies" })).said).toContain("(2 gummies)");
    expect((await update({ ingredients: [{ name: "zinc" }] })).said).toMatch(/Zinc, Iron.*→ Zinc \(/);

    expect((await update({ ingredients: null })).ingredients).toBeNull();
    // The start (the person's own), then one entry for each of the eight saves.
    expect((await changesOf(token, med.id)).filter(([change]) => change === "changed")).toHaveLength(8);
  });

  it("refuses an unknown Med time and a timed Med time beside a clock time at schedule.slots, changing nothing", async () => {
    const w = await world();
    ok(
      await medicationPassService.create(w.owner.ctx, {
        groupId: w.group.id,
        name: "Rescue",
        time: "12:00",
        timing: { type: "asNeeded", maxPerDay: 3 },
      }),
    );
    const med = await w.medication(w.group.id);
    const token = await w.connect();

    for (const [slots, path] of [
      [[{ medTime: "Bedtime snack" }], "schedule.slots.0.medTime"],
      [[{ time: "14:00" }, { medTime: "Rescue" }], "schedule.slots"],
    ] as const) {
      const refused = await callTool(handler, token, "update_medication", {
        medicationId: med.id,
        schedule: { type: "scheduled", slots },
      });
      expect(refused.isError).toBe(true);
      expect(refused.structuredContent).toMatchObject({
        error: { code: "connectorTool:invalid", issues: [{ path }] },
      });
    }
    expect(await w.stored(med.id)).toMatchObject({ schedule: { type: "asNeeded", maxPerDay: 4 } });
    expect(await changesOf(token, med.id)).toEqual([["started", null]]);
  });
});
