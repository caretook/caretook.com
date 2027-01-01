import type { GroupRole } from "../../../test/fixtures";
import type { PaperPlan } from "./paperPlan";

import { recordUndoAddMetadata } from "@caretook/data/domain";
import {
  entryProviderId,
  medicationUndoAddMetadata,
  parseIngredients,
  recordTagId,
  TAG_UNDO_ADD_METADATA,
} from "@caretook/data/schema";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { openDevice } from "../../../test/device";
import { fx, TEST_USER } from "../../../test/fixtures";
import {
  ACETAMINOPHEN,
  ELM,
  GROUP,
  LARK,
  LISINOPRIL,
  METFORMIN,
  world,
} from "../../routes/app/groups/medications/medicationWorld";
import { drawnJpeg } from "../../routes/app/groups/profile/documentsWorld";
import { forgetDeviceFiles, waiting } from "../documents/deviceFiles";
import { uploadQueued } from "../sync/uploader";
import { NO_FINDS } from "./paperFinds";
import { planPaper } from "./paperPlan";
import { madeBy, watchKept } from "./keptByServer.sync";
import { savePaper, undoPaper } from "./savePaper.sync";
import { storePaperFiles } from "./storePaperFiles";

// A read paper's save on the test device: one transaction in the plan's order or nothing at all, and an Undo
// that leaves the group as it was but for what somebody changed since. Nobody and no paper here is real.

const device = (role: GroupRole = "caretaker") => openDevice({ fixtures: world(), role });
type Db = Awaited<ReturnType<typeof device>>["db"];

// The test clock stands at 2027-06-09: the paper is two days old, and after every medication's start.
const DAY = "2027-06-07";
const ZONE = "America/Chicago";
const ENTRY = {
  title: "Discharge papers",
  day: DAY,
  time: null,
  summary: "Home on a water pill.",
  timeZone: ZONE,
};

/** The plan's rows: Furosemide is new, Lisinopril stops, Acetaminophen changes, Cefazolin was given in the hospital. */
const [FUROSEMIDE, STOP, CHANGE, CEFAZOLIN, GIVEN] = [0, 1, 2, 4, 5];

/** Another phone's edit, synced down as the `nth` write from now is about to begin. */
const lands = (db: Db, nth: number, edit: string, params: string[]) => {
  const write = db.drizzle.transaction.bind(db.drizzle);
  let begun = 0;
  vi.spyOn(db.drizzle, "transaction").mockImplementation(async (...args: Parameters<typeof write>) => {
    begun += 1;
    if (begun === nth) await db.powersync.execute(edit, params);
    return write(...args);
  });
};

const given = (row: number, medication: PaperPlan["doses"][number]["medication"], occurredAt: string) => ({
  row,
  medication,
  dose: { occurredAt, timeZone: ZONE, status: "given" as const, amount: "1 g", note: null },
});

const plan = (over: Partial<PaperPlan> = {}): PaperPlan => ({
  entry: ENTRY,
  medications: [
    {
      row: FUROSEMIDE,
      content: { name: "Furosemide", strength: "20 mg", schedule: { type: "unknown" } },
      tagged: false,
    },
    {
      row: CEFAZOLIN,
      content: {
        name: "Cefazolin",
        strength: "1 g",
        type: null,
        schedule: { type: "unknown" },
        status: "discontinued",
        stopReason: "other",
        startedOn: "2027-06-05",
        stoppedOn: "2027-06-06",
      },
      tagged: true,
    },
  ],
  changes: [
    {
      row: STOP,
      id: LISINOPRIL.id,
      judged: {
        strength: "10 mg",
        directions: "Once every morning, with or without food.",
        status: "current",
      },
      patch: { status: "discontinued", stopReason: "prescriberStopped", stoppedOn: DAY },
    },
    {
      row: CHANGE,
      id: ACETAMINOPHEN.id,
      judged: {
        strength: "500 mg",
        directions: "For knee pain. At least 6 hours between doses.",
        status: "current",
      },
      patch: { strength: "650 mg" },
    },
  ],
  doses: [
    given(CEFAZOLIN, { row: CEFAZOLIN }, "2027-06-05T15:00:00.000Z"),
    given(GIVEN, { id: METFORMIN.id }, "2027-06-06T14:00:00.000Z"),
    given(CEFAZOLIN, { row: CEFAZOLIN }, "2027-06-06T15:00:00.000Z"),
  ],
  tag: { create: "In hospital" },
  links: [
    { row: FUROSEMIDE },
    { id: LISINOPRIL.id },
    { id: ACETAMINOPHEN.id },
    { row: CEFAZOLIN },
    { id: METFORMIN.id },
  ],
  contacts: { rows: [], links: [] },
  about: [],
  events: [],
  finds: NO_FINDS,
  todoLinks: [],
  ...over,
});

type Op = { tx: number; table: string; op: string; id: string; metadata?: string };
const queued = async (db: Db): Promise<Op[]> =>
  (
    await db.powersync.getAll<{ tx_id: number; data: string }>("SELECT tx_id, data FROM ps_crud ORDER BY id")
  ).map((row) => {
    const op = JSON.parse(row.data) as { op: string; type: string; id: string; metadata?: string };
    return { tx: row.tx_id, table: op.type, op: op.op, id: op.id, metadata: op.metadata };
  });

/**
 * What the group has, as its screens read it: live medications, live entries, tags, tag links and paper links.
 * A changed medication's own history (its "stopped" and "resumed" entries) is left out: an Undo adds to it.
 */
