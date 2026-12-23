import {
  careGroupService,
  entryEventService,
  getDb,
  medicationPassService,
  medicationService,
  providerPlaceModel,
  providerService,
  recipientConditionService,
  timelineEntryEventModel,
  timelineEntryProviderModel,
  timelineEntryService,
  timelineEntryTodoModel,
} from "@caretook/data";
import { addDays, dayInZone, zonedInstant } from "@caretook/data/domain";
import { beforeAll, describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler } from "./testing";

// import_records' links through /mcp: a record names another by the
// assistant's own id for it, from the same call in any order or an earlier
// one; a link that names nothing refuses its record alone, at its field. The
// tests share one group and tell their records apart by external id and name.
// All data is fictional.

const handler = mcpHandler();

type Issue = { path: string; message: string };
type Answer = {
  externalId: string;
  outcome: string;
  id: string | null;
  deleted?: boolean;
  error?: { code: string; issues: Issue[] };
};

// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const fromNow = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

const world = async () => {
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group, recipient } = await createGroup(owner, []);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  const writer = await connectAssistant({
    email: owner.user.email,
    groupId: group.id,
    clientName: "Test Importer",
  });
  const inGroup = { groupId: group.id, limit: 200 };
  return {
    owner,
    group,
    recipient,
    /** Any tool, as the importer. */
    call: (name: string, args: Record<string, unknown>) =>
      callTool(handler, writer.tokens.access_token, name, args),
    importRecords: async (records: Record<string, unknown>[]) => {
      const res = await callTool(handler, writer.tokens.access_token, "import_records", { records });
      return res.structuredContent.records as Answer[];
    },
    providers: async () => ok(await providerService.list(owner.ctx, inGroup)).data,
    medications: async () => ok(await medicationService.list(owner.ctx, inGroup)).data,
    conditions: async () => ok(await recipientConditionService.list(owner.ctx, inGroup)).data,
    entries: async () => ok(await timelineEntryService.list(owner.ctx, inGroup)).data,
    medTimes: async () => ok(await medicationPassService.list(owner.ctx, inGroup)).data,
  };
};

let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  w = await world();
}, 30_000);

const eqTo = (value: string) => ({ type: "eq" as const, value });
const entryProviders = async (entryId: string) =>
  ok(await timelineEntryProviderModel.list({ ...w.owner.ctx, filter: { entryId: eqTo(entryId) } }))
    .data.map((l) => l.providerId)
    .sort();

const provider = (externalId: string, name: string, rest: Record<string, unknown> = {}) => ({
  kind: "provider",
  externalId,
  name,
  ...rest,
});
const medication = (externalId: string, name: string, rest: Record<string, unknown> = {}) => ({
  kind: "medication",
  externalId,
  name,
  type: "prescription",
  schedule: { type: "asNeeded" },
  ...rest,
});
const note = (externalId: string, rest: Record<string, unknown>) => ({
  kind: "note",
  externalId,
  text: "Went over the list.",
  occurredAt: fromNow(-2),
  ...rest,
});
const dose = (externalId: string, rest: Record<string, unknown>) => ({
  kind: "dose",
  externalId,
  status: "given",
  occurredAt: fromNow(-1),
  ...rest,
});

