import type { TimelineEntryCreateInput } from "../db";

import { describe, expect, it } from "vitest";
import { createWorld, ok } from "../../test/fixtures";
import { SYSTEM_USER } from "../constants";
import { PAPERWORK_LIMITS } from "../db/schema";
import { isError } from "../errors";
import { timelineEntryModel } from "../models";
import { timelineEntryService } from ".";

// A paper on the timeline (kind "paperwork"). Every test builds its own group; all of it is made up.

const ROLES = ["owner", "admin", "caretaker", "viewer", "easy_helper"] as const;
type Role = (typeof ROLES)[number];

const codeOf = (res: unknown) => (isError(res) ? res.code : "ok");

const SUMMARY = "Discharged after two nights. Start the water pill tomorrow morning.";

const setup = async () => {
  const { u, group } = await createWorld({
    members: ["admin", "caretaker", "viewer", "easy_helper"],
    extras: ["outsider"],
  });
  const paper = (overrides: Partial<TimelineEntryCreateInput> = {}) =>
    ({
      groupId: group.id,
      kind: "paperwork",
      title: "Discharge papers",
      occurredAt: "2026-11-17T12:00:00.000Z",
      timeZone: "America/Los_Angeles",
      details: { summary: SUMMARY },
      ...overrides,
    }) as TimelineEntryCreateInput;
  const add = async (role: Role, overrides: Partial<TimelineEntryCreateInput> = {}) => {
    const entry = ok(await timelineEntryService.create(u[role].ctx, paper(overrides)));
    if (!entry) throw new Error("entry not readable");
    return entry;
  };
  const stored = async (id: string) =>
    ok(await timelineEntryModel.getById(id, { authUser: SYSTEM_USER, includeDeleted: true }))!;
  return { u, group, paper, add, stored };
};

type World = Awaited<ReturnType<typeof setup>>;

/**
 * What each role may do with an entry of `kind`: create one, then change, delete and bring back the
 * caretaker's and their own. The roles run side by side: none touches another's entries.
 */
const rights = async ({ u, paper, add }: World, kind: "paperwork" | "labResults") => {
  const of = (overrides: Partial<TimelineEntryCreateInput> = {}) =>
    ({ ...overrides, kind, details: null }) as Partial<TimelineEntryCreateInput>;
  const rightsOf = async (role: Role) => {
    const found: Record<string, string> = {};
    found[`${role} creates`] = codeOf(await timelineEntryService.create(u[role].ctx, paper(of())));
    const others = await add("caretaker", of());
    found[`${role} updates another's`] = codeOf(
      await timelineEntryService.update(u[role].ctx, others.id, { title: "Renamed" }),
    );
    found[`${role} deletes another's`] = codeOf(await timelineEntryService.remove(u[role].ctx, others.id));
    // The caretaker's own delete, which only the caretaker brings back.
    const gone = await add("caretaker", of());
    ok(await timelineEntryService.remove(u.caretaker.ctx, gone.id));
    found[`${role} restores another's delete`] = codeOf(
      await timelineEntryService.restoreOwn(u[role].ctx, gone.id, { title: "Back" }),
    );
    if (found[`${role} creates`] !== "ok") return found;
    const own = await add(role, of());
    found[`${role} updates their own`] = codeOf(
      await timelineEntryService.update(u[role].ctx, own.id, { title: "Renamed" }),
    );
    found[`${role} deletes their own`] = codeOf(await timelineEntryService.remove(u[role].ctx, own.id));
    found[`${role} restores their own delete`] = codeOf(
      await timelineEntryService.restoreOwn(u[role].ctx, own.id, { title: "Back" }),
    );
    return found;
  };
  return Object.assign({}, ...(await Promise.all(ROLES.map(rightsOf)))) as Record<string, string>;
};

