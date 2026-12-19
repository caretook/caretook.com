import {
  careGroupService,
  carePeriodService,
  careRecipientDetailsService,
  connectorImportKeyModel,
  medicationPassService,
  medicationService,
  timelineEntryService,
} from "@caretook/data";
import { timeInZone } from "@caretook/data/domain";
import { doseWarningText } from "@caretook/data/schema";
import { describe, expect, it, vi } from "vitest";
import { createGroup, createUser, ok, system } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// import_records' vitals, symptoms, doses, outside contacts, care periods and
// Med times through /mcp: each is added by its own tool, a contact (which has no
// table) is known by its key like the rest, and the records that came without
// a date are listed. All data is fictional.

const handler = mcpHandler();

type Answer = {
  outcome: string;
  id: string | null;
  deleted?: boolean;
  error?: { code: string };
  warnings?: string[];
};

// eslint-disable-next-line caretook/no-wall-clock -- the connector's own clock is real
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** A group whose `role` member's assistant imports. */
const world = async (role: "owner" | "caretaker") => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  const importer = role === "owner" ? owner : caretaker;
  await enablePasswordSignIn(importer.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  const writer = await connectAssistant({
    email: importer.user.email,
    groupId: group.id,
    clientName: "Test Importer",
  });
  return {
    owner,
    group,
    logDose: async (args: Record<string, unknown>) => {
      const result = await callTool(handler, writer.tokens.access_token, "log_dose", args);
      expect(result.isError, textOf(result)).toBeFalsy();
      return (result.structuredContent.entryIds as string[])[0]!;
    },
    importRecords: async (records: Record<string, unknown>[]) => {
      const result = await callTool(handler, writer.tokens.access_token, "import_records", { records });
      expect(result.isError, textOf(result)).toBeFalsy();
      return {
        answers: result.structuredContent.records as Answer[],
        undated: result.structuredContent.undated as number[],
        repeatedDoses: result.structuredContent.repeatedDoses as number[],
        lines: textOf(result).split("\n"),
      };
    },
    entries: async () =>
      ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data,
    contacts: async () => ok(await careRecipientDetailsService.get(owner.ctx, group.id)).outsideContacts,
  };
};

const contact = { kind: "outsideContact", externalId: "1", name: "Rosa Example", phone: "555-0142" };