const rows = async (db: Db) => {
  const all = <T,>(sql: string, params: unknown[] = []) => db.powersync.getAll<T>(sql, params);
  return {
    medications: await all(
      `SELECT id, name, json_extract(ingredients, '$.lines[0].strength') AS strength, directions, schedule, status, stopped_on, stop_reason FROM medication
       WHERE deleted_at IS NULL ORDER BY id`,
    ),
    entries: await all(
      `SELECT id, kind, title, details FROM timeline_entry WHERE deleted_at IS NULL
         AND NOT (kind = 'medicationChange' AND json_extract(details, '$.medicationId') IN (?, ?))
       ORDER BY id`,
      [LISINOPRIL.id, ACETAMINOPHEN.id],
    ),
    tags: await all("SELECT id, name FROM tag ORDER BY id"),
    tagLinks: await all(
      `SELECT r.id FROM record_tag r LEFT JOIN medication m ON m.id = r.medication_id
         LEFT JOIN timeline_entry e ON e.id = r.entry_id
       WHERE m.deleted_at IS NULL AND e.deleted_at IS NULL ORDER BY r.id`,
    ),
    links: await all(
      `SELECT l.id FROM timeline_entry_medication l JOIN timeline_entry e ON e.id = l.entry_id
       WHERE e.deleted_at IS NULL ORDER BY l.id`,
    ),
  };
};

const saved = async (db: Db, wanted = plan()) => {
  const result = await savePaper(db, GROUP, wanted);
  if (!result.ok) throw new Error(result.error);
  if (!result.entry) throw new Error("The paper was not kept");
  return { ...result, entry: result.entry };
};

const medication = async (db: Db, id: string) =>
  (
    await db.powersync.getAll<{ strength: string | null; status: string | null }>(
      "SELECT json_extract(ingredients, '$.lines[0].strength') AS strength, status FROM medication WHERE id = ?",
      [id],
    )
  )[0];

const NEW_CONTACT = "00000000-0000-4000-8000-0000000c0a7c";
/** Two contacts: Ola Fenn is new, at the clinic the group has; Dr. Lark is the group's own. */
const people = (more: Partial<PaperPlan> = {}) =>
  plan({
    contacts: {
      rows: [
        {
          id: NEW_CONTACT,
          sourceId: "6",
          content: { type: "clinician", name: "Ola Fenn, NP", phones: [], email: null, address: null },
        },
      ],
      links: [{ providerId: NEW_CONTACT, placeId: ELM.id }],
    },
    about: [LARK.id, NEW_CONTACT],
    ...more,
  });
const VISIT = fx.event({ title: "Skin check", occurredAt: "2027-06-07T15:00:00.000Z" });
const VISIT_ID = VISIT.id;
const contactsOf = async (db: Db) => ({
  providers: await db.powersync.getAll("SELECT id, name FROM provider WHERE deleted_at IS NULL ORDER BY id"),
  about: await db.powersync.getAll(
    "SELECT l.id FROM timeline_entry_provider l JOIN timeline_entry e ON e.id = l.entry_id WHERE e.deleted_at IS NULL ORDER BY l.id",
  ),
});

describe("a paper's contacts", () => {
  test("a new one is added before the paper, the group's own only linked, all in one transaction", async () => {
    const { db } = await device();
    const before = await contactsOf(db);
    const result = await saved(db, people());
    const ops = await queued(db);
    expect(new Set(ops.map((op) => op.tx)).size).toBe(1);
    const at = (id: string) => ops.findIndex((op) => op.id === id);
    expect(at(NEW_CONTACT)).toBe(0);
    for (const link of result.about) expect(at(link)).toBeGreaterThan(at(result.entry));
    expect(result.about).toHaveLength(2);
    expect((await contactsOf(db)).providers).toHaveLength(before.providers.length + 1);
    expect(ops.filter((op) => op.table === "provider")).toHaveLength(1);
  });

  test("Undo takes back the links and the new contact", async () => {
    const { db } = await device();
    const before = await contactsOf(db);
    expect(await undoPaper(db, GROUP, await saved(db, people()))).toMatchObject({ ok: true, text: null });
    expect(await contactsOf(db)).toEqual(before);
  });

  test("one changed since stays at an Undo, and is said", async () => {
    const { db } = await device();
    const result = await saved(db, people());
    await db.powersync.execute("UPDATE provider SET specialty = 'Skin', updated_at = ? WHERE id = ?", [
      "2099-01-01 00:00:00.000000+00",
      NEW_CONTACT,
    ]);
    const undone = await undoPaper(db, GROUP, result);
    expect(undone).toMatchObject({ ok: true, stays: { contacts: ["Ola Fenn, NP"] } });
    expect((await contactsOf(db)).about).toEqual([]);
  });

  test("one of the group's deleted meanwhile leaves no row at all", async () => {
    const { db } = await device();
    const about = [LARK.id, "00000000-0000-4000-8000-0000000c0aff"];
    expect(await savePaper(db, GROUP, people({ about }))).toMatchObject({ ok: false });
    expect(await queued(db)).toEqual([]);
  });
});

describe("a paper's visit", () => {
  test("is linked with the paper, and Undo takes the link back and leaves the event", async () => {
    const { db } = await openDevice({ fixtures: [...world(), VISIT], role: "caretaker" });
    const links = () =>
      db.powersync.getAll(
        "SELECT entry_id, event_id FROM timeline_entry_event l JOIN timeline_entry e ON e.id = l.entry_id WHERE e.deleted_at IS NULL",
      );
    const result = await saved(db, plan({ events: [VISIT_ID] }));
    expect(await links()).toEqual([{ entry_id: result.entry, event_id: VISIT_ID }]);
    expect(new Set((await queued(db)).map((op) => op.tx)).size).toBe(1);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true });
    expect(await links()).toEqual([]);
    expect(
      await db.powersync.getAll("SELECT id FROM timeline_entry WHERE id = ? AND deleted_at IS NULL", [
        VISIT_ID,
      ]),
    ).toHaveLength(1);
  });

  test("gone meanwhile, nothing is saved", async () => {
    const { db } = await device();
    expect(await savePaper(db, GROUP, plan({ events: [VISIT_ID] }))).toMatchObject({ ok: false });
    expect(await queued(db)).toEqual([]);
  });
});

