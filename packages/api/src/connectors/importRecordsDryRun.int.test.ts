import {
  careGroupService,
  connectorImportKeyModel,
  connectorImportKeySchema,
  getDb,
  medicationService,
  providerService,
  timelineEntryService,
  todoService,
} from "@caretook/data";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok, system } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf, UUID } from "./testing";

// import_records' trial (`dryRun`) through /mcp: it answers as the same call
// then does for real and leaves nothing behind, tells a record naming one
// that is nowhere yet from a refused one, and never gives the id of a record
// it undid. All data is fictional.

const handler = mcpHandler();

type Answer = {
  externalId: string;
  outcome: string;
  id: string | null;
  repeatInCall?: boolean;
  warnings?: string[];
  error?: { code: string; issues: { path: string; message: string }[] };
};

// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

const world = async () => {
  const owner = await createUser("owner");
  await enablePasswordSignIn(owner.user.id);
  const { group } = await createGroup(owner, []);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  const { tokens } = await connectAssistant({
    email: owner.user.email,
    groupId: group.id,
    clientName: "Test Importer",
  });
  const send = (records: Record<string, unknown>[], dryRun?: boolean) =>
    callTool(handler, tokens.access_token, "import_records", { records, dryRun });
  const answered = async (records: Record<string, unknown>[], dryRun?: boolean) => {
    const result = await send(records, dryRun);
    expect(result.isError, textOf(result)).toBeFalsy();
    return {
      answers: result.structuredContent.records as Answer[],
      structured: result.structuredContent,
      text: textOf(result),
    };
  };
  const inGroup = { groupId: group.id, limit: 200 };
  return {
    owner,
    group,
    send,
    trial: (records: Record<string, unknown>[]) => answered(records, true),
    importRecords: (records: Record<string, unknown>[]) => answered(records),
    setReadOnly: (on: boolean) =>
      careGroupService.update(owner.ctx, { filter: byId, data: { connectorsReadOnly: on } }),
    counts: async () => ({
      entries: ok(await timelineEntryService.list(owner.ctx, inGroup)).data.length,
      todos: ok(await todoService.list(owner.ctx, inGroup)).data.length,
      medications: ok(await medicationService.list(owner.ctx, inGroup)).data.length,
      providers: ok(await providerService.list(owner.ctx, inGroup)).data.length,
      keys: (await getDb().select().from(connectorImportKeySchema)).filter((k) => k.groupId === group.id)
        .length,
    }),
  };
};

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => {
  w = await world();
}, 30_000);

const provider = (externalId: string, name: string, rest: Record<string, unknown> = {}) => ({
  kind: "provider",
  externalId,
  name,
  ...rest,
});
const medication = (externalId: string, rest: Record<string, unknown> = {}) => ({
  kind: "medication",
  externalId,
  name: `Examplol ${externalId}`,
  type: "prescription",
  schedule: { type: "asNeeded" },
  ...rest,
});
const dose = (externalId: string, rest: Record<string, unknown>) => ({
  kind: "dose",
  externalId,
  status: "given",
  occurredAt: daysAgo(1),
  ...rest,
});
const todo = (externalId: string, rest: Record<string, unknown> = {}) => ({
  kind: "todo",
  externalId,
  title: "Book a ride",
  ...rest,
});

