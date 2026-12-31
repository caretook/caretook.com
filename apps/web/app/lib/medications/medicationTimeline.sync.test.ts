import { describe, expect, it } from "vitest";
import {
  doseChoicesQuery,
  timelineMedicationLookup,
  timelineMedicationsQuery,
  toDoseChoices,
  toEntryMedication,
} from "./medicationTimeline.sync";
import { entryWindow } from "../timeline/timeline.sync";

const one = (sql: string) => sql.replace(/\s+/g, " ").trim();

describe("timelineMedicationsQuery", () => {
  it("reads the medications named by the timeline's window, deleted ones too", () => {
    const filters = { kind: "dose" as const, author: null };
    const window = entryWindow("g1", filters, 30);
    const query = timelineMedicationsQuery("g1", filters, 30);
    expect(one(query.sql)).toContain(
      `(SELECT json_extract(details, '$.medicationId') AS medication_id ${one(window.sql)}) named`,
    );
    expect(query.sql).not.toContain("m.deleted_at IS NULL");
    expect(query.params).toEqual([...window.params, "g1"]);
  });

  it("tells a medication that isn't on the device from one the answer came too early for", () => {
    const row = { name: null, ingredients: null, type: null, deleted_at: null };
    const medicationOf = timelineMedicationLookup([
      { ...row, id: "m1", name: "Lisinopril", held: 1 },
      { ...row, id: "m2", held: 0 },
    ]);
    expect(medicationOf("m1")).toMatchObject({ name: "Lisinopril" });
    expect(medicationOf("m2")).toBeNull();
    expect(medicationOf("m3")).toBeUndefined();
  });

  it("maps a row, with a deleted medication's time in ISO", () => {
    expect(
      toEntryMedication({
        id: "m1",
        name: "Lisinopril",
        ingredients: '{"lines":[{"strength":"10 mg"}]}',
        type: "prescription",
        deleted_at: "2026-11-17T21:45:25.229000Z",
      }),
    ).toEqual({
      id: "m1",
      name: "Lisinopril",
      ingredients: { lines: [{ strength: "10 mg" }] },
      type: "prescription",
      deletedAt: "2026-11-17T21:45:25.229Z",
    });
  });
});

describe("doseChoicesQuery", () => {
  it("offers current, live medications, the most recently given first", () => {
    const { sql, params } = doseChoicesQuery("g1");
    expect(one(sql)).toContain("m.deleted_at IS NULL AND m.status = 'current'");
    expect(one(sql)).toContain("json_extract(e.details, '$.status') = 'given'");
    expect(one(sql)).toContain("ORDER BY g.last_given IS NULL, g.last_given DESC, m.name COLLATE NOCASE");
    // Each option's icon takes its type's color.
    expect(one(sql)).toContain("m.type, g.last_given FROM medication m");
    expect(params).toEqual(["g1", "g1"]);
  });

  it("reads each medication's last given dose in one pass over the doses, not one per medication", () => {
    const { sql } = doseChoicesQuery("g1");
    expect(one(sql)).toContain(
      "LEFT JOIN (SELECT json_extract(e.details, '$.medicationId') AS medication_id",
    );
    expect(one(sql)).toContain("GROUP BY medication_id ORDER BY medication_id) g ON g.medication_id = m.id");
    expect(sql).not.toContain("= m.id) AS last_given");
  });

  it("maps rows to choices", () => {
    expect(
      toDoseChoices([
        {
          id: "m1",
          name: "Metformin",
          ingredients: '{"lines":[{"strength":"500 mg"}]}',
          dose: "1 tablet",
          type: "otc",
          last_given: null,
        },
        { id: "m2", name: "Iron", ingredients: null, dose: null, type: null, last_given: null },
        {
          id: "m3",
          name: "Daytime Cold",
          ingredients: '{"lines":[{"name":"acetaminophen","strength":"325 mg"}]}',
          dose: "30 mL",
          type: "otc",
          last_given: null,
        },
      ]),
    ).toEqual([
      {
        id: "m1",
        name: "Metformin",
        ingredients: { lines: [{ strength: "500 mg" }] },
        dose: "1 tablet",
        type: "otc",
      },
      { id: "m2", name: "Iron", ingredients: null, dose: null, type: null },
      {
        id: "m3",
        name: "Daytime Cold",
        ingredients: { lines: [{ name: "acetaminophen", strength: "325 mg" }] },
        dose: "30 mL",
        type: "otc",
      },
    ]);
  });
});