describe("a paper's stay, visits, to-dos and conditions", () => {
  const [SEEN, CALL] = ["00000000-0000-4000-8000-0000000f1ed0", "00000000-0000-4000-8000-0000000f1ed1"];
  /** The stay and home again, a new visit with the new contact, a to-do and a condition. */
  const finds = (more: Partial<PaperPlan> = {}) =>
    people({
      finds: {
        periods: [
          {
            row: 7,
            content: { type: "hospital", startedAt: "2027-06-05T15:00:00.000Z", placeProviderId: ELM.id },
          },
          { row: 7, content: { type: "home", startedAt: "2027-06-07T15:00:00.000Z" } },
        ],
        conditions: [{ row: 8, name: "Kidney infection" }],
        visits: [
          {
            row: 9,
            id: SEEN,
            content: {
              title: "Heart check",
              occurredAt: "2027-06-20T15:00:00.000Z",
              timeZone: ZONE,
              allDay: false,
              place: "Suite 3",
            },
            people: [NEW_CONTACT],
          },
        ],
        todos: [{ row: 10, id: CALL, title: "Lab check in 2 weeks" }],
      },
      events: [SEEN],
      todoLinks: [CALL],
      ...more,
    });
  const now = async (db: Db) => {
    const all = (sql: string) => db.powersync.getAll(sql);
    return {
      ...(await rows(db)),
      periods: await all("SELECT type FROM care_period WHERE deleted_at IS NULL ORDER BY started_at"),
      conditions: await all("SELECT name FROM recipient_condition WHERE deleted_at IS NULL ORDER BY id"),
      todos: await all("SELECT title FROM todo WHERE deleted_at IS NULL ORDER BY id"),
      // A deleted visit's link to its contact stays in the table and shows nowhere.
      people: await all(`SELECT l.id FROM timeline_entry_provider l JOIN timeline_entry e ON e.id = l.entry_id
                         WHERE e.deleted_at IS NULL ORDER BY l.id`),
      visits: await all("SELECT id FROM timeline_entry_event ORDER BY id"),
      booked: await all("SELECT id FROM timeline_entry_todo ORDER BY id"),
      none: await all("SELECT no_known_conditions_at IS NULL AS known FROM care_recipient"),
      providers: await all("SELECT id FROM provider WHERE deleted_at IS NULL ORDER BY id"),
    };
  };

  test("are written in one transaction, each after what it names, and the visit and the to-do linked", async () => {
    const { db } = await device();
    const before = await now(db);
    const result = await saved(db, finds());
    const ops = await queued(db);
    expect(new Set(ops.map((op) => op.tx)).size).toBe(1);
    const at = (id: string) => ops.findIndex((op) => op.id === id);
    expect(at(NEW_CONTACT)).toBe(0);
    for (const link of [...result.events, ...result.todoLinks]) {
      expect(at(link)).toBeGreaterThan(at(result.entry));
      expect(at(link)).toBeGreaterThan(Math.max(at(SEEN), at(CALL)));
    }
    const after = await now(db);
    expect(after.periods).toHaveLength(before.periods.length + 2);
    expect(after.todos).toHaveLength(before.todos.length + 1);
    expect([after.visits, after.booked].map((some) => some.length)).toEqual([1, 1]);
    // The paper's two contacts, and the visit's own.
    expect(after.people).toHaveLength(before.people.length + 3);
  });

  test("Undo leaves the group as it was, 'No known conditions' too", async () => {
    const { db } = await device();
    await db.powersync.execute("DELETE FROM recipient_condition");
    await db.powersync.execute(
      "UPDATE care_recipient SET no_known_conditions_at = '2027-01-01T00:00:00.000000Z'",
    );
    const before = await now(db);
    const result = await saved(db, finds());
    expect((await now(db)).none).toEqual([{ known: 1 }]);
    const savedOps = (await queued(db)).length;
    const [condition] = result.finds.conditions.map(({ id }) => id);
    const [stay, after] = result.finds.periods[0]!.map(({ id }) => id);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true, text: null });
    expect(await now(db)).toEqual(before);
    // What lets the server judge each again: the visit's own link and the stay's other half are named.
    const undo = (await queued(db)).slice(savedOps);
    const flagOf = (id?: string) => undo.find((op) => op.id === id)?.metadata;
    expect([CALL, SEEN, condition, stay, after].map(flagOf)).toEqual([
      recordUndoAddMetadata(),
      recordUndoAddMetadata([entryProviderId(SEEN, NEW_CONTACT)]),
      recordUndoAddMetadata(),
      recordUndoAddMetadata([after!]),
      recordUndoAddMetadata([stay!]),
    ]);
  });

  test("Undo leaves a to-do somebody gave a step since, with the step", async () => {
    const { db } = await device();
    const result = await saved(db, finds());
    await db.powersync.execute("INSERT INTO todo (id, group_id, title, parent_id) VALUES (?, ?, ?, ?)", [
      crypto.randomUUID(),
      GROUP,
      "Find the number",
      CALL,
    ]);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ stays: { others: ["Lab check in 2 weeks"] } });
    expect((await now(db)).todos).toContainEqual({ title: "Find the number" });
  });

  test("Undo leaves what somebody changed or used since, and names it", async () => {
    const { db } = await device();
    const result = await saved(db, finds());
    const stay = result.finds.periods[0]!.map(({ id }) => id);
    await db.powersync.execute("UPDATE todo SET done_at = '2027-06-09T00:00:00.000000Z' WHERE id = ?", [
      CALL,
    ]);
    await db.powersync.execute("UPDATE timeline_entry SET place = 'Suite 4' WHERE id = ?", [SEEN]);
    // Where they went after the stay was changed: the stay stays with it.
    await db.powersync.execute("UPDATE care_period SET type = 'rehab' WHERE id = ?", [
      result.finds.periods[0]![1]!.id,
    ]);
    const undone = await undoPaper(db, GROUP, result);
    expect(undone).toMatchObject({ ok: true, stays: { others: { length: 3 } } });
    const live = async (table: string) =>
      (await db.powersync.getAll<{ id: string }>(`SELECT id FROM ${table} WHERE deleted_at IS NULL`)).map(
        ({ id }) => id,
      );
    expect(await live("todo")).toContain(CALL);
    expect(await live("timeline_entry")).toContain(SEEN);
    expect(await live("care_period")).toEqual(expect.arrayContaining(stay));
    // Whom the visit is with is used by it, so that contact stays too.
    expect(undone).toMatchObject({ stays: { contacts: ["Ola Fenn, NP"] } });
    expect((await now(db)).conditions).not.toContainEqual({ name: "Kidney infection" });
  });

  test("Undo sees a change to any field, and none in what the server fills in", async () => {
    const { db } = await device();
    const result = await saved(db, finds());
    // As the rows come back from the server: a yes or no this device left empty is a no.
    await db.powersync.execute("UPDATE todo SET claimed = 0");
    await db.powersync.execute("UPDATE timeline_entry SET time_zone = 'America/Denver' WHERE id = ?", [SEEN]);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ stays: { others: ["Heart check"] } });
  });

  test("what the server kept after the Undo is said once a sync brings it back, but not a refused change", async () => {
    const { db } = await device();
    const result = await saved(db, finds());
    const made = madeBy(result);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ text: null });
    const kept: unknown[] = [];
    const stop = await watchKept(db, made, (stays) => kept.push(stays));
    // The to-do and the visit are live again; the visit's delete was refused, which its own line says.
    await db.powersync.execute(
      "INSERT INTO unsaved_change (id, table_name, row_id) VALUES (?, 'timeline_entry', ?)",
      [crypto.randomUUID(), SEEN],
    );
    await db.powersync.execute(
      "UPDATE timeline_entry SET deleted_at = NULL, title = 'Heart check' WHERE id = ?",
      [SEEN],
    );
    await db.powersync.execute("UPDATE todo SET deleted_at = NULL, title = 'Lab check' WHERE id = ?", [CALL]);
    // This device's changes still wait: the server hasn't answered, and nothing is said.
    await db.powersync.execute("DELETE FROM ps_crud WHERE id < (SELECT max(id) FROM ps_crud)");
    await db.powersync.execute("UPDATE todo SET title = 'Lab check in 2 weeks' WHERE id = ?", [CALL]);
    expect(kept).toEqual([]);
    await db.powersync.writeTransaction(async (tx) => {
      await tx.execute("UPDATE todo SET due_on = NULL WHERE id = ?", [CALL]);
      await tx.execute("DELETE FROM ps_crud");
    });
    await expect.poll(() => kept).toMatchObject([{ others: ["Lab check in 2 weeks"] }]);
    stop();
  });

  test("with the paper not kept, all are saved and none is linked to one", async () => {
    const { db } = await device();
    const result = await savePaper(
      db,
      GROUP,
      finds({ entry: null, links: [], about: [], events: [], todoLinks: [] }),
    );
    if (!result.ok) throw new Error(result.error);
    const after = await now(db);
    expect([after.visits, after.booked]).toEqual([[], []]);
    expect(after.conditions).toContainEqual({ name: "Kidney infection" });
    expect(after.todos).toContainEqual({ title: "Lab check in 2 weeks" });
  });

  test("a stay still to come is refused on its row, and nothing at all is written", async () => {
    const { db } = await device();
    const ahead = finds();
    const periods = [
      { row: 7, content: { type: "hospital" as const, startedAt: "2028-01-01T00:00:00.000Z" } },
    ];
    expect(await savePaper(db, GROUP, { ...ahead, finds: { ...ahead.finds, periods } })).toMatchObject({
      ok: false,
      row: 7,
    });
    expect(await queued(db)).toEqual([]);
  });
});

