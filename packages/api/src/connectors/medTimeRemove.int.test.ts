import {
  careGroupService,
  medicationPassService,
  medicationService,
  normalizeSchedule,
  scheduleHasPass,
} from "@caretook/data";
import { describe, expect, it } from "vitest";
import { appUrls } from "../../../../apps/web/app/lib/app-shell/appUrls";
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

// remove_med_time and restore_med_time through /mcp with tokens from the real
// OAuth dance: a delete moves the medications onto their own times and
// returns an undo; the undo brings the Med time and its medications back,
// leaves a medication edited meanwhile alone, and is refused for another
// member, a read grant and another group's id. All data is fictional.

const handler = mcpHandler();
const byId = (id: string) => ({ id: { type: "eq" as const, value: id } });

const world = async () => {
  const owner = await createUser("owner");
  const caretaker = await createUser("caretaker");
  for (const who of [owner, caretaker]) await enablePasswordSignIn(who.user.id);
  const { group } = await createGroup(owner, [{ user: caretaker.user, role: "caretaker" }]);
  const { group: other } = await createGroup(caretaker);
  ok(await careGroupService.update(owner.ctx, { filter: byId(group.id), data: { connectorsEnabled: true } }));
  const [morning, evening] = ok(await medicationPassService.list(owner.ctx, { groupId: group.id })).data;
  const [elsewhere] = ok(await medicationPassService.list(caretaker.ctx, { groupId: other.id })).data;
  if (!morning || !evening || !elsewhere) throw new Error("no default Med times");
  const connect = async (
    who: "owner" | "caretaker" = "caretaker",
    scope: "read" | "readWrite" = "readWrite",
  ) =>
    (
      await connectAssistant({
        email: (who === "owner" ? owner : caretaker).user.email,
        groupId: group.id,
        scope,
      })
    ).tokens.access_token;
  const medicate = async (name: string, slots: { passId: string }[]) =>
    ok(
      await medicationService.create(owner.ctx, {
        groupId: group.id,
        name,
        strength: "10 mg",
        schedule: { type: "scheduled", slots },
      }),
    )!;
  return { owner, caretaker, group, morning, evening, elsewhere, connect, medicate };
};

const schedulesOf = async (token: string) =>
  new Map(
    (
      (await callTool(handler, token, "list_medications")).structuredContent.medications as {
        name: string;
        schedule: string | null;
      }[]
    ).map((m) => [m.name, m.schedule]),
  );

const medTimeNames = async (token: string) =>
  ((await callTool(handler, token, "list_med_times")).structuredContent.medTimes as { name: string }[]).map(
    (p) => p.name,
  );

type Undo = { name: string; schedules: { medicationId: string; schedule: Record<string, unknown> }[] };

