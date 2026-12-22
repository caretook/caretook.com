import { providerService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../data/test/fixtures";
import { countStatements } from "../../data/test/statements";
import { clientFor, deleteOp, keyed, outcomes, patchOp } from "./testing";

// The statements sync.upload sends to Postgres for the commonest writes, each
// pinned as a ceiling. A failure names every statement it saw by its first
// word, so a cost that creeps back is visible. A provider's service runs in
// the write's transaction itself, with no savepoint (the registry's
// `inline`): its remove writes nothing before the notFound a replayed DELETE
// answers `applied`, and any other failure rolls the whole write back.

const setup = async () => {
  const w = await createWorld();
  const api = clientFor(w.u.caretaker.ctx.authUser);
  const provider = async (name: string) => {
    const row = ok(
      await providerService.create(w.u.caretaker.ctx, { groupId: w.group.id, type: "clinician", name }),
    );
    if (!row) throw new Error("provider not readable");
    return row.id;
  };
  return { api, provider };
};

const stored = async (id: string) => ok(await providerService.getById(system, id, { includeDeleted: true }));

const firstWord = (text: string) => text.trim().split(/\s+/, 1)[0] ?? "";

/** Runs an upload and expects every op applied in at most `ceiling` statements. */
const withinBudget = async (ceiling: number, upload: () => Promise<string[]>) => {
  const { result, statements, sql } = await countStatements(upload);
  expect(result.every((r) => r === "applied")).toBe(true);
  const seen = sql.map(firstWord);
  expect(statements, `${statements} statements: ${seen.join(", ")}`).toBeLessThanOrEqual(ceiling);
};

describe("sync.upload's statement budget", () => {
  it("one provider PATCH", async () => {
    const { api, provider } = await setup();
    const id = await provider("Dr. Budget");
    await withinBudget(5, () => outcomes(api, [patchOp("provider", id, { name: "Dr. Budget II" })]));
    expect((await stored(id))?.name).toBe("Dr. Budget II");
  });

  it("one provider DELETE", async () => {
    const { api, provider } = await setup();
    const id = await provider("Dr. Budget");
    await withinBudget(5, () => outcomes(api, [deleteOp("provider", id)]));
    expect((await stored(id))?.deletedAt).toBeTruthy();
  });

  it("a replayed provider DELETE", async () => {
    const { api, provider } = await setup();
    const id = await provider("Dr. Budget");
    expect(await outcomes(api, [deleteOp("provider", id)])).toEqual(["applied"]);
    await withinBudget(6, () => outcomes(api, [deleteOp("provider", id)]));
    expect((await stored(id))?.deletedAt).toBeTruthy();
  });

  it("a ten-op write of provider PATCHes", async () => {
    const { api, provider } = await setup();
    const ids: string[] = [];
    for (let n = 1; n <= 10; n++) ids.push(await provider(`Dr. Budget ${n}`));
    const ops = ids.map((id, n) => patchOp("provider", id, { specialty: `Specialty ${n + 1}` }, 7));
    await withinBudget(32, () => outcomes(api, ops));
    for (const [n, id] of ids.entries()) expect((await stored(id))?.specialty).toBe(`Specialty ${n + 1}`);
  });

  it("keys cost a write one statement more, however many ops it has", async () => {
    const { api, provider } = await setup();
    const ids: string[] = [];
    for (let n = 1; n <= 10; n++) ids.push(await provider(`Dr. Budget ${n}`));
    await withinBudget(6, () =>
      outcomes(api, [keyed(patchOp("provider", ids[0]!, { name: "Dr. Budget II" }), "k:1")]),
    );
    const ops = ids.map((id, n) =>
      keyed(patchOp("provider", id, { specialty: `Specialty ${n + 1}` }, 7), `k:${n + 2}`),
    );
    await withinBudget(33, () => outcomes(api, ops));
    for (const [n, id] of ids.entries()) expect((await stored(id))?.specialty).toBe(`Specialty ${n + 1}`);
  });
});
