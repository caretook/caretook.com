import type { MedicationRow } from "./medications.sync";

import { describe, expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { GROUP, world } from "../../routes/app/groups/medications/medicationWorld";
import { entriesQuery, readRows } from "../timeline/timeline.sync";
import { medicationList } from "./medicationList";
import {
  createMedications,
  medicationLinks,
  medicationsQuery,
  removeMedications,
  toMedications,
} from "./medications.sync";
import { listedMedicationInput } from "./scannedMedications";

// A scanned list's write on the test device: every medication or none, in one
// local transaction with each "started" entry after its medication, and an Undo
// that leaves neither the list nor the timeline anything of it.

const device = (role: "caretaker" | "viewer" = "caretaker") => openDevice({ fixtures: world(), role });
type Db = Awaited<ReturnType<typeof device>>["db"];

const LIST = [
  { name: "Atorvastatin", strength: "20 mg", schedule: { type: "unknown" as const } },
  { name: "Warfarin", strength: "5 mg", schedule: { type: "unknown" as const } },
  { name: "Sertraline", strength: "50 mg", schedule: { type: "unknown" as const } },
];
const names = async (db: Db) =>
  (await readRows<MedicationRow>(db, medicationsQuery(GROUP))).map((one) => one.name);
const timeline = async (db: Db) => {
  const query = entriesQuery(GROUP, { kind: null, author: null }, 500);
  return (await db.powersync.getAll<{ id: string }>(query.sql, query.params)).map((one) => one.id);
};
const queued = (db: Db) =>
  db.powersync
    .getAll<{ tx_id: number; data: string }>("SELECT tx_id, data FROM ps_crud ORDER BY id")
    .then((rows) =>
      rows.map((r) => {
        const op = JSON.parse(r.data) as { op: string; type: string; id: string };
        return { tx: r.tx_id, table: op.type, op: op.op, id: op.id };
      }),
    );

describe("createMedications", () => {
  test("adds every medication in one transaction, each before its started entry", async () => {
    const { db } = await device();
    const result = await createMedications(db, GROUP, LIST);
    if (!result.ok) throw new Error(result.error);
    expect(result.medications).toHaveLength(3);
    expect(result.entries).toHaveLength(3);
    expect(await names(db)).toEqual(expect.arrayContaining(LIST.map((one) => one.name)));
    const ops = await queued(db);
    expect(new Set(ops.map((one) => one.tx)).size).toBe(1);
    expect(ops.map((one) => `${one.table}:${one.id}`)).toEqual(
      result.medications.flatMap((id, i) => [`medication:${id}`, `timeline_entry:${result.entries[i]}`]),
    );
  });

  test("a list's medicine, saved with no type, shows in the list while no type is chosen", async () => {
    const { db } = await device();
    const scanned = {
      name: "Zentrafol",
      nameRead: null,
      strength: "20 mg",
      form: null,
      directions: "1 at bedtime",
      quantity: null,
      refillsLeft: null,
      rxNumber: null,
      lastFilledOn: null,
      type: null,
      schedule: null,
      prescriberName: null,
      pharmacyName: null,
    };
    const result = await createMedications(db, GROUP, [listedMedicationInput(scanned, false)]);
    if (!result.ok) throw new Error(result.error);
    const saved = toMedications(await readRows<MedicationRow>(db, medicationsQuery(GROUP)));
    expect(saved.find((one) => one.name === "Zentrafol")?.type).toBeNull();
    const shown = (types: readonly ("prescription" | "otc")[]) =>
      medicationList(saved, { q: "", status: null, types, tags: [] }).current.map((one) => one.name);
    expect(shown([])).toContain("Zentrafol");
    // With a type chosen it is among none of them: it has none until its form is first edited.
    expect(shown(["prescription", "otc"])).not.toContain("Zentrafol");
  });

  test("adds none when one row is refused, and says which", async () => {
    const { db } = await device();
    const before = await names(db);
    const result = await createMedications(db, GROUP, [LIST[0]!, { ...LIST[1]!, name: " " }, LIST[2]!]);
    expect(result).toMatchObject({ ok: false, row: 1 });
    expect(await names(db)).toEqual(before);
    expect(await queued(db)).toEqual([]);
  });

  test("refuses a viewer's, and a viewer's undo", async () => {
    const { db } = await device("viewer");
    expect((await createMedications(db, GROUP, LIST)).ok).toBe(false);
    expect((await removeMedications(db, GROUP, { medications: [], entries: [] })).ok).toBe(false);
    expect(await queued(db)).toEqual([]);
  });
});

describe("removeMedications", () => {
  test("takes back the medications and their entries, and nothing that was there before", async () => {
    const { db } = await device();
    const [listBefore, timelineBefore] = [await names(db), await timeline(db)];
    const result = await createMedications(db, GROUP, LIST);
    if (!result.ok) throw new Error(result.error);
    expect((await timeline(db)).length).toBe(timelineBefore.length + 3);

    expect((await removeMedications(db, GROUP, result)).ok).toBe(true);
    expect(await names(db)).toEqual(listBefore);
    expect(await timeline(db)).toEqual(timelineBefore);
    // What the delete leaves on the device holds none of the page's words.
    const left = await db.powersync.getAll<{ name: string | null; strength: string | null }>(
      `SELECT name, strength FROM medication WHERE id IN (${result.medications.map(() => "?").join(", ")})`,
      result.medications,
    );
    expect(left.map((one) => one.strength)).toEqual([null, null, null]);
  });

  // Each fake is what a sync brings in between the add and the Undo.
  test.each([
    ["added by another member", "UPDATE medication SET created_by = 'someone' WHERE id = ?"],
    [
      "edited by another caregiver since",
      "UPDATE medication SET directions = 'With food', updated_at = '2026-12-01T10:00:00.000000Z' WHERE id = ?",
    ],
    [
      "given since",
      `INSERT INTO timeline_entry (id, group_id, kind, details, created_at)
       SELECT 'dose-since', group_id, 'dose', json_object('medicationId', id), created_at FROM medication WHERE id = ?`,
    ],
  ])("leaves one %s, with its started entry, and says so", async (_, fake) => {
    const { db } = await device();
    const result = await createMedications(db, GROUP, LIST);
    if (!result.ok) throw new Error(result.error);
    const [theirs] = result.medications;
    await db.powersync.execute(fake, [theirs]);
    expect((await removeMedications(db, GROUP, result)).ok).toBe(false);
    const live = (table: string, ids: readonly string[]) =>
      db.powersync
        .getAll<{
          id: string;
        }>(`SELECT id FROM ${table} WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))`, [
          JSON.stringify(ids),
        ])
        .then((rows) => rows.map((one) => one.id));
    expect(await live("medication", result.medications)).toEqual([theirs]);
    expect(await live("timeline_entry", result.entries)).toEqual([result.entries[0]]);
  });

  test("takes back one with the condition and the tag its own save put on it, and keeps one tagged since", async () => {
    const { db } = await device();
    const result = await createMedications(db, GROUP, LIST);
    if (!result.ok) throw new Error(result.error);
    const [saved, since] = result.medications;
    const link = (table: string, id: string, column: string, medication: string | undefined) =>
      db.powersync.execute(`INSERT INTO ${table} (id, medication_id, ${column}) VALUES (?, ?, 'made-up')`, [
        id,
        medication,
      ]);
    await link("medication_condition", "condition-link", "condition_id", saved);
    await link("record_tag", "tag-link", "tag_id", saved);
    const links = await medicationLinks(db, saved!);
    expect(links).toEqual({ conditions: ["condition-link"], tags: ["tag-link"] });
    await link("record_tag", "tag-since", "tag_id", since);

    expect((await removeMedications(db, GROUP, { ...result, links })).ok).toBe(false);
    const live = await db.powersync.getAll<{ id: string }>(
      "SELECT id FROM medication WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))",
      [JSON.stringify(result.medications)],
    );
    expect(live.map((one) => one.id)).toEqual([since]);
    // Its own links went with it, before it; the other's stays.
    const left = async (table: string) =>
      (
        await db.powersync.getAll<{ id: string }>(
          `SELECT id FROM ${table} WHERE id LIKE '%-link' OR id = 'tag-since'`,
        )
      ).map((row) => row.id);
    expect(await left("medication_condition")).toEqual([]);
    expect(await left("record_tag")).toEqual(["tag-since"]);
    const order = (await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")).map(
      (row) => JSON.parse(row.data) as { op: string; type: string; id: string },
    );
    const at = (id: string | undefined) => order.map((op) => op.id).lastIndexOf(id ?? "");
    expect(at("tag-link")).toBeLessThan(at(saved));
    expect(at("condition-link")).toBeLessThan(at(saved));
  });

  test("takes back one the server has stamped since, and flags each delete for the server to judge again", async () => {
    const { db } = await device();
    const result = await createMedications(db, GROUP, LIST);
    if (!result.ok) throw new Error(result.error);
    // As the rows come back from the server: its own time on the medication's last write and on the entry.
    const stamped = "2026-12-01T10:00:00.000000Z";
    await db.powersync.execute("UPDATE medication SET updated_at = ? WHERE id = ?", [
      stamped,
      result.medications[0],
    ]);
    await db.powersync.execute("UPDATE timeline_entry SET created_at = ? WHERE id = ?", [
      stamped,
      result.entries[0],
    ]);
    await db.powersync.execute("DELETE FROM ps_crud");
    expect(await removeMedications(db, GROUP, result)).toEqual({ ok: true });
    const flags = await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud");
    expect(flags.length).toBeGreaterThan(0);
    expect(
      flags.every((row) => (JSON.parse(row.data) as { metadata?: string }).metadata === "medication:undoAdd"),
    ).toBe(true);
  });
});
