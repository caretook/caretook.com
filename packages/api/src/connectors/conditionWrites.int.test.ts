import {
  careGroupService,
  providerService,
  recipientConditionService,
  timelineEntryService,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createGroup, createUser, ok } from "../../../data/test/fixtures";
import {
  callTool,
  connectAssistant,
  enablePasswordSignIn,
  mcpHandler,
  mcpPost,
  TEST_ORIGIN,
  toolRequest,
} from "./testing";

// remove_condition and set_condition_providers through /mcp with tokens from
// the real OAuth dance: providers set, replaced and cleared (read back through
// recipient_profile, each save's change entry via the client), a condition
// deleted, and the refusals: another group's condition (even one the member
// can see there), another group's provider, a read grant; and when a condition
// ended, from each tool that takes it. All data is fictional.

const CLIENT = "Test Claude";
const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

type Profile = {
  recipient: {
    conditions: { id: string; name: string; status: string; ended: string | null; managedBy: string[] }[];
  };
};

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const provider = async (groupId: string, name: string, ctx = owner.ctx) =>
    ok(await providerService.create(ctx, { groupId, type: "clinician", name }))!;
  const condition = async (groupId: string, name: string, ctx = owner.ctx) =>
    ok(await recipientConditionService.create(ctx, { groupId, name }))!;
  const connect = async (scope: "read" | "readWrite" = "readWrite") =>
    (await connectAssistant({ email: caretaker.user.email, groupId: group.id, scope, clientName: CLIENT }))
      .tokens.access_token;
  const profileConditions = async (token: string) =>
    ((await callTool(handler, token, "recipient_profile")).structuredContent as Profile).recipient.conditions;
  const conditionChanges = async () =>
    ok(await timelineEntryService.list(owner.ctx, { groupId: group.id, limit: 200 })).data.filter(
      (e) => e.kind === "conditionChange",
    );
  return { owner, caretaker, group, provider, condition, connect, profileConditions, conditionChanges };
};