describe("a paper that isn't kept", () => {
  test("leaves no entry, link or file, saves what is ticked, and Undo takes exactly that back", async () => {
    const { db } = await device();
    const before = await rows(db);
    const papers = () =>
      db.powersync.getAll("SELECT id FROM timeline_entry WHERE kind = 'paperwork' AND deleted_at IS NULL");
    const had = await papers();
    const file = new File([await drawnJpeg(64, 64)], "page.jpg", { type: "image/jpeg" });
    const result = await savePaper(db, GROUP, people({ entry: null, links: [], about: [] }), [
      { id: "page", file },
    ]);
    if (!result.ok) throw new Error(result.error);
    expect(result).toMatchObject({ entry: null, links: [], about: [], events: [], files: [] });
    expect(result.medications).toHaveLength(2);
    expect(result.doses).toHaveLength(3);
    expect(result.contacts.ids).toEqual([NEW_CONTACT]);
    expect(await papers()).toEqual(had);
    expect(await waiting(TEST_USER.id)).toEqual([]);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true, text: null });
    expect(await rows(db)).toEqual(before);
  });
});

describe("savePaper", () => {
  test("writes the whole plan as one transaction, each row after the ones it names", async () => {
    const { db } = await device();
    const result = await saved(db);
    const ops = await queued(db);
    expect(new Set(ops.map((op) => op.tx)).size).toBe(1);

    const tag = result.tag!.id;
    const [furosemide, cefazolin] = result.medications;
    const inOrder = [
      furosemide!.id,
      furosemide!.entry!,
      cefazolin!.id,
      LISINOPRIL.id,
      ACETAMINOPHEN.id,
      result.entry,
      ...result.doses.map(({ id }) => id),
      tag,
      ...result.doses.flatMap(({ tags }) => tags),
      recordTagId(tag, cefazolin!.id),
      ...result.links,
    ];
    const places = inOrder.map((id) => ops.findIndex((op) => op.id === id));
    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(result.doses).toHaveLength(3);
    expect(result.links).toHaveLength(5);
    // The tag is on every dose and on the hospital's medication alone.
    expect(ops.filter((op) => op.table === "record_tag")).toHaveLength(4);
    expect(await medication(db, LISINOPRIL.id)).toMatchObject({ status: "discontinued" });
    expect(await medication(db, ACETAMINOPHEN.id)).toMatchObject({ strength: "650 mg" });
  });

  test("a refusal late in the plan leaves no row at all, and names its row", async () => {
    const { db } = await device();
    const before = await rows(db);
    const gone = "00000000-0000-4000-8000-00000000d05e";
    const result = await savePaper(db, GROUP, {
      ...plan(),
      doses: [...plan().doses, given(GIVEN, { id: gone }, "2027-06-06T16:00:00.000Z")],
    });
    expect(result).toMatchObject({ ok: false, row: GIVEN });
    expect(await rows(db)).toEqual(before);
    expect(await queued(db)).toEqual([]);
  });

  test("a dose still to come is refused on its row, with nothing written", async () => {
    const { db } = await device();
    const doses = [given(GIVEN, { id: METFORMIN.id }, "2099-06-06T16:00:00.000Z")];
    expect(await savePaper(db, GROUP, plan({ doses }))).toMatchObject({ ok: false, row: GIVEN });
    expect(await queued(db)).toEqual([]);
  });

  test("a medication changed since its row was judged stops the save on that row", async () => {
    const { db } = await device();
    // Another caregiver's edit, as a sync brings it in after the paper was read.
    await db.powersync.execute(
      "UPDATE medication SET ingredients = json_set(ingredients, '$.lines[0].strength', '20 mg') WHERE id = ?",
      [LISINOPRIL.id],
    );
    const [before, queue] = [await rows(db), await queued(db)];
    expect(await savePaper(db, GROUP, plan())).toMatchObject({ ok: false, row: STOP });
    expect(await rows(db)).toEqual(before);
    expect(await queued(db)).toEqual(queue);
  });

  test("two rows that change one medication are refused as that, on the second, with nothing written", async () => {
    const { db } = await device();
    const before = await rows(db);
    const [, change] = plan().changes;
    const twice = plan({ changes: [change!, { ...change!, row: 9, patch: { strength: "325 mg" } }] });
    expect(await savePaper(db, GROUP, twice)).toMatchObject({
      ok: false,
      row: 9,
      error: expect.stringContaining("Two rows") as string,
    });
    expect(await rows(db)).toEqual(before);
  });

  test("a paper dated before the medication's start day still stops it, on a day unknown", async () => {
    const { db } = await device();
    // Added to the group the day after the paper's date, as one typed in before its paper was scanned is.
    await db.powersync.execute("UPDATE medication SET started_on = '2027-06-08' WHERE id = ?", [
      LISINOPRIL.id,
    ]);
    const [stop] = plan().changes;
    const saved = await savePaper(
      db,
      GROUP,
      plan({ medications: [], changes: [stop!], doses: [], tag: null, links: [{ id: LISINOPRIL.id }] }),
    );
    expect(saved.ok).toBe(true);
    const [row] = await db.powersync.getAll<{ status: string; stopped_on: string | null }>(
      "SELECT status, stopped_on FROM medication WHERE id = ?",
      [LISINOPRIL.id],
    );
    expect(row).toEqual({ status: "discontinued", stopped_on: null });
  });

  test("who may log but not write saves the paper alone", async () => {
    const { db } = await device("easy_helper");
    expect((await savePaper(db, GROUP, plan())).ok).toBe(false);
    expect(await queued(db)).toEqual([]);

    const alone = planPaper([], {
      canWrite: false,
      passes: [],
      paper: { title: ENTRY.title, day: DAY, time: "14:30", summary: null },
      timeZone: ZONE,
      given: {},
      tags: [],
      hospitalTag: { name: "In hospital", names: ["In hospital"] },
      lastDoseNote: "Last dose before home",
    });
    const result = await saved(db, alone);
    expect(await queued(db)).toMatchObject([{ table: "timeline_entry", op: "PUT", id: result.entry }]);
    const [entry] = await db.powersync.getAll<{ kind: string; all_day: number; occurred_at: string }>(
      "SELECT kind, all_day, occurred_at FROM timeline_entry WHERE id = ?",
      [result.entry],
    );
    expect(entry).toMatchObject({ kind: "paperwork", all_day: 0 });
    expect(new Date(entry?.occurred_at ?? 0).toISOString()).toBe("2027-06-07T19:30:00.000Z");

    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true, text: null });
    expect(
      await db.powersync.getAll(
        "SELECT id FROM timeline_entry WHERE kind = 'paperwork' AND deleted_at IS NULL",
      ),
    ).toEqual([]);
  });
});