describe("import_records: links by external id", { timeout: 30_000 }, () => {
  it("links records of one call sent in reverse order, then an earlier call's, and a re-run adds nothing", async () => {
    const records = [
      note("n", { providerExternalIds: ["a-clinician", "pharmacy"] }),
      { kind: "todo", externalId: "t", title: "Book a ride", eventExternalId: "e" },
      dose("d", { medicationExternalId: "m" }),
      { kind: "event", externalId: "e", title: "Eye exam", occurredAt: fromNow(9) },
      medication("m", "Examplol", {
        prescriberExternalId: "a-clinician",
        pharmacyExternalId: "pharmacy",
        schedule: { type: "scheduled", slots: [{ medTime: "Elevenses" }] },
      }),
      { kind: "condition", externalId: "c", name: "Glaucoma", diagnosedByExternalId: "a-clinician" },
      { kind: "medTime", externalId: "mt", name: "Elevenses", time: "11:00" },
      provider("pharmacy", "Corner Pharmacy", { type: "pharmacy" }),
      // A person, their lab and the lab's practice: each named one is written first.
      provider("a-clinician", "Dr. Juniper Vale", { placeExternalIds: ["m-lab", "z-practice"] }),
      provider("m-lab", "Vale Lab", { type: "lab", placeExternalIds: ["z-practice"] }),
      provider("z-practice", "Vale Clinic", { type: "practice" }),
    ];
    const first = await w.importRecords(records);
    expect(first.map((a) => [a.externalId, a.outcome, a.error])).toEqual(
      records.map((r) => [r.externalId, "added", undefined]),
    );
    const id = Object.fromEntries(first.map((a) => [a.externalId, a.id!]));

    const placeLinks = ok(
      await providerPlaceModel.list({ ...w.owner.ctx, filter: { groupId: eqTo(w.group.id) } }),
    ).data;
    const placesOf = (key: string) =>
      placeLinks.filter((l) => l.providerId === id[key]).map((l) => l.placeId);
    expect(placesOf("a-clinician").sort()).toEqual([id["m-lab"], id["z-practice"]].sort());
    expect(placesOf("m-lab")).toEqual([id["z-practice"]]);
    expect((await w.medTimes()).find((p) => p.name === "Elevenses")?.id).toBe(id.mt);
    expect((await w.medications()).find((m) => m.id === id.m)).toMatchObject({
      prescriberId: id["a-clinician"],
      pharmacyId: id.pharmacy,
      schedule: { type: "scheduled", slots: [{ passId: id.mt }] },
    });
    expect((await w.conditions()).find((c) => c.id === id.c)?.diagnosedById).toBe(id["a-clinician"]);
    expect((await w.entries()).find((e) => e.id === id.d)?.details).toMatchObject({ medicationId: id.m });
    const todoLinks = ok(
      await timelineEntryTodoModel.list({ ...w.owner.ctx, filter: { todoId: eqTo(id.t!) } }),
    ).data;
    expect(todoLinks.map((l) => l.entryId)).toEqual([id.e]);
    expect(await entryProviders(id.n!)).toEqual([id["a-clinician"], id.pharmacy].sort());

    const later = await w.importRecords([
      note("n2", { providerExternalIds: ["z-practice"] }),
      dose("d2", { medicationExternalId: "m", occurredAt: fromNow(-3) }),
    ]);
    expect(later.map((a) => a.outcome)).toEqual(["added", "added"]);
    expect(await entryProviders(later[0]!.id!)).toEqual([id["z-practice"]]);
    expect((await w.entries()).find((e) => e.id === later[1]!.id)?.details).toMatchObject({
      medicationId: id.m,
    });

    // Also when a link names nothing any more.
    const counts = async () =>
      (await Promise.all([w.providers(), w.medications(), w.conditions(), w.entries()])).map((l) => l.length);
    const before = await counts();
    const again = await w.importRecords([
      { ...records[0], providerExternalIds: ["nobody"] },
      ...records.slice(1),
    ]);
    expect(again.map((a) => [a.outcome, a.id, !!a.deleted])).toEqual(
      first.map((a) => ["alreadyThere", a.id, false]),
    );
    expect(await counts()).toEqual(before);
  });

  it("refuses only the record whose link isn't there, or whose named record was refused, at its field", async () => {
    const answers = await w.importRecords([
      medication("lost", "Samplozine", { prescriberExternalId: "7" }),
      note("half", { providerExternalIds: ["kept", "8"] }),
      // An id of another kind isn't a provider's.
      { kind: "condition", externalId: "other-kind", name: "Cataract", diagnosedByExternalId: "half" },
      dose("chain", { medicationExternalId: "lost" }),
      provider("kept", "Dr. Rowan Example"),
    ]);
    expect(answers.map((a) => a.outcome)).toEqual(["refused", "refused", "refused", "refused", "added"]);
    const missing = (path: string, kind: string, id: string) => [
      {
        path,
        message: `No ${kind} with the externalId "${id}" here: add it in this call or an earlier one`,
      },
    ];
    expect(answers.slice(0, 4).map((a) => a.error?.issues)).toEqual([
      missing("prescriberExternalId", "provider", "7"),
      missing("providerExternalIds", "provider", "8"),
      missing("diagnosedByExternalId", "provider", "half"),
      missing("medicationExternalId", "medication", "lost"),
    ]);
    expect((await w.medications()).some((m) => m.name === "Samplozine")).toBe(false);
  });

  it("refuses both fields for one link, a dose with neither, and a bad external id, each at the field sent", async () => {
    const someId = crypto.randomUUID();
    const answers = await w.importRecords([
      provider("shape", "Dr. Wren Example"),
      medication("both", "Samplozine", { prescriberId: someId, prescriberExternalId: "shape" }),
      note("both-lists", { providerIds: [someId], providerExternalIds: ["shape"] }),
      dose("neither", {}),
      dose("empty", { medicationExternalId: "" }),
      note("many", { providerExternalIds: Array(21).fill("shape") }),
    ]);
    expect(answers.map((a) => a.outcome)).toEqual(["added", ...Array<string>(5).fill("refused")]);
    expect(answers[1]!.error?.issues).toEqual([
      {
        path: "prescriberExternalId",
        message: "Give either prescriberId or prescriberExternalId, not both",
      },
    ]);
    expect(answers.slice(2).map((a) => a.error?.issues.map((i) => i.path))).toEqual([
      ["providerExternalIds"],
      ["medicationId"],
      ["medicationExternalId"],
      ["providerExternalIds"],
    ]);
  });

  it("gives a link to a record since deleted its tool's own refusal", async () => {
    const [gone] = await w.importRecords([provider("gone", "Dr. Ash Example")]);
    ok(await providerService.remove(w.owner.ctx, gone!.id!));
    const [byLink, byId] = await w.importRecords([
      medication("g1", "Placebene", { prescriberExternalId: "gone" }),
      medication("g2", "Placebene", { prescriberId: gone!.id }),
    ]);
    expect(byLink).toMatchObject({ outcome: "refused", error: { code: "medicationService:badPrescriber" } });
    expect(byLink!.error).toEqual(byId!.error);
  });

  it("links entries to an event of the same call or an earlier one; not a dose already there, nor a trial's; the undo takes the links", async () => {
    const linksOf = async (entryIds: readonly string[]) =>
      ok(
        await timelineEntryEventModel.list({
          ...w.owner.ctx,
          filter: { entryId: { type: "inArray", value: [...entryIds] } },
        }),
      ).data.map((l) => [l.entryId, l.eventId]);
    const records = [
      {
        kind: "vitals",
        externalId: "ev-v",
        readings: [{ type: "heartRate", value: 112 }],
        eventExternalIds: ["er"],
      },
      { kind: "event", externalId: "er", title: "ER visit", occurredAt: fromNow(-3) },
    ];
    const first = await w.call("import_records", { records });
    const importId = first.structuredContent.importId as string;
    const [vital, er] = (first.structuredContent.records as Answer[]).map((a) => a.id!);
    expect(await linksOf([vital!])).toEqual([[vital, er]]);

    const later = (
      await w.call("import_records", {
        importId,
        records: [{ kind: "symptom", externalId: "ev-s", name: "Short of breath", eventExternalIds: ["er"] }],
      })
    ).structuredContent.records as Answer[];
    const symptom = later[0]!.id!;
    expect(await linksOf([symptom])).toEqual([[symptom, er]]);

    // Again: nothing added, nothing linked twice.
    const again = (await w.call("import_records", { importId, records })).structuredContent
      .records as Answer[];
    expect(again.map((a) => a.outcome)).toEqual(["alreadyThere", "alreadyThere"]);
    expect(await linksOf([vital!, symptom])).toHaveLength(2);

    // A trial writes nothing.
    const entries = (await w.entries()).length;
    const trial = await w.call("import_records", {
      dryRun: true,
      records: [note("ev-trial", { eventExternalIds: ["er"] })],
    });
    expect((trial.structuredContent.records as Answer[])[0]?.outcome).not.toBe("refused");
    expect((await w.entries()).length).toBe(entries);

    // A dose the app had before the import is taken for it, and gets no link.
    const zone = w.recipient.timeZone;
    const morning = (await w.medTimes()).find((p) => p.name === "Morning")!;
    const pill = ok(
      await medicationService.create(
        w.owner.ctx,
        {
          groupId: w.group.id,
          name: "Samplorin",
          dose: "1 tablet",
          type: "prescription",
          schedule: { type: "scheduled", slots: [{ passId: morning.id }] },
        } as never,
        { changedAt: fromNow(-30) },
      ),
    )!;
    await getDb().$client.query(`UPDATE medication SET created_at = $1 WHERE id = $2`, [
      fromNow(-30),
      pill.id,
    ]);
    // eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
    const yesterday = addDays(dayInZone(new Date(), zone), -1);
    const given = {
      medicationId: pill.id,
      status: "given",
      occurredAt: zonedInstant(yesterday, morning.time, zone).toISOString(),
    };
    const there = (await w.call("log_dose", given)).structuredContent.entryIds![0]!;
    const taken = (
      await w.call("import_records", {
        importId,
        records: [dose("ev-d", { ...given, eventExternalIds: ["er"] })],
      })
    ).structuredContent.records as Answer[];
    expect(taken[0]?.id).toBe(there);
    expect(await linksOf([there])).toEqual([]);

    // The undo takes what the import added, with its links.
    expect((await w.call("undo_import", { importId })).isError).toBeUndefined();
    // Gone with their entries: no read joins a deleted end.
    expect(ok(await entryEventService.eventsOf(w.owner.ctx, [vital!, symptom])).size).toBe(0);
    const left = new Set((await w.entries()).map((e) => e.id));
    expect([vital, symptom, er].filter((id) => left.has(id!))).toEqual([]);
  });
});
