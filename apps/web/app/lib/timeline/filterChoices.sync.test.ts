import type { FilterState } from "~/components/ui/filterModel";
import type { ChoiceRow } from "./filterChoices.sync";

import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { availableChoicesQuery, availableFromRow } from "./filterChoices.sync";
import { filteredCountQuery } from "./timeline.sync";
import { choicesCondition } from "./timelineFilterQuery.sync";
import {
  INVOLVED_SECTION,
  KIND_SECTION,
  LOGGED_BY_SECTION,
  nameChoiceId,
  queryChoices,
  SYMPTOM_SECTION,
  TAG_SECTION,
  VITAL_SECTION,
} from "./timelineFilterSet";
import { TIMELINE_KINDS } from "./timelineFilters";

const GROUP = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b0001";
const ANA = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b00a1";
const BEN = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b00b2";
const TAG_A = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b0ea1";
const TAG_B = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b0eb2";
const NAUSEA = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b05a1";
const COUGH = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b05b2";
const NOW = new Date("2026-11-18T18:00:00.000Z");

const state = (chosen: FilterState["chosen"]): FilterState => ({ chosen });

// The queries run on SQLite over fictional rows, through the timeline's own
// filters (`queryChoices`, `choicesCondition`, `filteredCountQuery`'s `from`).
describe("availableChoicesQuery (each section's choices with entries)", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE timeline_entry (id TEXT, group_id TEXT, kind TEXT, created_by TEXT, deleted_at TEXT,
             occurred_at TEXT, ends_at TEXT, all_day INTEGER, details TEXT, symptom_type_id TEXT);
           CREATE TABLE timeline_entry_member (id TEXT, group_id TEXT, entry_id TEXT, role TEXT, user_id TEXT, name TEXT, contact_id TEXT);
           CREATE TABLE provider (id TEXT, group_id TEXT, member_user_id TEXT, deleted_at TEXT);
           CREATE TABLE care_group_member (group_id TEXT, user_id TEXT);
           CREATE TABLE record_tag (entry_id TEXT, tag_id TEXT, group_id TEXT);`);
  const entry = (
    id: string,
    kind: string,
    by: string,
    details: unknown = null,
    symptom: string | null = null,
  ) =>
    db
      .prepare(
        "INSERT INTO timeline_entry VALUES (?, ?, ?, ?, NULL, '2026-11-10T09:00:00.000000Z', NULL, 0, ?, ?)",
      )
      .run(id, GROUP, kind, by, details ? JSON.stringify(details) : null, symptom);
  const role = (
    entryId: string,
    name: string,
    person: { userId: string } | { contactId: string } | { name: string },
  ) =>
    db
      .prepare("INSERT INTO timeline_entry_member VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(
        `${entryId}-${name}`,
        GROUP,
        entryId,
        name,
        "userId" in person ? person.userId : null,
        "name" in person ? person.name : null,
        "contactId" in person ? person.contactId : null,
      );
  const tag = (entryId: string, tagId: string) =>
    db.prepare("INSERT INTO record_tag VALUES (?, ?, ?)").run(entryId, tagId, GROUP);
  const readings = (type: string) => ({ readings: [{ type, value: 1 }] });

  entry("note-ana", "note", ANA);
  role("note-ana", "with", { userId: BEN });
  tag("note-ana", TAG_A);
  entry("pulse-ana", "vital", ANA, readings("heartRate"));
  entry("weight-ben", "vital", BEN, readings("weight"));
  tag("weight-ben", TAG_B);
  entry("nausea-ben", "symptom", BEN, null, NAUSEA);
  entry("cough-ana", "symptom", ANA, null, COUGH);
  entry("event-ben", "event", BEN);
  role("event-ben", "going", { name: " Aunt Rosa" });
  role("event-ben", "driver", { name: "ÓLAFUR\t" });
  tag("event-ben", TAG_B);
  entry("drink-ben", "nutrition", BEN, { item: "drink", volume: 240 });

  // Kind offers Nutrition, Lab results and Paperwork only while an entry under the other sections' choices is one.
  const KINDS = [...TIMELINE_KINDS].filter((kind) => kind !== "paperwork").sort();
  const ALWAYS = KINDS.filter((kind) => kind !== "nutrition" && kind !== "labResults");

  const available = (s: FilterState) => {
    const query = availableChoicesQuery(
      s,
      (t) =>
        filteredCountQuery(
          GROUP,
          { kind: null, author: null, narrow: choicesCondition(queryChoices(t, NOW)) },
          NOW,
        ).from,
    )!;
    const row = db.prepare(query.sql).get(...(query.params as string[])) as ChoiceRow;
    return Object.fromEntries(
      Object.entries(availableFromRow(row)).map(([section, ids]) => [section, [...ids].sort()]),
    );
  };

  it("Logged by on: every logger stays offered, the other sections only under it", () => {
    expect(available(state({ [LOGGED_BY_SECTION]: [ANA] }))).toEqual({
      [KIND_SECTION]: ALWAYS,
      [LOGGED_BY_SECTION]: [ANA, BEN],
      // Ben is With on Ana's note; Ana measured her own pulse.
      [INVOLVED_SECTION]: [ANA, BEN],
      [TAG_SECTION]: [TAG_A],
      [VITAL_SECTION]: ["heartRate"],
      [SYMPTOM_SECTION]: [COUGH],
    });
  });

  it("a tag on: every tag in use stays offered, people only from its entries, typed names folded", () => {
    expect(available(state({ [TAG_SECTION]: [TAG_B] }))).toEqual({
      [KIND_SECTION]: ALWAYS,
      [LOGGED_BY_SECTION]: [BEN],
      // As the sheet's ids (`nameChoiceId`): a non-ASCII capital folded, a tab trimmed.
      [INVOLVED_SECTION]: [BEN, nameChoiceId(" Aunt Rosa"), nameChoiceId("ólafur")],
      [TAG_SECTION]: [TAG_A, TAG_B],
      [VITAL_SECTION]: ["weight"],
      [SYMPTOM_SECTION]: [],
    });
  });

  it("a vital type on: every vital type stays offered, Kind still narrows the rest", () => {
    expect(available(state({ [KIND_SECTION]: ["vital"], [VITAL_SECTION]: ["heartRate"] }))).toEqual({
      [KIND_SECTION]: KINDS.filter((kind) => kind !== "labResults"),
      [LOGGED_BY_SECTION]: [ANA],
      [INVOLVED_SECTION]: [ANA],
      [TAG_SECTION]: [],
      [VITAL_SECTION]: ["heartRate", "weight"],
      [SYMPTOM_SECTION]: [],
    });
  });
});