describe("condition write tools", () => {
  it("set, replace and clear a condition's providers, each save one change entry via the client", async () => {
    const w = await world();
    const token = await w.connect();
    const cardio = await w.provider(w.group.id, "Dr. Example Heart");
    const renal = await w.provider(w.group.id, "Dr. Sample Kidney");
    const nurse = await w.provider(w.group.id, "Nurse Test Lane");
    const heart = await w.condition(w.group.id, "Heart failure");
    const managersOf = async () =>
      (await w.profileConditions(token)).find((c) => c.id === heart.id)?.managedBy;

    const set = await callTool(handler, token, "set_condition_providers", {
      conditionId: heart.id,
      providerIds: [renal.id, cardio.id],
    });
    expect(set.isError).toBeFalsy();
    expect(set.structuredContent).toMatchObject({
      conditionId: heart.id,
      managedBy: ["Dr. Example Heart", "Dr. Sample Kidney"],
      url: `${TEST_ORIGIN}/app/groups/${w.group.id}/profile`,
    });
    expect(await managersOf()).toEqual(["Dr. Example Heart", "Dr. Sample Kidney"]);

    const replaced = await callTool(handler, token, "set_condition_providers", {
      conditionId: heart.id,
      providerIds: [cardio.id, nurse.id],
    });
    expect(replaced.isError).toBeFalsy();
    expect(await managersOf()).toEqual(["Dr. Example Heart", "Nurse Test Lane"]);

    const cleared = await callTool(handler, token, "set_condition_providers", {
      conditionId: heart.id,
      providerIds: [],
    });
    expect(cleared.isError).toBeFalsy();
    expect(cleared.structuredContent.managedBy).toEqual([]);
    expect(await managersOf()).toEqual([]);

    // The owner's "added" entry has no via; each of the three saves is one entry, via the client.
    const byTool = (await w.conditionChanges()).filter((e) => e.via === CLIENT);
    expect(byTool).toHaveLength(3);
    for (const e of byTool) expect(e).toMatchObject({ createdBy: w.caretaker.user.id });
  });

  it("adds a condition resolved, or active by default, alone and imported, each one timeline entry", async () => {
    const w = await world();
    const token = await w.connect();
    const added = async (tool: string, args: Record<string, unknown>) =>
      expect((await callTool(handler, token, tool, args)).isError).toBeFalsy();

    await added("add_condition", { name: "Shingles", status: "resolved" });
    await added("add_condition", { name: "Asthma" });
    await added("import_records", {
      records: [
        { kind: "condition", externalId: "c1", name: "Pneumonia", status: "resolved" },
        { kind: "condition", externalId: "c2", name: "Hypertension" },
      ],
    });

    const stored = ok(await recipientConditionService.list(w.owner.ctx, { groupId: w.group.id })).data;
    expect(Object.fromEntries(stored.map((c) => [c.name, c.status]))).toEqual({
      Shingles: "resolved",
      Asthma: "active",
      Pneumonia: "resolved",
      Hypertension: "active",
    });
    expect(await w.conditionChanges()).toHaveLength(4);
  });

  it("stores when a condition ended, from each tool and an import, and the profile answers with it", async () => {
    const w = await world();
    const token = await w.connect();
    const asthma = await w.condition(w.group.id, "Asthma");
    const gout = await w.condition(w.group.id, "Gout");
    const run = async (tool: string, args: Record<string, unknown>) => {
      const res = await callTool(handler, token, tool, args);
      expect(res.isError, tool).toBeFalsy();
      return res;
    };
    const ended = async () =>
      Object.fromEntries((await w.profileConditions(token)).map((c) => [c.name, [c.status, c.ended]]));

    const resolved = await run("resolve_condition", { conditionId: asthma.id, endYear: 2023, endMonth: 6 });
    expect(resolved.structuredContent).toMatchObject({ preview: { detail: "Resolved, ended June 2023" } });
    await run("update_condition", { conditionId: gout.id, status: "resolved", endYear: 2021 });
    await run("add_condition", { name: "Shingles", status: "resolved", sinceYear: 2019, endYear: 2020 });
    await run("import_records", {
      records: [
        {
          kind: "condition",
          externalId: "c1",
          name: "Pneumonia",
          status: "resolved",
          endYear: 2018,
          endMonth: 2,
        },
      ],
    });
    expect(await ended()).toEqual({
      Asthma: ["resolved", "June 2023"],
      Gout: ["resolved", "2021"],
      Shingles: ["resolved", "2020"],
      Pneumonia: ["resolved", "February 2018"],
    });
    const { content } = await callTool(handler, token, "recipient_profile");
    expect(JSON.stringify(content)).toContain("ended June 2023");

    // Resolved again: no end named keeps the one on file; a year alone replaces it, month and all.
    await run("resolve_condition", { conditionId: asthma.id });
    expect((await ended()).Asthma).toEqual(["resolved", "June 2023"]);
    await run("resolve_condition", { conditionId: asthma.id, endYear: 2022 });
    expect((await ended()).Asthma).toEqual(["resolved", "2022"]);

    await run("update_condition", { conditionId: asthma.id, status: "active" });
    expect((await ended()).Asthma).toEqual(["active", null]);
  });

  it("refuses an end on an active condition, and a month with no year, at endYear", async () => {
    const w = await world();
    const token = await w.connect();
    const asthma = await w.condition(w.group.id, "Asthma");
    for (const [tool, args] of [
      ["add_condition", { name: "Gout", endYear: 2023 }],
      ["update_condition", { conditionId: asthma.id, endYear: 2023 }],
      ["resolve_condition", { conditionId: asthma.id, endMonth: 6 }],
    ] as const)
      expect(await callTool(handler, token, tool, args), tool).toMatchObject({
        isError: true,
        structuredContent: { error: { issues: [{ path: "endYear" }] } },
      });
    expect(await w.profileConditions(token)).toMatchObject([
      { name: "Asthma", status: "active", ended: null },
    ]);
  });

  it("deletes a condition, which leaves recipient_profile", async () => {
    const w = await world();
    const token = await w.connect();
    const gone = await w.condition(w.group.id, "Entered by mistake");
    const kept = await w.condition(w.group.id, "Asthma");

    const removed = await callTool(handler, token, "remove_condition", { conditionId: gone.id });
    expect(removed.isError).toBeFalsy();
    expect(removed.structuredContent).toMatchObject({ conditionId: gone.id });

    expect((await w.profileConditions(token)).map((c) => c.id)).toEqual([kept.id]);
    expect(ok(await recipientConditionService.getById(w.owner.ctx, gone.id))).toBeNull();

    // A second delete finds nothing.
    const again = await callTool(handler, token, "remove_condition", { conditionId: gone.id });
    expect(again).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "recipientConditionService:notFound" } },
    });
  });

  it("refuses another group's condition, even the member's own there, and another group's provider", async () => {
    const w = await world();
    const token = await w.connect();
    const live = await w.condition(w.group.id, "Asthma");
    // The caretaker owns a second group, not granted to this connection.
    const { group: own } = await createGroup(w.caretaker);
    const ownCondition = await w.condition(own.id, "Elsewhere", w.caretaker.ctx);
    const ownProvider = await w.provider(own.id, "Dr. Other Group", w.caretaker.ctx);
    const stranger = await createUser("stranger");
    const { group: foreign } = await createGroup(stranger);
    const foreignCondition = await w.condition(foreign.id, "Foreign", stranger.ctx);

    for (const conditionId of [ownCondition.id, foreignCondition.id]) {
      for (const [tool, args] of [
        ["remove_condition", { conditionId }],
        ["set_condition_providers", { conditionId, providerIds: [] }],
      ] as const) {
        expect(await callTool(handler, token, tool, args), tool).toMatchObject({
          isError: true,
          structuredContent: { error: { code: "recipientConditionService:notFound" } },
        });
      }
    }
    const badProvider = await callTool(handler, token, "set_condition_providers", {
      conditionId: live.id,
      providerIds: [ownProvider.id],
    });
    expect(badProvider).toMatchObject({
      isError: true,
      structuredContent: {
        error: { code: "recipientConditionService:badProvider", issues: [{ path: "providerIds" }] },
      },
    });

    // Nothing changed anywhere.
    expect(ok(await recipientConditionService.getById(w.caretaker.ctx, ownCondition.id))).toBeTruthy();
    expect(ok(await recipientConditionService.getById(stranger.ctx, foreignCondition.id))).toBeTruthy();
    expect(ok(await recipientConditionService.listManagers(w.owner.ctx, live.id)).data).toEqual([]);
    expect((await w.conditionChanges()).filter((e) => e.via === CLIENT)).toEqual([]);
  });

  it("isn't for a read grant", async () => {
    const w = await world();
    const reader = await w.connect("read");
    const live = await w.condition(w.group.id, "Asthma");
    for (const [tool, args] of [
      ["remove_condition", { conditionId: live.id }],
      ["set_condition_providers", { conditionId: live.id, providerIds: [] }],
    ] as const) {
      const refused = await mcpPost(handler, reader, toolRequest(tool, args));
      expect(refused.status, tool).toBe(403);
    }
    expect(ok(await recipientConditionService.getById(w.owner.ctx, live.id))).toBeTruthy();
  });
});
