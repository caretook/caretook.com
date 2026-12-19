import {
  careGroupService,
  carePeriodService,
  careRecipientDetailsService,
  medicationPassService,
  timelineEntryService,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// import_records' vitals, symptoms, outside contacts, care periods and Med
// times through /mcp: each is added by its own tool, a contact (which has no
// table) is known by its key like the rest, and the records that came without
// a date are listed. All data is fictional.

const handler = mcpHandler();

type Answer = { outcome: string; id: string | null; deleted?: boolean; error?: { code: string } };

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
    importRecords: async (records: Record<string, unknown>[]) => {
      const result = await callTool(handler, writer.tokens.access_token, "import_records", { records });
      expect(result.isError, textOf(result)).toBeFalsy();
      return {
        answers: result.structuredContent.records as Answer[],
        undated: result.structuredContent.undated as number[],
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
  "import_records: vitals, symptoms, contacts, care periods and Med times",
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
  },
);
