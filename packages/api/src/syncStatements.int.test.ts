import { providerService } from "@caretook/data";
import { describe, expect, it } from "vitest";
import { createWorld, ok, system } from "../../data/test/fixtures";
import { countStatements } from "../../data/test/statements";
import { clientFor, deleteOp, outcomes, patchOp } from "./testing";

// The statements sync.upload sends to Postgres for the commonest writes, each
// pinned as a ceiling. A failure names every statement it saw by its first
// word, so a cost that creeps back is visible. Each op runs in its service's
// own savepoint inside the write's transaction: a replayed DELETE answers
// `applied` after its service failed with notFound, and only rolling back to
// that savepoint keeps the replay from changing anything.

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
    await withinBudget(7, () => outcomes(api, [patchOp("provider", id, { name: "Dr. Budget II" })]));
    expect((await stored(id))?.name).toBe("Dr. Budget II");
  });

  it("one provider DELETE", async () => {
    const { api, provider } = await setup();
    const id = await provider("Dr. Budget");
    await withinBudget(8, () => outcomes(api, [deleteOp("provider", id)]));
    expect((await stored(id))?.deletedAt).toBeTruthy();
  });

  it("a replayed provider DELETE", async () => {
    const { api, provider } = await setup();
    const id = await provider("Dr. Budget");
    expect(await outcomes(api, [deleteOp("provider", id)])).toEqual(["applied"]);
    await withinBudget(8, () => outcomes(api, [deleteOp("provider", id)]));
    expect((await stored(id))?.deletedAt).toBeTruthy();
  });

  it("a ten-op write of provider PATCHes", async () => {
    const { api, provider } = await setup();
    const ids: string[] = [];
    for (let n = 1; n <= 10; n++) ids.push(await provider(`Dr. Budget ${n}`));
    const ops = ids.map((id, n) => patchOp("provider", id, { specialty: `Specialty ${n + 1}` }, 7));
    await withinBudget(52, () => outcomes(api, ops));
    for (const [n, id] of ids.entries()) expect((await stored(id))?.specialty).toBe(`Specialty ${n + 1}`);
  });
});