describe("remove_med_time and restore_med_time", () => {
  it("moves the medications onto their own times and brings it all back with the returned undo", async () => {
    const w = await world();
    const token = await w.connect();
    await w.medicate("Metformin", [{ passId: w.morning.id }]);
    await w.medicate("Lisinopril", [{ passId: w.morning.id }]);
    await w.medicate("Aspirin", [{ passId: w.evening.id }]);
    expect((await schedulesOf(token)).get("Metformin")).toContain("Morning");

    const removed = await callTool(handler, token, "remove_med_time", { medTimeId: w.morning.id });
    expect(removed.isError).toBeFalsy();
    expect(textOf(removed)).toContain(`${TEST_ORIGIN}${appUrls.medicationPasses(w.group.id)}`);
    const undo = removed.structuredContent.undo as Undo;
    expect(undo.name).toBe("Morning");
    expect(undo.schedules).toHaveLength(2);
    expect((removed.structuredContent.medications as { name: string }[]).map((m) => m.name).sort()).toEqual([
      "Lisinopril",
      "Metformin",
    ]);

    expect(await medTimeNames(token)).toEqual(["Evening"]);
    const moved = await schedulesOf(token);
    for (const name of ["Metformin", "Lisinopril"]) {
      expect(moved.get(name)).not.toContain("Morning");
      expect(moved.get(name)).toContain("8:00");
    }
    expect(moved.get("Aspirin")).toContain("Evening");

    const restored = await callTool(handler, token, "restore_med_time", {
      medTimeId: w.morning.id,
      ...undo,
    });
    expect(restored.isError).toBeFalsy();
    expect(restored.structuredContent.medTime).toMatchObject({ name: "Morning", medications: 2 });
    expect(await medTimeNames(token)).toEqual(["Morning", "Evening"]);
    const back = await schedulesOf(token);
    expect(back.get("Metformin")).toContain("Morning");
    expect(back.get("Lisinopril")).toContain("Morning");
  });

  it("leaves a medication edited between the delete and the restore with its edit", async () => {
    const w = await world();
    const token = await w.connect();
    const edited = await w.medicate("Metformin", [{ passId: w.morning.id }]);
    await w.medicate("Lisinopril", [{ passId: w.morning.id }]);
    const removed = await callTool(handler, token, "remove_med_time", { medTimeId: w.morning.id });
    const undo = removed.structuredContent.undo as Undo;

    ok(
      await medicationService.update(w.owner.ctx, edited.id, {
        schedule: { type: "scheduled", slots: [{ passId: w.evening.id }] },
      }),
    );
    const restored = await callTool(handler, token, "restore_med_time", {
      medTimeId: w.morning.id,
      ...undo,
    });
    expect(restored.isError).toBeFalsy();
    const after = await schedulesOf(token);
    expect(after.get("Metformin")).toContain("Evening");
    expect(after.get("Metformin")).not.toContain("Morning");
    expect(after.get("Lisinopril")).toContain("Morning");
  });

  it("brings a stopped medication back into the Med time too", async () => {
    const w = await world();
    const token = await w.connect();
    const stopped = await w.medicate("Amoxicillin", [{ passId: w.morning.id }]);
    ok(
      await medicationService.update(w.owner.ctx, stopped.id, {
        status: "completed",
        stoppedOn: "2026-11-01",
      }),
    );
    const inMorning = async () => {
      const schedule = normalizeSchedule(
        ok(await medicationService.getById(w.owner.ctx, stopped.id))!.schedule,
      );
      return !!schedule && scheduleHasPass(schedule, w.morning.id);
    };

    const removed = await callTool(handler, token, "remove_med_time", { medTimeId: w.morning.id });
    expect(removed.isError).toBeFalsy();
    expect(await inMorning()).toBe(false);

    const restored = await callTool(handler, token, "restore_med_time", {
      medTimeId: w.morning.id,
      ...(removed.structuredContent.undo as Undo),
    });
    expect(restored.isError).toBeFalsy();
    expect(await inMorning()).toBe(true);
  });

  it("refuses another member's restore, leaving the Med time deleted", async () => {
    const w = await world();
    const token = await w.connect();
    await w.medicate("Metformin", [{ passId: w.morning.id }]);
    const removed = await callTool(handler, token, "remove_med_time", { medTimeId: w.morning.id });
    const undo = removed.structuredContent.undo as Undo;

    const ownerToken = await w.connect("owner");
    const refused = await callTool(handler, ownerToken, "restore_med_time", {
      medTimeId: w.morning.id,
      ...undo,
    });
    expect(refused.isError).toBe(true);
    expect(await medTimeNames(token)).toEqual(["Evening"]);
  });

  it("refuses a read grant, another group's id and an id that is not deleted", async () => {
    const w = await world();
    const reader = await w.connect("caretaker", "read");
    const denied = await mcpPost(
      handler,
      reader,
      toolRequest("remove_med_time", { medTimeId: w.morning.id }),
    );
    expect(denied.status).toBe(403);
    expect(await medTimeNames(reader)).toEqual(["Morning", "Evening"]);

    const token = await w.connect();
    const foreign = await callTool(handler, token, "remove_med_time", { medTimeId: w.elsewhere.id });
    expect(foreign.isError).toBe(true);
    expect(ok(await medicationPassService.getById(w.caretaker.ctx, w.elsewhere.id))).toMatchObject({
      name: w.elsewhere.name,
    });
    const foreignRestore = await callTool(handler, token, "restore_med_time", {
      medTimeId: w.elsewhere.id,
      name: "Elsewhere",
      schedules: [],
    });
    expect(foreignRestore.isError).toBe(true);

    const live = await callTool(handler, token, "restore_med_time", {
      medTimeId: w.morning.id,
      name: "Morning",
      schedules: [],
    });
    expect(live.isError).toBe(true);
  });
});