describe("a dose logged while the paper's check stood open", () => {
  const logged = (db: Db, at: string, medicationId = METFORMIN.id) =>
    db.powersync.execute(
      `INSERT INTO timeline_entry (id, group_id, kind, occurred_at, time_zone, details)
       VALUES (uuid(), ?, 'dose', ?, ?, json_object('medicationId', ?, 'status', 'given'))`,
      [GROUP, at, ZONE, medicationId],
    );

  test("is not logged again by the save, and the paper's other doses are", async () => {
    const { db } = await device();
    // The same minute, a few seconds on.
    await logged(db, "2027-06-06T14:00:20.000Z");
    const result = await saved(db);
    expect(result.doses).toHaveLength(2);
    expect(result.doses.flatMap(({ tags }) => tags)).toHaveLength(2);
    const onMetformin = await db.powersync.getAll(
      `SELECT id FROM timeline_entry WHERE kind = 'dose' AND deleted_at IS NULL
         AND json_extract(details, '$.medicationId') = ? AND substr(occurred_at, 1, 10) = '2027-06-06'
         AND substr(occurred_at, 12, 5) = '14:00'`,
      [METFORMIN.id],
    );
    expect(onMetformin).toHaveLength(1);
  });

  test("leaves no tag behind where it was the only one", async () => {
    const { db } = await device();
    await logged(db, "2027-06-06T14:00:00.000Z");
    const result = await saved(
      db,
      plan({ medications: [], changes: [], links: [], doses: [plan().doses[1]!] }),
    );
    expect(result.doses).toEqual([]);
    expect(await db.powersync.getAll("SELECT id FROM tag WHERE name = 'In hospital'")).toEqual([]);
  });
});

