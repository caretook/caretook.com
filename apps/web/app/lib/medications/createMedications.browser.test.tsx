import type { MedicationRow } from "./medications.sync";

import {
  medicationConditionId,
  medicationUndoAddMetadata,
  PASS_UNDO_ADD_METADATA,
  recordTagId,
  TAG_UNDO_ADD_METADATA,
} from "@caretook/data/schema";
import { scan } from "@caretook/data/i18n";
import { describe, expect, test, vi } from "vitest";
import { openDevice } from "../../../test/device";
import { GROUP, LISINOPRIL, world } from "../../routes/app/groups/medications/medicationWorld";
import type { RecentAction } from "../app-shell/recentActions";
import { addScannedMedications, stoppedByList } from "./addScannedMedications";
import { entriesQuery, readRows } from "../timeline/timeline.sync";
import { medicationList } from "./medicationList";
import { tagNewRecords } from "../tags/tags.sync";
import { textOf } from "../i18n/text";
import { takeBackBeside } from "./takeBackBeside.sync";
import {
  createMedication,
  createMedications,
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

describe("addScannedMedications with updates", () => {
  const TWICE = { type: "scheduled" as const, slots: [{ time: "08:00" }, { time: "20:00" }] };
  const stored = async (db: Db, id: string) =>
    toMedications(await readRows<MedicationRow>(db, medicationsQuery(GROUP))).find((one) => one.id === id)!;
  const changeCount = async (db: Db, id: string) =>
    (
      await db.powersync.getAll(
        "SELECT id FROM timeline_entry WHERE kind = 'medicationChange' AND deleted_at IS NULL AND json_extract(details, '$.medicationId') = ?",
        [id],
      )
    ).length;
  const update = async (db: Db) => {
    const was = await stored(db, LISINOPRIL.id);
    return {
      id: was.id,
      name: was.name,
      strength: was.strength,
      patch: { strength: "20 mg", directions: "Take 1 tablet twice daily", schedule: TWICE },
      before: { strength: was.strength, directions: was.directions, schedule: was.schedule },
    };
  };
  // The save's Undo, as a screen that shows it itself is handed it.
  let action: RecentAction | undefined;
  const shown = (recorded: RecentAction) => void (action = recorded);
  const undoOf = () => action!.undo();

  test("additions and updates land in one transaction with one change entry each, and the one Undo takes all back", async () => {
    const { db } = await device();
    const [listBefore, lisinopril] = [await names(db), await update(db)];
    const changes = await changeCount(db, LISINOPRIL.id);
    const result = await addScannedMedications(db, GROUP, LIST.slice(0, 2), shown, [lisinopril]);
    if (!result.ok) throw new Error(result.error);
    expect(result.medications).toHaveLength(2);
    expect(new Set((await queued(db)).map((one) => one.tx)).size).toBe(1);
    expect(await stored(db, LISINOPRIL.id)).toMatchObject(lisinopril.patch);
    expect(await changeCount(db, LISINOPRIL.id)).toBe(changes + 1);

    expect(await undoOf()).toEqual({ ok: true });
    expect(await stored(db, LISINOPRIL.id)).toMatchObject(lisinopril.before);
    expect(await names(db)).toEqual(listBefore);
  });

  test("one bad row, or a medication changed since the review opened, writes nothing and names its row", async () => {
    const { db } = await device();
    const [listBefore, lisinopril] = [await names(db), await update(db)];
    const bad = await addScannedMedications(db, GROUP, [LIST[0]!, { ...LIST[1]!, name: " " }], undefined, [
      lisinopril,
    ]);
    expect(bad).toMatchObject({ ok: false, row: 1 });
    // Twice the one medication is refused too.
    expect(await addScannedMedications(db, GROUP, [], undefined, [lisinopril, lisinopril])).toMatchObject({
      ok: false,
      update: 1,
    });
    // Another device's edit syncs in: the old value shown is no longer true.
    await db.powersync.execute("UPDATE medication SET directions = 'With food' WHERE id = ?", [
      LISINOPRIL.id,
    ]);
    await db.powersync.execute("DELETE FROM ps_crud");
    expect(await addScannedMedications(db, GROUP, LIST, undefined, [lisinopril])).toMatchObject({
      ok: false,
      update: 0,
    });
    expect(await names(db)).toEqual(listBefore);
    expect(await stored(db, LISINOPRIL.id)).toMatchObject({ strength: "10 mg", directions: "With food" });
    expect(await queued(db)).toEqual([]);
    // Its strength or its name changed since, with an update that writes neither: it may be another medicine now.
    const fresh = await update(db);
    const directions = {
      ...fresh,
      patch: { directions: "Take 1 tablet twice daily" },
      before: { directions: fresh.before.directions },
    };
    await db.powersync.execute(
      "UPDATE medication SET ingredients = json_set(ingredients, '$.lines[0].strength', '40 mg') WHERE id = ?",
      [LISINOPRIL.id],
    );
    expect(await addScannedMedications(db, GROUP, [], undefined, [directions])).toMatchObject({
      ok: false,
      update: 0,
    });
    await db.powersync.execute(
      "UPDATE medication SET ingredients = json_set(ingredients, '$.lines[0].strength', ?), name = 'Losartan' WHERE id = ?",
      [fresh.strength, LISINOPRIL.id],
    );
    expect(await addScannedMedications(db, GROUP, [], undefined, [directions])).toMatchObject({
      ok: false,
      update: 0,
    });
    expect(await stored(db, LISINOPRIL.id)).toMatchObject({ directions: "With food" });
  });

  /**
   * The device, with a change that lands once: after a write's checks, just before its transaction opens
   * (`at`: which of the device's transactions, the first unless said).
   */
  const between = (db: Db, change: () => Promise<unknown>, at = 1): Db => {
    let opened = 0;
    const drizzle = Object.create(db.drizzle) as Db["drizzle"];
    drizzle.transaction = (async (...args: Parameters<Db["drizzle"]["transaction"]>) => {
      if (++opened === at) await change();
      return db.drizzle.transaction(...args);
    }) as Db["drizzle"]["transaction"];
    return Object.assign(Object.create(db) as Db, { drizzle });
  };

  test("a change that lands between the check and the write refuses the save, and nothing is written over", async () => {
    const { db } = await device();
    const [listBefore, lisinopril] = [await names(db), await update(db)];
    // Another device's new directions sync in after the check passed: the row's old → new is no longer true.
    const late = between(db, () =>
      db.powersync.execute("UPDATE medication SET directions = 'With food' WHERE id = ?", [LISINOPRIL.id]),
    );
    expect(await addScannedMedications(late, GROUP, LIST, undefined, [lisinopril])).toMatchObject({
      ok: false,
      update: 0,
    });
    expect(await names(db)).toEqual(listBefore);
    expect(await stored(db, LISINOPRIL.id)).toMatchObject({ strength: "10 mg", directions: "With food" });
    // A write of something the row never showed (its dose) moves the medication's stamp: refused as well.
    const fresh = await update(db);
    const stamped = between(db, () =>
      db.powersync.execute(
        "UPDATE medication SET dose = '2 tablets', updated_at = '2031-01-01 00:00:00.000' WHERE id = ?",
        [LISINOPRIL.id],
      ),
    );
    expect(await addScannedMedications(stamped, GROUP, [], undefined, [fresh])).toMatchObject({
      ok: false,
      update: 0,
    });
    expect(await stored(db, LISINOPRIL.id)).toMatchObject({ strength: "10 mg", dose: "2 tablets" });
  });

  test("a stop keeps the day a list prints, is refused over a changed medication, and its Undo leaves one somebody wrote on since", async () => {
    const { db } = await device();
    const { id, name, strength, startedOn } = await stored(db, LISINOPRIL.id);
    const day = startedOn ?? "2026-03-02";
    const stop = { id, name, strength, ...stoppedByList(day) };
    expect((await addScannedMedications(db, GROUP, [], shown, [stop])).ok).toBe(true);
    expect(await stored(db, id)).toMatchObject({
      status: "discontinued",
      stopReason: "other",
      stoppedOn: day,
    });
    expect(await undoOf()).toEqual({ ok: true });
    expect(await stored(db, id)).toMatchObject({ status: "current", stopReason: null, stoppedOn: null });

    expect((await addScannedMedications(db, GROUP, [], shown, [stop])).ok).toBe(true);
    // Stopped already, so it is no more the current one the row showed.
    expect(await addScannedMedications(db, GROUP, [], undefined, [stop])).toMatchObject({
      ok: false,
      update: 0,
    });
    await db.powersync.execute("UPDATE medication SET stop_note = 'It made her dizzy' WHERE id = ?", [id]);
    expect((await undoOf()).ok).toBe(false);
    expect(await stored(db, id)).toMatchObject({ status: "discontinued", stopNote: "It made her dizzy" });
  });

  test("a change that lands between the Undo's check and its write is left, and said", async () => {
    const { db } = await device();
    const lisinopril = await update(db);
    // The save is this device's first transaction, its Undo's the second: another's edit lands before that.
    const late = between(
      db,
      () =>
        db.powersync.execute("UPDATE medication SET directions = 'With food' WHERE id = ?", [LISINOPRIL.id]),
      2,
    );
    expect((await addScannedMedications(late, GROUP, [], shown, [lisinopril])).ok).toBe(true);
    expect((await undoOf()).ok).toBe(false);
    expect(await stored(db, LISINOPRIL.id)).toMatchObject({ strength: "20 mg", directions: "With food" });
  });

  test("the Undo of a strength brings back what its amounts are for", async () => {
    const { db } = await device();
    // The text made from it is longer than a typed strength may be.
    const ingredients = {
      per: "5 mL of the made-up syrup",
      lines: [{ strength: `10 mg ${"x".repeat(50)}` }],
    };
    await db.powersync.execute("UPDATE medication SET ingredients = ? WHERE id = ?", [
      JSON.stringify(ingredients),
      LISINOPRIL.id,
    ]);
    const lisinopril = await update(db);
    expect((await addScannedMedications(db, GROUP, [], shown, [lisinopril])).ok).toBe(true);
    expect((await stored(db, LISINOPRIL.id)).ingredients).toEqual({ lines: [{ strength: "20 mg" }] });
    expect(await undoOf()).toEqual({ ok: true });
    expect((await stored(db, LISINOPRIL.id)).ingredients).toEqual(ingredients);
  });

  test("the Undo leaves a strength whose ingredient someone named since", async () => {
    const { db } = await device();
    expect((await addScannedMedications(db, GROUP, [], shown, [await update(db)])).ok).toBe(true);
    const named = { lines: [{ name: "lisinopril", strength: "20 mg" }] };
    await db.powersync.execute("UPDATE medication SET ingredients = ? WHERE id = ?", [
      JSON.stringify(named),
      LISINOPRIL.id,
    ]);
    expect((await undoOf()).ok).toBe(false);
    expect((await stored(db, LISINOPRIL.id)).ingredients).toEqual(named);
  });

  test("the Undo of an update that changed nothing says nothing was changed since", async () => {
    const { db } = await device();
    const { before, ...lisinopril } = await update(db);
    const { directions } = before;
    const same = { ...lisinopril, patch: { directions }, before: { directions } };
    expect((await addScannedMedications(db, GROUP, [], shown, [same])).ok).toBe(true);
    expect(await undoOf()).toEqual({ ok: true });
  });

  test("the Undo by someone made a viewer since is refused in those words, and writes nothing", async () => {
    const { db } = await device();
    const lisinopril = await update(db);
    expect((await addScannedMedications(db, GROUP, [], shown, [lisinopril])).ok).toBe(true);
    await db.powersync.execute("UPDATE care_group_member SET role = 'viewer' WHERE user_id = ?", [db.userId]);
    const refused = await createMedications(db, GROUP, LIST);
    expect(refused.ok).toBe(false);
    expect(await undoOf()).toEqual(refused);
    expect(await stored(db, LISINOPRIL.id)).toMatchObject(lisinopril.patch);
  });

  test("a medication deleted between the Undo's two reads is one changed since", async () => {
    const { db } = await device();
    expect((await addScannedMedications(db, GROUP, [], shown, [await update(db)])).ok).toBe(true);
    const getAll = db.powersync.getAll.bind(db.powersync);
    let reads = 0;
    const spy = vi.spyOn(db.powersync, "getAll").mockImplementation(async (...args) => {
      if (++reads === 2)
        await db.powersync.execute("UPDATE medication SET deleted_at = updated_at WHERE id = ?", [
          LISINOPRIL.id,
        ]);
      return getAll(...args);
    });
    const undone = await undoOf();
    spy.mockRestore();
    expect(undone).toMatchObject({ ok: false, error: textOf(scan)("undoKept") });
  });

  test("updates alone save, and the Undo leaves one someone changed since, and says so", async () => {
    const { db } = await device();
    const lisinopril = await update(db);
    expect((await addScannedMedications(db, GROUP, [], shown, [lisinopril])).ok).toBe(true);
    await db.powersync.execute("UPDATE medication SET directions = 'With food' WHERE id = ?", [
      LISINOPRIL.id,
    ]);
    expect((await undoOf()).ok).toBe(false);
    expect(await stored(db, LISINOPRIL.id)).toMatchObject({ strength: "20 mg", directions: "With food" });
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
      `SELECT name, json_extract(ingredients, '$.lines[0].strength') AS strength FROM medication WHERE id IN (${result.medications.map(() => "?").join(", ")})`,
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
    [
      "tagged since",
      `INSERT INTO record_tag (id, group_id, tag_id, medication_id)
       SELECT 'tag-since', group_id, 'a-tag', id FROM medication WHERE id = ?`,
    ],
    [
      "said to be for a condition since",
      `INSERT INTO medication_condition (id, group_id, medication_id, condition_id)
       SELECT 'for-since', group_id, id, 'a-condition' FROM medication WHERE id = ?`,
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

  // One medication saved from the form with a tag and a condition: the save's own links, written after it.
  const TAG = "0b0f5c0e-6a51-4a53-9a39-3f1d6a3b7c01";
  const CONDITION = "0b0f5c0e-6a51-4a53-9a39-3f1d6a3b7c02";
  const savedWithLinks = async (db: Db) => {
    const result = await createMedications(db, GROUP, LIST.slice(0, 1));
    if (!result.ok) throw new Error(result.error);
    const [id] = result.medications as [string];
    await db.powersync.execute(
      "INSERT INTO record_tag (id, group_id, tag_id, medication_id) VALUES (?, ?, ?, ?)",
      [recordTagId(TAG, id), GROUP, TAG, id],
    );
    await db.powersync.execute(
      "INSERT INTO medication_condition (id, group_id, medication_id, condition_id) VALUES (?, ?, ?, ?)",
      [medicationConditionId(id, CONDITION), GROUP, id, CONDITION],
    );
    await db.powersync.execute("DELETE FROM ps_crud");
    const links = { [id]: { tagIds: [TAG], conditionIds: [CONDITION] } };
    return { result, id, links };
  };

  test("takes back one with its save's own tag and condition, named on its flag, and deletes no link itself", async () => {
    const { db } = await device();
    const { result, id, links } = await savedWithLinks(db);
    expect(await removeMedications(db, GROUP, { ...result, links })).toEqual({ ok: true });
    const ops = (await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud")).map(
      (row) => JSON.parse(row.data) as { type: string; id: string; metadata?: string },
    );
    // The server takes the links with the medication, or keeps both: a link deleted here would be lost from one it keeps.
    expect(ops.map((op) => op.type).sort()).toEqual(["medication", "timeline_entry"]);
    expect(ops.find((op) => op.type === "medication")?.metadata).toBe(medicationUndoAddMetadata(links[id]));
    expect(ops.find((op) => op.type === "timeline_entry")?.metadata).toBe("medication:undoAdd");
    // A second Undo (two taps, or a replay) finds nothing live and writes nothing.
    await db.powersync.execute("DELETE FROM ps_crud");
    expect(await removeMedications(db, GROUP, { ...result, links })).toEqual({ ok: true });
    expect(await db.powersync.getAll("SELECT id FROM ps_crud")).toEqual([]);
  });

  test("leaves one that carries a tag beside its save's own", async () => {
    const { db } = await device();
    const { result, id, links } = await savedWithLinks(db);
    await db.powersync.execute(
      "INSERT INTO record_tag (id, group_id, tag_id, medication_id) VALUES ('tag-since', ?, 'another', ?)",
      [GROUP, id],
    );
    expect((await removeMedications(db, GROUP, { ...result, links })).ok).toBe(false);
    expect((await removeMedications(db, GROUP, result)).ok).toBe(false);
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

describe("takeBackBeside", () => {
  const TEATIME = "0f7e5a52-3b1f-4c57-9a55-6d1f0c9b7e21";
  const saved = async () => {
    const { db } = await device();
    const result = await createMedication(
      db,
      GROUP,
      { name: "Zentrafol", schedule: { type: "scheduled", slots: [{ passId: TEATIME }] } },
      { pharmacy: "Example Pharmacy", passes: [{ id: TEATIME, name: "Teatime", time: "16:00" }] },
    );
    if (!result.ok) throw new Error(result.error);
    const tag = (id: string) => tagNewRecords(db, GROUP, "medication", [id], [{ name: "Made-up tag" }]);
    const put = await tag(result.id);
    const undo = async () => {
      const entries = result.entry ? [result.entry] : [];
      const links = { [result.id]: { tagIds: put.tagIds ?? [], conditionIds: [] } };
      expect(await removeMedications(db, GROUP, { medications: [result.id], entries, links })).toEqual({
        ok: true,
      });
      await db.powersync.execute("DELETE FROM ps_crud");
      return takeBackBeside(db, GROUP, result.id, { ...result.made!, tags: put.newTagIds ?? [] });
    };
    return { db, undo, tag };
  };

  test("takes back the contact, med time and tag a save made, each flagged for the server to judge again", async () => {
    const { db, undo } = await saved();
    expect(await undo()).toEqual({ contacts: [], medTimes: [], tags: [] });
    const ops = (await db.powersync.getAll<{ data: string }>("SELECT data FROM ps_crud ORDER BY id")).map(
      (row) => JSON.parse(row.data) as { type: string; metadata?: string },
    );
    expect(ops.map((op) => [op.type, op.metadata])).toEqual([
      ["provider", "provider:undoAddMany"],
      ["medication_pass", PASS_UNDO_ADD_METADATA],
      ["tag", TAG_UNDO_ADD_METADATA],
    ]);
  });

  test("leaves and names those another medication has used since", async () => {
    const { db, undo, tag } = await saved();
    await db.powersync.execute(
      `INSERT INTO medication (id, group_id, name, schedule, pharmacy_id)
       SELECT 'since', ?, 'Metformin', ?, id FROM provider WHERE name = 'Example Pharmacy'`,
      [GROUP, JSON.stringify({ type: "scheduled", slots: [{ passId: TEATIME }] })],
    );
    await tag("since");
    expect(await undo()).toEqual({
      contacts: ["Example Pharmacy"],
      medTimes: ["Teatime"],
      tags: ["Made-up tag"],
    });
    expect(await db.powersync.getAll("SELECT id FROM ps_crud")).toEqual([]);
  });

  // Its own delete can be undone, and the server keeps the tag for it.
  test("leaves and names a tag on another medication deleted since", async () => {
    const { db, undo, tag } = await saved();
    await db.powersync.execute(
      "INSERT INTO medication (id, group_id, name) VALUES ('since', ?, 'Metformin')",
      [GROUP],
    );
    await tag("since");
    // Put on later than the tag was made, and never in the same millisecond.
    await db.powersync.execute(
      "UPDATE record_tag SET created_at = '2999-01-01T00:00:00.000Z' WHERE medication_id = 'since'",
    );
    await db.powersync.execute(
      "UPDATE medication SET deleted_at = '2999-01-02T00:00:00.000Z' WHERE id = 'since'",
    );
    expect((await undo()).tags).toEqual(["Made-up tag"]);
  });

  // Before a sync: the tag's row left here would be found under its name, and never uploaded again.
  test("a tag taken back and typed again is a new tag to upload, and taken back again", async () => {
    const { db, undo, tag } = await saved();
    await undo();
    await db.powersync.execute("DELETE FROM ps_crud");
    const again = await createMedications(db, GROUP, [LIST[0]!]);
    if (!again.ok) throw new Error(again.error);
    const [id] = again.medications as [string];
    const put = await tag(id);
    expect(put.newTagIds).toHaveLength(1);
    const ops = await queued(db);
    expect(ops.map((op) => `${op.op} ${op.table}`)).toEqual(
      expect.arrayContaining(["PUT tag", "PUT record_tag"]),
    );
    // The first medication's link is still here, and is no use of the tag.
    const links = { [id]: { tagIds: put.tagIds ?? [], conditionIds: [] } };
    expect(await removeMedications(db, GROUP, { ...again, links })).toEqual({ ok: true });
    const made = { contacts: [], medTimes: [], tags: put.newTagIds ?? [] };
    expect(await takeBackBeside(db, GROUP, id, made)).toEqual({
      contacts: [],
      medTimes: [],
      tags: [],
    });
  });
});
