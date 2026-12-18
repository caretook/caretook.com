import {
  careGroupService,
  medicationService,
  providerService,
  recipientAllergyService,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import { callTool, connectAssistant, enablePasswordSignIn, mcpHandler, textOf } from "./testing";

// import_records' directory kinds through /mcp: providers, allergies and
// medications are added by their own tools, a tool's duplicate answer is
// "already there" with the existing record's id, and the tool's refusal of
// one record leaves the rest. All data is fictional.

const handler = mcpHandler();

type Answer = { outcome: string; id: string | null; error?: { code: string } };

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  await enablePasswordSignIn(caretaker.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  const byId = { id: { type: "eq" as const, value: group.id } };
  ok(await careGroupService.update(owner.ctx, { filter: byId, data: { connectorsEnabled: true } }));
  const writer = await connectAssistant({
    email: caretaker.user.email,
    groupId: group.id,
    clientName: "Test Importer",
  });
  const token = writer.tokens.access_token;
  return {
    owner,
    group,
    importRecords: async (records: Record<string, unknown>[]) =>
      (await callTool(handler, token, "import_records", { records })).structuredContent.records as Answer[],
    importText: async (records: Record<string, unknown>[]) =>
      textOf(await callTool(handler, token, "import_records", { records })),
    providers: async () => ok(await providerService.list(owner.ctx, { groupId: group.id })).data,
    allergies: async () => ok(await recipientAllergyService.list(owner.ctx, { groupId: group.id })).data,
    medications: async () => ok(await medicationService.list(owner.ctx, { groupId: group.id })).data,
  };
};

const provider = { kind: "provider", externalId: "1", name: "Dr. Juniper Vale" };
const allergy = { kind: "allergy", externalId: "1", substance: "Latex", reaction: "Rash" };
const medication = {
  kind: "medication",
  externalId: "1",
  name: "Examplol",
  type: "prescription",
  schedule: { type: "asNeeded" },
};

describe("import_records: directory kinds", () => {
  it("adds a provider, an allergy and a medication, and a re-run answers with the same ids, then marks deleted ones", async () => {
    const w = await world();
    const records = [provider, allergy, medication];
    const first = await w.importRecords(records);
    expect(first.map((a) => a.outcome)).toEqual(["added", "added", "added"]);
    const ids = first.map((a) => a.id!);
    expect([await w.providers(), await w.allergies(), await w.medications()].map((l) => l[0]?.id)).toEqual(
      ids,
    );

    const again = await w.importRecords(records);
    expect(again).toMatchObject(ids.map((id) => ({ outcome: "alreadyThere", id })));
    expect(again.some((a) => "deleted" in a)).toBe(false);

    ok(await providerService.remove(w.owner.ctx, ids[0]!));
    ok(await recipientAllergyService.remove(w.owner.ctx, ids[1]!));
    ok(await medicationService.remove(w.owner.ctx, ids[2]!));
    expect(await w.importRecords(records)).toMatchObject(
      ids.map((id) => ({ outcome: "alreadyThere", id, deleted: true })),
    );
    expect([await w.providers(), await w.allergies(), await w.medications()].map((l) => l.length)).toEqual([
      0, 0, 0,
    ]);
  });

  it("answers a provider already in the directory with its id, which the key then keeps", async () => {
    const w = await world();
    const existing = ok(
      await providerService.create(w.owner.ctx, {
        groupId: w.group.id,
        type: "clinician",
        name: provider.name,
      }),
    )!;
    for (let run = 0; run < 2; run++) {
      const [answer] = await w.importRecords([provider]);
      expect(answer).toMatchObject({ outcome: "alreadyThere", id: existing.id });
    }
    // The stored key answers even once the name no longer matches.
    ok(await providerService.update(w.owner.ctx, existing.id, { name: "Dr. Juniper Vale-Reed" }));
    expect(await w.importRecords([provider])).toMatchObject([{ outcome: "alreadyThere", id: existing.id }]);
    expect(await w.providers()).toHaveLength(1);
  });

  it("refuses a medication its tool refuses while the records beside it are added", async () => {
    const w = await world();
    const answers = await w.importRecords([
      provider,
      { ...medication, schedule: { type: "interval", everyHours: 30, from: "due" } },
      allergy,
    ]);
    expect(answers.map((a) => a.outcome)).toEqual(["added", "refused", "added"]);
    expect(answers[1]!.id).toBeNull();
    expect(await w.medications()).toEqual([]);
  });

  it("names as untagged only the added kinds whose tool sets no via tag", async () => {
    const w = await world();
    const viaLine = (text: string) => text.split("\n").filter((l) => l.startsWith("What was added"));
    expect(viaLine(await w.importText([medication, allergy]))).toEqual([
      'What was added shows as "via Test Importer", except the allergy records.',
    ]);
    // Already there and untagged-only batches say nothing of the tag.
    expect(viaLine(await w.importText([provider]))).toEqual([]);
    expect(viaLine(await w.importText([medication, allergy]))).toEqual([]);
    expect(viaLine(await w.importText([{ ...medication, externalId: "2", name: "Samplozine" }]))).toEqual([
      'What was added shows as "via Test Importer".',
    ]);
  });
});