describe("a paper stored before its files, by its title", () => {
  const titled = async (db: Db) => {
    const { entry } = await saved(
      db,
      plan({
        entry: { ...ENTRY, title: "St. Nowhere", day: "2027-06-08", summary: null },
        medications: [],
        changes: [],
        doses: [],
        tag: null,
        links: [{ id: LISINOPRIL.id }],
      }),
    );
    return entry;
  };
  const paperRows = (db: Db) =>
    db.powersync.getAll<{ id: string; title: string; details: string | null; day: string }>(
      `SELECT id, title, details, substr(occurred_at, 1, 10) AS day FROM timeline_entry
       WHERE kind = 'paperwork' AND deleted_at IS NULL`,
    );

  test("is the one the save writes on, and Undo gives it back as it was, a link made by hand too", async () => {
    const { db } = await device();
    const id = await titled(db);
    const before = await rows(db);
    const result = await savePaper(db, GROUP, plan(), [], { onto: id });
    if (!result.ok) throw new Error(result.error);
    expect(result.entry).toBe(id);
    expect(await paperRows(db)).toMatchObject([{ id, title: ENTRY.title, day: DAY }]);
    // Lisinopril was linked already.
    expect(result.links).toHaveLength(plan().links.length - 1);

    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true, text: null });
    expect(await rows(db)).toEqual(before);
    expect(await paperRows(db)).toMatchObject([{ id, title: "St. Nowhere", day: "2027-06-08" }]);
  });

  test("a title changed since the save stays at its Undo; the rest goes back", async () => {
    const { db } = await device();
    const id = await titled(db);
    const result = await savePaper(db, GROUP, plan(), [], { onto: id });
    if (!result.ok) throw new Error(result.error);
    await db.powersync.execute("UPDATE timeline_entry SET title = 'Renamed' WHERE id = ?", [id]);
    expect((await undoPaper(db, GROUP, result)).ok).toBe(true);
    expect(await paperRows(db)).toMatchObject([{ id, title: "Renamed", day: "2027-06-08", details: null }]);
  });

  test("a title that lands while the save is on its way is the one Undo gives back", async () => {
    const { db } = await device();
    const id = await titled(db);
    const only = plan({ medications: [], changes: [], links: [], doses: [], tag: null });
    lands(db, 1, "UPDATE timeline_entry SET title = 'Renamed' WHERE id = ?", [id]);
    const result = await savePaper(db, GROUP, only, [], { onto: id });
    if (!result.ok) throw new Error(result.error);
    expect(await paperRows(db)).toMatchObject([{ id, title: ENTRY.title }]);
    expect((await undoPaper(db, GROUP, result)).ok).toBe(true);
    expect(await paperRows(db)).toMatchObject([{ id, title: "Renamed", day: "2027-06-08" }]);
  });

  test("a title that lands while the Undo is on its way stays", async () => {
    const { db } = await device();
    const id = await titled(db);
    const only = plan({ medications: [], changes: [], links: [], doses: [], tag: null });
    const result = await savePaper(db, GROUP, only, [], { onto: id });
    if (!result.ok) throw new Error(result.error);
    lands(db, 1, "UPDATE timeline_entry SET title = 'Renamed' WHERE id = ?", [id]);
    expect((await undoPaper(db, GROUP, result)).ok).toBe(true);
    expect(await paperRows(db)).toMatchObject([{ id, title: "Renamed", day: "2027-06-08" }]);
  });

  test("a day set since the save stays all day at its Undo, never at the old day's hour", async () => {
    const { db } = await device();
    const id = await titled(db);
    await db.powersync.execute(
      "UPDATE timeline_entry SET all_day = 0, occurred_at = '2027-06-08T15:30:00.000Z' WHERE id = ?",
      [id],
    );
    const result = await savePaper(db, GROUP, plan(), [], { onto: id });
    if (!result.ok) throw new Error(result.error);
    await db.powersync.execute(
      "UPDATE timeline_entry SET occurred_at = '2027-06-11T05:00:00.000Z' WHERE id = ?",
      [id],
    );
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true });
    const all = await db.powersync.getAll("SELECT all_day FROM timeline_entry WHERE id = ?", [id]);
    expect(all).toEqual([{ all_day: 1 }]);
    expect(await paperRows(db)).toMatchObject([{ day: "2027-06-11", title: "St. Nowhere" }]);
  });

  test("one never stored, or deleted meanwhile, is saved as a new paper", async () => {
    const { db } = await device();
    const id = await titled(db);
    await db.powersync.execute("UPDATE timeline_entry SET deleted_at = '2027-06-09' WHERE id = ?", [id]);
    const result = await savePaper(db, GROUP, plan(), [], { onto: id });
    expect(result).toMatchObject({ ok: true, onto: null });
    const now = await paperRows(db);
    expect(now).toHaveLength(1);
    expect(now[0]?.id).not.toBe(id);
  });
});