// Each test runs a whole OAuth dance (scrypt hashes): past the 5 s default under load.
describe(
  "import_records: vitals, symptoms, doses, contacts, care periods and Med times",
  { timeout: 30_000 },
  () => {
    it("adds each by its own tool, and a re-run answers with the same ids, a deleted one marked", async () => {
      const w = await world("owner");
      const [vitalsAt, symptomAt, periodAt] = [daysAgo(40), daysAgo(30), daysAgo(20)];
      const records = [
        {
          kind: "vitals",
          externalId: "1",
          readings: [{ type: "heartRate", value: 72 }],
          occurredAt: vitalsAt,
        },
        { kind: "symptom", externalId: "1", name: "Headache", severity: 4, occurredAt: symptomAt },
        contact,
        { kind: "carePeriod", externalId: "1", type: "rehab", startedAt: periodAt },
        { kind: "medTime", externalId: "1", name: "Teatime", time: "16:30" },
      ];
      const first = await w.importRecords(records);
      expect(first.answers.map((a) => a.outcome)).toEqual(Array(5).fill("added"));
      expect(first.undated).toEqual([]);
      expect(first.lines.some((l) => l.startsWith("Dated today"))).toBe(false);
      expect(first.lines).toContain(
        'What was added shows as "via Test Importer", except the carePeriod, medTime and outsideContact records.',
      );

      const ids = first.answers.map((a) => a.id!);
      const [vitalsId, symptomId, contactId, periodId, medTimeId] = ids;
      const entries = await w.entries();
      for (const [id, kind, at] of [
        [vitalsId, "vital", vitalsAt],
        [symptomId, "symptom", symptomAt],
      ]) {
        const entry = entries.find((e) => e.id === id)!;
        expect(entry).toMatchObject({ kind, via: "Test Importer" });
        expect(new Date(entry.occurredAt).toISOString()).toBe(at);
      }
      expect((await w.contacts()).map((c) => [c.id, c.name])).toEqual([[contactId, "Rosa Example"]]);
      const periods = ok(await carePeriodService.list(w.owner.ctx, { groupId: w.group.id })).data;
      const period = periods.find((p) => p.id === periodId)!;
      expect(period.type).toBe("rehab");
      expect(new Date(period.startedAt).toISOString()).toBe(periodAt);
      const medTimes = ok(await medicationPassService.list(w.owner.ctx, { groupId: w.group.id })).data;
      expect(medTimes.find((p) => p.id === medTimeId)).toMatchObject({ name: "Teatime", time: "16:30" });

      const again = await w.importRecords(records);
      expect(again.answers.map((a) => [a.outcome, a.id, !!a.deleted])).toEqual(
        ids.map((id) => ["alreadyThere", id, false]),
      );

      ok(await careRecipientDetailsService.updateOutsideContacts(w.owner.ctx, w.group.id, []));
      ok(await carePeriodService.remove(w.owner.ctx, periodId!));
      ok(await medicationPassService.remove(w.owner.ctx, medTimeId!));
      const gone = await w.importRecords(records);
      expect(gone.answers.map((a) => [a.outcome, a.id, !!a.deleted])).toEqual(
        ids.map((id) => ["alreadyThere", id, [contactId, periodId, medTimeId].includes(id)]),
      );
      expect(await w.contacts()).toEqual([]);
    });

    it("refuses a caretaker's contact as its tool does, adds the rest, and lists only what it dated today", async () => {
      const w = await world("caretaker");
      const there = { kind: "note", externalId: "there", text: "Slept well." };
      expect((await w.importRecords([there])).undated).toEqual([0]);

      const res = await w.importRecords([
        contact,
        { kind: "note", externalId: "dated", text: "Walked to the park.", occurredAt: daysAgo(3) },
        { kind: "note", externalId: "7", text: "Enjoyed the garden." },
        there,
        { kind: "note", externalId: "empty", text: "" },
        { kind: "symptom", externalId: "s", name: "Dizzy" },
        { kind: "medTime", externalId: "m", name: "Teatime", time: "16:30" },
      ]);
      expect(res.answers.map((a) => a.outcome)).toEqual([
        "refused",
        "added",
        "added",
        "alreadyThere",
        "refused",
        "added",
        "added",
      ]);
      expect(res.answers[0]!.error?.code).toBe("careRecipientDetailsService:managersOnly");
      expect(await w.contacts()).toEqual([]);
      // Neither the dated, the refused, the already there nor a kind with no date of its own.
      expect(res.undated).toEqual([2, 5]);
      expect(res.lines).toContain(
        'Dated today, since they had no date (check with the member): records[2] note "7", records[5] symptom "s"',
      );
    });

    it("adds a stopped medication's old dose once, and finds a dose log_dose already logged", async () => {
      const w = await world("owner");
      const [oldAt, recentAt] = [daysAgo(365), daysAgo(1)];
      const stopped = ok(
        await medicationService.create(w.owner.ctx, {
          groupId: w.group.id,
          name: "Atenolol",
          schedule: { type: "asNeeded" },
          status: "completed",
        }),
      )!;
      // A slot at the dose's own minute, so it's on that day's schedule at any hour the tests run.
      const current = ok(
        await medicationService.create(
          w.owner.ctx,
          {
            groupId: w.group.id,
            name: "Lisinopril",
            schedule: {
              type: "scheduled",
              slots: [{ time: timeInZone(new Date(recentAt), "America/Los_Angeles") }],
            },
          },
          { changedAt: daysAgo(5) },
        ),
      )!;
      const loggedId = await w.logDose({ medicationId: current.id, status: "given", occurredAt: recentAt });

      const records = [
        { kind: "dose", externalId: "1", medicationId: stopped.id, status: "given", occurredAt: oldAt },
        { kind: "dose", externalId: "2", medicationId: current.id, status: "given", occurredAt: recentAt },
      ];
      const first = await w.importRecords(records);
      expect(first.answers.map((a) => a.outcome)).toEqual(["added", "alreadyThere"]);
      expect(first.answers[1]!.id).toBe(loggedId);
      const again = await w.importRecords(records);
      expect(again.answers.map((a) => [a.outcome, a.id])).toEqual(
        first.answers.map((a) => ["alreadyThere", a.id]),
      );

      const doses = (await w.entries()).filter((e) => e.kind === "dose");
      expect(doses.map((e) => e.id).sort()).toEqual([first.answers[0]!.id, loggedId].sort());
      const old = doses.find((e) => e.id === first.answers[0]!.id)!;
      expect(old.via).toBe("Test Importer");
      expect(new Date(old.occurredAt).toISOString()).toBe(oldAt);
    });

    it("points out a dose taken for one already logged, and its advice logs the separate dose", async () => {
      const w = await world("owner");
      const [firstAt, secondAt] = [daysAgo(1), daysAgo(1 + 10 / 1440)];
      const medication = ok(
        await medicationService.create(
          w.owner.ctx,
          {
            groupId: w.group.id,
            name: "Lisinopril",
            schedule: {
              type: "scheduled",
              slots: [{ time: timeInZone(new Date(firstAt), "America/Los_Angeles") }],
            },
          },
          { changedAt: daysAgo(5) },
        ),
      )!;
      const dose = { kind: "dose", medicationId: medication.id, status: "given" };
      const records = [
        { ...dose, externalId: "1", occurredAt: firstAt },
        { ...dose, externalId: "2", occurredAt: secondAt },
      ];
      const first = await w.importRecords(records);
      const firstId = first.answers[0]!.id;
      expect(first.answers.map((a) => [a.outcome, a.id])).toEqual([
        ["added", firstId],
        ["alreadyThere", firstId],
      ]);
      expect(first.repeatedDoses).toEqual([1]);
      const line = first.lines.filter((l) => l.includes("check with the member"));
      expect(line).toHaveLength(1);
      expect(line[0]).toContain('records[1] dose "2"');
      expect(line[0]).not.toContain('records[0] dose "1"');

      // A rerun answers by the records' own ids: nothing to check.
      const again = await w.importRecords(records);
      expect(again.answers.map((a) => a.outcome)).toEqual(["alreadyThere", "alreadyThere"]);
      expect(again.repeatedDoses).toEqual([]);
      expect(again.lines.some((l) => l.includes("check with the member"))).toBe(false);

      // Its own id is the first dose's now, so a note alone adds nothing; nor does a new id alone.
      const note = "A second dose, 10 minutes before the other.";
      const halves = await w.importRecords([
        { ...records[1], note },
        { ...records[1], externalId: "2b" },
      ]);
      expect(halves.answers.map((a) => [a.outcome, a.id])).toEqual([
        ["alreadyThere", firstId],
        ["alreadyThere", firstId],
      ]);
      expect(halves.repeatedDoses).toEqual([1]);

      // As advised: a new id and a note of its own.
      const separate = await w.importRecords([{ ...records[1], externalId: "2c", note }]);
      expect(separate.answers.map((a) => a.outcome)).toEqual(["added"]);
      expect(separate.repeatedDoses).toEqual([]);
      const doses = (await w.entries()).filter((e) => e.kind === "dose");
      expect(doses.map((e) => [e.id, new Date(e.occurredAt).toISOString()]).sort()).toEqual(
        [
          [firstId, firstAt],
          [separate.answers[0]!.id, secondAt],
        ].sort(),
      );
    });

    it("forgets the doses a try that clashed with another import took for ones already logged", async () => {
      const w = await world("owner");
      const at = daysAgo(1);
      const medication = ok(
        await medicationService.create(
          w.owner.ctx,
          {
            groupId: w.group.id,
            name: "Lisinopril",
            schedule: {
              type: "scheduled",
              slots: [{ time: timeInZone(new Date(at), "America/Los_Angeles") }],
            },
          },
          { changedAt: daysAgo(5) },
        ),
      )!;
      const dose = { medicationId: medication.id, status: "given", occurredAt: at };
      const loggedId = await w.logDose(dose);
      // As the first try stores the dose's key, another import has it, committed, and Postgres stops this one.
      const real = connectorImportKeyModel.create;
      const creates = vi.spyOn(connectorImportKeyModel, "create").mockImplementationOnce(async (args) => {
        ok(await real({ ...system, data: args.data }));
        throw Object.assign(new Error("deadlock detected"), { code: "40P01" });
      });
      try {
        const res = await w.importRecords([{ kind: "dose", externalId: "1", ...dose }]);
        expect(creates).toHaveBeenCalledTimes(1);
        expect(res.answers).toMatchObject([{ outcome: "alreadyThere", id: loggedId }]);
        // The second try knew the key: nothing to check with the member.
        expect(res.repeatedDoses).toEqual([]);
      } finally {
        creates.mockRestore();
      }
    });

    it("passes on the warnings log_dose gave each added dose, and none on a rerun, a repeat or a refusal", async () => {
      const w = await world("owner");
      const [at, hourBefore, dayBefore] = [daysAgo(0), daysAgo(1 / 24), daysAgo(1)];
      const medication = async (name: string, schedule: Record<string, unknown>) =>
        ok(
          await medicationService.create(w.owner.ctx, { groupId: w.group.id, name, schedule } as never, {
            changedAt: daysAgo(5),
          }),
        )!.id;
      const capped = await medication("Acetaminophen", { type: "asNeeded", maxPerDay: 1 });
      const spaced = await medication("Ibuprofen", { type: "asNeeded", minMinutes: 240 });
      const slotted = await medication("Lisinopril", {
        type: "scheduled",
        slots: [{ time: timeInZone(new Date(dayBefore), "America/Los_Angeles") }],
      });
      await w.logDose({ medicationId: capped, status: "given", occurredAt: at });
      await w.logDose({ medicationId: slotted, status: "given", occurredAt: dayBefore });

      const dose = { kind: "dose", status: "given" };
      const records = [
        { ...dose, externalId: "1", medicationId: capped, occurredAt: at },
        { ...dose, externalId: "2", medicationId: spaced, occurredAt: hourBefore },
        // Too soon only after the one before it in this import.
        { ...dose, externalId: "3", medicationId: spaced, occurredAt: at },
        { ...dose, externalId: "4", medicationId: slotted, occurredAt: dayBefore },
        { ...dose, externalId: "5", medicationId: crypto.randomUUID(), occurredAt: at },
      ];
      const first = await w.importRecords(records);
      expect(first.answers.map((a) => a.outcome)).toEqual([
        "added",
        "added",
        "added",
        "alreadyThere",
        "refused",
      ]);
      const overMax = doseWarningText({ type: "overMax", count: 1, max: 1 }, "America/Los_Angeles");
      const tooSoon = doseWarningText(
        { type: "tooSoon", givenAt: hourBefore, minMinutes: 240 },
        "America/Los_Angeles",
      );
      expect(first.answers.map((a) => a.warnings)).toEqual([
        [overMax],
        undefined,
        [tooSoon],
        undefined,
        undefined,
      ]);
      const start = first.lines.findIndex((l) => l.includes("tell the member"));
      expect(first.lines.slice(start + 1, start + 3)).toEqual([
        `  - records[0] dose "1": ${overMax}`,
        `  - records[2] dose "3": ${tooSoon}`,
      ]);
      const logged = (await w.entries()).map((e) => e.id);
      expect(logged).toEqual(expect.arrayContaining([first.answers[0]!.id, first.answers[2]!.id]));

      const again = await w.importRecords(records);
      expect(again.answers.map((a) => a.warnings)).toEqual(Array(5).fill(undefined));
      expect(again.lines.some((l) => l.includes("tell the member"))).toBe(false);
    });
  },
);
