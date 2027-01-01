import type { PrintedSheetSave } from "./printedSheets.sync";

import { printedSheetCreateZSchema } from "@caretook/data/schema";
import { describe, expect, test } from "vitest";
import { openDevice } from "../../../test/device";
import { fx, TEST_GROUP, TEST_USER } from "../../../test/fixtures";
import { parseJson } from "../core/json";
import { readRows } from "../timeline/timeline.sync";
import { savePrintedSheets } from "./printedSheets.sync";

// Saving what a print showed, on the device: every page's record in one
// write, read back as it was given, and who may. All data is fictional.

const TODO = "4b7d2e90-6c1a-4e8f-9b35-1d0a7c3fe001";
const TIMELINE: PrintedSheetSave = {
  kind: "timeline",
  code: "7KQ4M2XP",
  layoutVersion: 2,
  shown: {
    locale: "en",
    people: [{ userId: TEST_USER.id, initials: "AA" }],
    symptoms: [{ typeId: null, name: "Dizziness", box: "square" }],
    vitals: [{ type: "temperature", unit: "f" }],
    sides: [{ side: "front", checkIns: [{ parts: ["when", "symptoms"] }], handoff: true, newTodos: 3 }],
  },
};
const TODOS: PrintedSheetSave = {
  kind: "todos",
  code: "M2XP7KQ4",
  layoutVersion: 1,
  shown: {
    locale: "en",
    people: [],
    sheets: [{ rows: [{ todoId: TODO, top: 330.5, height: 75.6 }], newTodosTop: 420 }],
  },
};

type Db = Awaited<ReturnType<typeof openDevice>>["db"];
type Row = {
  id: string;
  group_id: string;
  kind: string;
  code: string;
  layout_version: number;
  shown: string;
};
const saved = (db: Db) => readRows<Row>(db, { sql: "SELECT * FROM printed_sheet ORDER BY kind", params: [] });

describe("savePrintedSheets", () => {
  test.each(["owner", "viewer"] as const)("%s: one write saves each page as it was given", async (role) => {
    const { db } = await openDevice({ role, fixtures: [fx.note({ title: "Slept well" })] });
    expect(await savePrintedSheets(db, TEST_GROUP.id, [TIMELINE, TODOS])).toEqual({ ok: true });
    const rows = await saved(db);
    expect(
      rows.map((row) => ({
        kind: row.kind,
        code: row.code,
        layoutVersion: row.layout_version,
        shown: parseJson(row.shown),
      })),
    ).toEqual([TIMELINE, TODOS]);
    // What is queued is what the server takes.
    for (const { id, group_id, kind, code, layout_version, shown } of rows)
      expect(
        printedSheetCreateZSchema.safeParse({
          id,
          groupId: group_id,
          kind,
          code,
          layoutVersion: layout_version,
          shown: parseJson(shown),
        }).success,
      ).toBe(true);
    const writes = await db.powersync.getAll<{ tx_id: number }>("SELECT DISTINCT tx_id FROM ps_crud");
    expect(writes).toHaveLength(1);
  });

  test("one bad record saves none of them", async () => {
    const { db } = await openDevice({ fixtures: [] });
    expect((await savePrintedSheets(db, TEST_GROUP.id, [TIMELINE, { ...TODOS, code: "SHORT" }])).ok).toBe(
      false,
    );
    expect(await saved(db)).toEqual([]);
  });

  test("an easy role saves nothing", async () => {
    const { db } = await openDevice({ role: "easy_helper", fixtures: [] });
    expect((await savePrintedSheets(db, TEST_GROUP.id, [TIMELINE])).ok).toBe(false);
    expect(await saved(db)).toEqual([]);
  });
});