describe("import_records: a trial", { timeout: 30_000 }, () => {
  it("answers record by record as the same call then does for real, and keeps nothing", async () => {
    const {
      answers: [there],
    } = await w.importRecords([provider("there", "Dr. Juniper Vale")]);
    const records = [
      // Two and one hours ago: whatever the hour, since yesterday began, where the warnings look.
      dose("second", { medicationExternalId: "m", occurredAt: daysAgo(1 / 24) }),
      dose("first", { medicationExternalId: "m", occurredAt: daysAgo(2 / 24) }),
      medication("m", {
        prescriberExternalId: "there",
        pharmacyExternalId: "pharmacy",
        schedule: { type: "asNeeded", minHoursBetween: 4 },
      }),
      provider("pharmacy", "Corner Pharmacy", { type: "pharmacy" }),
      provider("there", "Dr. Juniper Vale"),
      { kind: "note", externalId: "undated", text: "Went over the list.", providerExternalIds: ["there"] },
      { kind: "note", externalId: "ahead", text: "A plan.", occurredAt: daysAgo(-2) },
      todo("t", { medicationExternalId: "m" }),
    ];
    const before = await w.counts();
    const trial = await w.trial(records);
    expect(await w.counts()).toEqual(before);

    const real = await w.importRecords(records);
    const asReal = (a: Answer) => ({ ...a, outcome: a.outcome === "wouldAdd" ? "added" : a.outcome });
    const added = real.answers.filter((a) => a.outcome === "added");
    expect(real.answers.map((a) => a.outcome)).toEqual([
      "added",
      "added",
      "added",
      "added",
      "alreadyThere",
      "added",
      "refused",
      "added",
    ]);
    expect(real.answers.flatMap((a) => a.warnings ?? [])).toHaveLength(1);
    // The same answers, warnings and reasons, but no id for what a trial doesn't keep.
    expect(trial.answers.map(asReal)).toEqual(
      real.answers.map((a) => (a.outcome === "added" ? { ...a, id: null } : a)),
    );
    expect(trial.structured).toMatchObject({
      dryRun: true,
      wouldAdd: added.length,
      alreadyThere: 1,
      refused: 1,
      notImportedYet: 0,
      undated: real.structured.undated,
    });
    expect(trial.text.match(UUID)).toEqual([there!.id]);
    expect(real.structured).not.toHaveProperty("dryRun");
  });

  it("tells a record naming one in no call, or one that does, from one naming a refused record", async () => {
    const { answers, structured } = await w.trial([
      medication("waits", { prescriberExternalId: "elsewhere" }),
      dose("waits-too", { medicationExternalId: "waits" }),
      medication("bad", { schedule: { type: "nonsense" } }),
      dose("names-bad", { medicationExternalId: "bad" }),
      // One link may come later, the other names a refused record.
      todo("both", { providerExternalId: "elsewhere", medicationExternalId: "bad" }),
      // Itself: in this call, and never there before it.
      provider("itself", "Vale Clinic", { practiceExternalId: "itself" }),
    ]);
    expect(answers.map((a) => [a.externalId, a.outcome, a.error?.code])).toEqual([
      ["waits", "notImportedYet", "connectorTool:notImportedYet"],
      ["waits-too", "notImportedYet", "connectorTool:notImportedYet"],
      ["bad", "refused", "connectorTool:invalid"],
      ["names-bad", "refused", "connectorTool:invalid"],
      ["both", "refused", "connectorTool:invalid"],
      ["itself", "refused", "connectorTool:invalid"],
    ]);
    expect(answers[0]!.error?.issues.map((i) => i.path)).toEqual(["prescriberExternalId"]);
    expect(structured).toMatchObject({ wouldAdd: 0, refused: 4, notImportedYet: 2 });
  });

  it("tells a medication at a med time that may still come from one at a refused one, or with another fault", async () => {
    const at = (...names: string[]) => ({
      schedule: { type: "scheduled", slots: names.map((medTime) => ({ medTime })) },
    });
    const { answers } = await w.trial([
      medication("m", at("Elevenses")),
      dose("names-m", { medicationExternalId: "m" }),
      medication("link-too", { ...at("Elevenses"), prescriberExternalId: "elsewhere" }),
      { kind: "medTime", externalId: "kept", name: "Teatime", time: "16:30" },
      medication("at-kept", at("teatime")),
      { kind: "medTime", externalId: "bad", name: "Supper", time: "nonsense" },
      medication("at-bad", at("supper", "Elevenses")),
      dose("names-at-bad", { medicationExternalId: "at-bad" }),
      medication("bad-and-link", { ...at("Supper"), prescriberExternalId: "elsewhere" }),
      // Discontinued needs a reason, whenever its med time comes.
      medication("no-reason", { ...at("Elevenses"), status: "discontinued" }),
      medication("twice", at("Elevenses", "elevenses")),
    ]);
    expect(answers.map((a) => [a.externalId, a.outcome])).toEqual([
      ["m", "notImportedYet"],
      ["names-m", "notImportedYet"],
      ["link-too", "notImportedYet"],
      ["kept", "wouldAdd"],
      ["at-kept", "wouldAdd"],
      ["bad", "refused"],
      ["at-bad", "refused"],
      ["names-at-bad", "refused"],
      ["bad-and-link", "refused"],
      ["no-reason", "refused"],
      ["twice", "refused"],
    ]);
    expect(answers[2]!.error?.issues.map((i) => i.path)).toEqual([
      "prescriberExternalId",
      "schedule.slots.0.medTime",
    ]);
    expect(JSON.stringify(answers)).not.toContain("missingMedTimes");
  });

  it("refuses a record for its own fault, though it names one not imported yet", async () => {
    await w.importRecords([provider("there", "Dr. Juniper Vale")]);
    const before = await w.counts();
    const waiting = { providerExternalIds: ["there", "elsewhere"] };
    const note = { kind: "note", text: "Went over the list.", occurredAt: daysAgo(1), ...waiting };
    const { answers } = await w.trial([
      todo("assignee", { medicationExternalId: "elsewhere", assignee: "Nobody Known" }),
      todo("fine", { medicationExternalId: "elsewhere" }),
      { ...note, externalId: "ahead", occurredAt: daysAgo(-2) },
      { ...note, externalId: "past" },
    ]);
    expect(answers.map((a) => [a.externalId, a.outcome, a.error?.issues.map((i) => i.path)])).toEqual([
      ["assignee", "refused", ["assignee"]],
      ["fine", "notImportedYet", ["medicationExternalId"]],
      ["ahead", "refused", ["occurredAt"]],
      ["past", "notImportedYet", ["providerExternalIds"]],
    ]);
    expect(await w.counts()).toEqual(before);
  });

  it("refuses a practice or pharmacy at a practice not imported yet as the import does once it is", async () => {
    const at = { practiceExternalId: "later" };
    const records = [
      provider("practice", "Vale Clinic", { type: "practice", ...at }),
      provider("pharmacy", "Corner Pharmacy", { type: "pharmacy", ...at }),
      provider("clinician", "Dr. Juniper Vale", at),
      provider("both", "Hill Clinic", { type: "practice", website: "nonsense", ...at }),
      provider("website", "Dr. Wren Example", { website: "nonsense", ...at }),
    ];
    const before = await w.counts();
    const trial = await w.trial(records);
    expect(await w.counts()).toEqual(before);
    expect(trial.answers.map((a) => [a.externalId, a.outcome])).toEqual([
      ["practice", "refused"],
      ["pharmacy", "refused"],
      ["clinician", "notImportedYet"],
      ["both", "refused"],
      ["website", "refused"],
    ]);

    await w.importRecords([provider("later", "Lake Practice", { type: "practice" })]);
    const real = await w.importRecords(records);
    const refused = (answers: Answer[]) => answers.filter((a) => a.externalId !== "clinician");
    expect(refused(trial.answers)).toEqual(refused(real.answers));
    expect(real.answers.map((a) => a.outcome)).toEqual(["refused", "refused", "added", "refused", "refused"]);
  });

  it("gives a repeat within the call no id, and one of a stored record its id", async () => {
    const {
      answers: [stored],
    } = await w.importRecords([provider("old", "Dr. Rowan Example")]);
    const { answers, text } = await w.trial([
      todo("twice"),
      todo("twice"),
      provider("a", "Dr. Wren Example"),
      provider("b", "Dr. Wren Example"),
      provider("new-key", "Dr. Rowan Example"),
    ]);
    expect(answers.map((a) => [a.outcome, a.id, !!a.repeatInCall])).toEqual([
      ["wouldAdd", null, false],
      ["alreadyThere", null, true],
      ["wouldAdd", null, false],
      ["alreadyThere", null, true],
      ["alreadyThere", stored!.id, false],
    ]);
    expect(text.match(UUID)).toEqual([stored!.id]);
  });

  it("is refused while the group is read only", async () => {
    ok(await w.setReadOnly(true));
    const res = await w.send([todo("t")], true);
    expect(res.isError).toBe(true);
    expect(res.structuredContent).toMatchObject({ error: { code: "mcp:groupReadOnly" } });
  });

  it("runs once more after a deadlock, answers from the second try, and still keeps nothing", async () => {
    const before = await w.counts();
    const real = connectorImportKeyModel.create;
    // As the trial stores its first key, another import adds the missing provider, and Postgres stops the trial.
    const creates = vi.spyOn(connectorImportKeyModel, "create").mockImplementationOnce(async () => {
      const pharmacy = ok(
        await providerService.create(w.owner.ctx, {
          groupId: w.group.id,
          type: "pharmacy",
          name: "Corner Pharmacy",
        }),
      )!;
      ok(
        await real({
          ...system,
          data: { groupId: w.group.id, kind: "provider", externalId: "late", recordId: pharmacy.id },
        }),
      );
      throw Object.assign(new Error("deadlock detected"), { code: "40P01" });
    });
    try {
      const { answers } = await w.trial([medication("m", { pharmacyExternalId: "late" }), todo("t")]);
      expect(answers.map((a) => [a.outcome, a.id])).toEqual([
        ["wouldAdd", null],
        ["wouldAdd", null],
      ]);
      expect(creates).toHaveBeenCalledTimes(3);
    } finally {
      creates.mockRestore();
    }
    expect(await w.counts()).toEqual({
      ...before,
      providers: before.providers + 1,
      keys: before.keys + 1,
    });
  });
});