describe("undoPaper", () => {
  test("keeps a new medication another live paper names since, and lets it go once that paper is gone", async () => {
    const { db } = await device();
    const only = { changes: [], doses: [], tag: null };
    const first = await saved(
      db,
      plan({ ...only, medications: [plan().medications[0]!], links: [{ row: FUROSEMIDE }] }),
    );
    const { id } = first.medications[0]!;
    const second = await saved(db, plan({ ...only, medications: [], links: [{ id }] }));
    expect(await undoPaper(db, GROUP, first)).toMatchObject({
      ok: true,
      stays: { medications: ["Furosemide"] },
    });
    expect(await medication(db, id)).toMatchObject({ strength: "20 mg", status: "current" });

    const third = await saved(
      db,
      plan({ ...only, medications: [plan().medications[1]!], links: [{ row: CEFAZOLIN }] }),
    );
    const later = await saved(
      db,
      plan({ ...only, medications: [], links: [{ id: third.medications[0]!.id }] }),
    );
    // Its entry deleted, whatever link is left names no live paper.
    await db.powersync.execute("UPDATE timeline_entry SET deleted_at = '2027-06-09' WHERE id = ?", [
      later.entry,
    ]);
    expect(await undoPaper(db, GROUP, third)).toMatchObject({ ok: true, stays: { medications: [] } });
    expect(second.links).toHaveLength(1);
  });

  test("puts the group back as it was, the tag it made last", async () => {
    const { db } = await device();
    const before = await rows(db);
    const result = await saved(db);
    expect(await rows(db)).not.toEqual(before);
    const savedOps = (await queued(db)).length;

    expect(await undoPaper(db, GROUP, result)).toEqual({
      ok: true,
      stays: { medications: [], contacts: [], medTimes: [], tags: [], others: [] },
      text: null,
    });
    expect(await rows(db)).toEqual(before);

    // What lets the server let go too: the hospital medication's delete names its own tag link, and the
    // tag's delete comes after everything that used it.
    const undo = (await queued(db)).slice(savedOps);
    const cefazolin = result.medications[1]!.id;
    expect(undo.find((op) => op.table === "medication" && op.id === cefazolin)?.metadata).toBe(
      medicationUndoAddMetadata({ tagIds: [result.tag!.id], conditionIds: [] }),
    );
    expect(undo.at(-1)).toMatchObject({
      table: "tag",
      op: "DELETE",
      id: result.tag!.id,
      metadata: TAG_UNDO_ADD_METADATA,
    });
    // A dose or a paper the server keeps, somebody having changed it, keeps its tag and links: named, not deleted.
    for (const { id, tags } of result.doses)
      expect(undo.find((op) => op.id === id)?.metadata).toBe(recordUndoAddMetadata(tags));
    expect(undo.filter((op) => op.table === "record_tag")).toEqual([]);
    const cut = undo.filter((op) => op.table === "timeline_entry_medication").map((op) => op.id);
    expect(cut).toHaveLength(result.medications.length);
    expect(undo.find((op) => op.id === result.entry)?.metadata).toBe(
      recordUndoAddMetadata(result.links.filter((id) => !cut.includes(id))),
    );
  });

  test("a strength it changed comes back with what its amounts are for", async () => {
    const { db } = await device();
    // The text made from it is longer than a typed strength may be.
    const long = `500 mg ${"x".repeat(50)}`;
    const ingredients = { per: "5 mL of the made-up syrup", lines: [{ strength: long }] };
    await db.powersync.execute("UPDATE medication SET ingredients = ? WHERE id = ?", [
      JSON.stringify(ingredients),
      ACETAMINOPHEN.id,
    ]);
    const { changes } = plan();
    const result = await saved(
      db,
      plan({
        changes: changes.map((one) =>
          one.id === ACETAMINOPHEN.id
            ? { ...one, judged: { ...one.judged, strength: `${long}/${ingredients.per}` } }
            : one,
        ),
      }),
    );
    expect(await undoPaper(db, GROUP, result)).toMatchObject({ ok: true, text: null });
    const [now] = await db.powersync.getAll<{ ingredients: string }>(
      "SELECT ingredients FROM medication WHERE id = ?",
      [ACETAMINOPHEN.id],
    );
    expect(parseIngredients(now?.ingredients)).toEqual(ingredients);
  });

  test("leaves a medication somebody changed since, and says so", async () => {
    const { db } = await device();
    const result = await saved(db);
    // Another caregiver's edit of the strength this save wrote, synced down since.
    await db.powersync.execute(
      "UPDATE medication SET ingredients = json_set(ingredients, '$.lines[0].strength', '325 mg') WHERE id = ?",
      [ACETAMINOPHEN.id],
    );

    const undone = await undoPaper(db, GROUP, result);
    expect(undone).toMatchObject({ ok: true, stays: { medications: ["Acetaminophen"] } });
    expect(undone.ok && undone.text).toContain("Acetaminophen");
    expect(await medication(db, ACETAMINOPHEN.id)).toMatchObject({ strength: "325 mg" });
    // The stop nobody touched is still put back.
    expect(await medication(db, LISINOPRIL.id)).toMatchObject({ status: "current" });
  });

  test("leaves a stop's reason somebody gave since, and says so", async () => {
    const { db } = await device();
    const result = await saved(db);
    // Putting the status back would clear it.
    await db.powersync.execute("UPDATE medication SET stop_note = 'Made them dizzy' WHERE id = ?", [
      LISINOPRIL.id,
    ]);
    expect(await undoPaper(db, GROUP, result)).toMatchObject({
      ok: true,
      stays: { medications: ["Lisinopril"] },
    });
    expect(await medication(db, LISINOPRIL.id)).toMatchObject({ status: "discontinued" });
    expect(
      await db.powersync.getAll("SELECT stop_note FROM medication WHERE id = ?", [LISINOPRIL.id]),
    ).toEqual([{ stop_note: "Made them dizzy" }]);
  });

  test("leaves a change that lands while the Undo is on its way", async () => {
    const { db } = await device();
    const result = await saved(db);
    lands(
      db,
      4,
      "UPDATE medication SET ingredients = json_set(ingredients, '$.lines[0].strength', '325 mg') WHERE id = ?",
      [ACETAMINOPHEN.id],
    );
    expect(await undoPaper(db, GROUP, result)).toMatchObject({
      ok: true,
      stays: { medications: ["Acetaminophen"] },
    });
    expect(await medication(db, ACETAMINOPHEN.id)).toMatchObject({ strength: "325 mg" });
  });

  test("keeps a tag the group already had", async () => {
    const { db } = await device();
    const first = await saved(
      db,
      plan({ medications: [], changes: [], links: [], doses: [plan().doses[1]!] }),
    );
    const tag = first.tag!.id;
    const second = await saved(db, {
      ...plan({ medications: [], changes: [], links: [] }),
      doses: [given(GIVEN, { id: METFORMIN.id }, "2027-06-06T20:00:00.000Z")],
      tag: { id: tag },
    });
    expect(second.tag).toEqual({ id: tag, made: false });
    expect((await undoPaper(db, GROUP, second)).ok).toBe(true);
    expect(await db.powersync.getAll("SELECT id FROM tag WHERE id = ?", [tag])).toHaveLength(1);
  });
});