describe("paperwork: who may do what", () => {
  it("is created, changed, deleted and restored by role exactly as lab results are", async () => {
    const world = await setup();
    const [paperwork, labResults] = await Promise.all([
      rights(world, "paperwork"),
      rights(world, "labResults"),
    ]);
    expect(paperwork).toEqual(labResults);
    // The matrix says something: a viewer adds none, an Easy helper adds one and changes only their own.
    expect(paperwork["viewer creates"]).not.toBe("ok");
    expect(paperwork["easy_helper creates"]).toBe("ok");
    expect(paperwork["easy_helper updates their own"]).toBe("ok");
    expect(paperwork["easy_helper updates another's"]).not.toBe("ok");
    expect(paperwork["caretaker restores their own delete"]).toBe("ok");
  });

  it("shows one to every member, and nobody else", async () => {
    const { u, add } = await setup();
    const entry = await add("caretaker");
    for (const role of ROLES)
      expect(await timelineEntryService.getById(u[role].ctx, entry.id)).toMatchObject({
        kind: "paperwork",
        details: { summary: SUMMARY },
      });
    expect(await timelineEntryService.getById(u.outsider.ctx, entry.id)).toBeNull();
  });
});

describe("paperwork: the summary", () => {
  it("stores it trimmed, takes none, and refuses a blank or too-long one on create and update", async () => {
    const { u, paper, add } = await setup();
    const longest = "a".repeat(PAPERWORK_LIMITS.summary);
    const entry = await add("caretaker", { details: { summary: `  ${longest}\n` } });
    expect(entry.details).toEqual({ summary: longest });
    expect((await add("caretaker", { title: null, details: null })).details).toBeNull();

    for (const summary of ["   ", `${longest}a`]) {
      const details = { summary };
      expect(codeOf(await timelineEntryService.create(u.caretaker.ctx, paper({ details })))).not.toBe("ok");
      expect(codeOf(await timelineEntryService.update(u.caretaker.ctx, entry.id, { details }))).not.toBe(
        "ok",
      );
    }
    // Another kind's details are no summary.
    const labs = { results: [{ name: "Sodium", value: 139 }] };
    expect(codeOf(await timelineEntryService.update(u.caretaker.ctx, entry.id, { details: labs }))).not.toBe(
      "ok",
    );
    expect(ok(await timelineEntryService.getById(u.caretaker.ctx, entry.id))?.details).toEqual({
      summary: longest,
    });

    const changed = ok(
      await timelineEntryService.update(u.caretaker.ctx, entry.id, { details: { summary: " Home again " } }),
    );
    expect(changed?.details).toEqual({ summary: "Home again" });
    expect(
      ok(await timelineEntryService.update(u.caretaker.ctx, entry.id, { details: null }))?.details,
    ).toBeNull();
  });

  it("is all day or timed, never ahead of now and never a body", async () => {
    const { u, paper, add } = await setup();
    const allDay = await add("caretaker", { allDay: true, occurredAt: "2026-11-17T08:00:00.000Z" });
    expect(allDay.allDay).toBe(true);
    const ahead = "2099-01-01T12:00:00.000Z";
    expect(codeOf(await timelineEntryService.create(u.caretaker.ctx, paper({ occurredAt: ahead })))).not.toBe(
      "ok",
    );
    expect(codeOf(await timelineEntryService.create(u.caretaker.ctx, paper({ body: "Typed" })))).not.toBe(
      "ok",
    );
  });

  it("is gone from a deleted one, and comes back only with what the restorer gives", async () => {
    const { u, add, stored } = await setup();
    const entry = await add("caretaker");
    ok(await timelineEntryService.remove(u.caretaker.ctx, entry.id));
    expect(await stored(entry.id)).toMatchObject({ kind: "paperwork", title: null, details: null });
    expect((await stored(entry.id)).deletedAt).not.toBeNull();

    ok(
      await timelineEntryService.restoreOwn(u.caretaker.ctx, entry.id, {
        title: "Discharge papers",
        details: { summary: SUMMARY },
      }),
    );
    expect(await stored(entry.id)).toMatchObject({
      title: "Discharge papers",
      details: { summary: SUMMARY },
      deletedAt: null,
    });
  });
});