describe("an Undo after somebody changed what the paper's save wrote", () => {
  test("a dose changed since stays with its tag, and is said; the others go", async () => {
    const { db } = await device();
    const result = await saved(db);
    const [, dose] = result.doses;
    await db.powersync.execute(
      "UPDATE timeline_entry SET details = json_set(details, '$.note', 'Took it late') WHERE id = ?",
      [dose!.id],
    );
    expect(await undoPaper(db, GROUP, result)).toMatchObject({
      stays: { others: ["Dose of Metformin"], tags: ["In hospital"] },
    });
    const now = await rows(db);
    const live = now.entries.map((one) => (one as { id: string }).id);
    expect(result.doses.map(({ id }) => live.includes(id))).toEqual([false, true, false]);
    expect(now.tagLinks).toEqual(expect.arrayContaining(dose!.tags.map((id) => ({ id }))));
    expect(live).not.toContain(result.entry);
  });

  test("a paper changed since stays, linked to what the group had; what the save added goes", async () => {
    const { db } = await device();
    const result = await saved(db);
    await db.powersync.execute(
      `UPDATE timeline_entry SET details = '{"summary":"Home on two pills."}' WHERE id = ?`,
      [result.entry],
    );
    expect(await undoPaper(db, GROUP, result)).toMatchObject({
      stays: { medications: [], others: ["Discharge papers"] },
    });
    const linked = await db.powersync.getAll<{ medication_id: string }>(
      "SELECT medication_id FROM timeline_entry_medication WHERE entry_id = ?",
      [result.entry],
    );
    expect(linked.map((one) => one.medication_id).sort()).toEqual(
      [LISINOPRIL.id, ACETAMINOPHEN.id, METFORMIN.id].sort(),
    );
  });
});

describe("a paper saved with no connection", () => {
  let online = true;
  const pdf = (name: string) =>
    new File([new TextEncoder().encode("%PDF-1.4\n%a made-up page\n")], name, { type: "application/pdf" });
  beforeEach(async () => {
    online = false;
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
    await forgetDeviceFiles();
  });
  afterEach(async () => {
    delete (navigator as { onLine?: boolean }).onLine;
    await forgetDeviceFiles();
  });

  test("keeps its files to upload, sends its rows in the saved order, and its Undo leaves them to the server's answer", async () => {
    const { db } = await device();
    const pages = ["page-1.pdf", "page-2.pdf"].map((name) => ({ id: name, file: pdf(name) }));
    const result = await savePaper(db, GROUP, plan(), pages);
    if (!result.ok) throw new Error(result.error);
    expect(result.files).toHaveLength(2);
    const waits = await waiting(TEST_USER.id);
    expect(waits.map((file) => file.id)).toEqual(result.files);
    expect(waits.map((file) => file.target)).toEqual([{ entryId: result.entry }, { entryId: result.entry }]);

    const local = (await queued(db)).map((op) => `${op.op} ${op.table} ${op.id}`);
    const sent: string[] = [];
    for (let batch = 0; batch < 5 && (await queued(db)).length; batch++)
      await uploadQueued(db.powersync, ({ ops }) => {
        sent.push(...ops.map((op) => `${op.op} ${op.table} ${op.id}`));
        return Promise.resolve({ results: ops.map(({ id }) => ({ id, status: "applied" as const })) });
      });
    expect(sent).toEqual(local);
    expect(await queued(db)).toEqual([]);

    expect((await undoPaper(db, GROUP, result)).ok).toBe(true);
    // The server may keep a paper somebody changed: its files are still here for it.
    expect((await waiting(TEST_USER.id)).map(({ id, undone }) => ({ id, undone }))).toEqual(
      result.files.map((id) => ({ id, undone: true })),
    );
  });

  test("a paper somebody changed keeps its files at an Undo", async () => {
    const { db } = await device();
    const result = await savePaper(db, GROUP, plan(), [{ id: "1", file: pdf("page-1.pdf") }]);
    if (!result.ok) throw new Error(result.error);
    await db.powersync.execute("UPDATE timeline_entry SET title = 'From the ward' WHERE id = ?", [
      result.entry,
    ]);
    expect((await undoPaper(db, GROUP, result)).ok).toBe(true);
    expect((await waiting(TEST_USER.id)).map((file) => file.id)).toEqual(result.files);
  });

  test("signing out while its files are stored leaves none of them on the device", async () => {
    const { db } = await device();
    const pages = ["page-1.pdf", "page-2.pdf", "page-3.pdf"].map(pdf);
    const { entry } = await saved(db);
    let stored = 0;
    let wiped: Promise<unknown> = Promise.resolve();
    const storing = storePaperFiles(db, {
      groupId: GROUP,
      entryId: entry,
      // The person signs out as the second file is taken up.
      files: pages.map((file, at) =>
        at === 1
          ? new Proxy(file, {
              get: (target, key) => {
                if (key === "name" && !stored++) wiped = forgetDeviceFiles();
                const value: unknown = Reflect.get(target, key, target);
                return typeof value === "function" ? (value.bind(target) as unknown) : value;
              },
            })
          : file,
      ),
    });
    await storing;
    await wiped;
    expect(stored).toBeGreaterThan(0);
    expect(await waiting(TEST_USER.id)).toEqual([]);
  });
});
