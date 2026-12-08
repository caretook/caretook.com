import type { FilterSheetSection, FilterState } from "~/components/ui/filterModel";
import type { ChoiceRow } from "./filterChoices.sync";

import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { availableChoicesQuery, availableFromRow, keepAvailable } from "./filterChoices.sync";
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
  WHEN_SECTION,
} from "./timelineFilterSet";

const GROUP = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b0001";
const ANA = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b00a1";
const BEN = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b00b2";
const CAL = "5e1d0c2a-7b3f-4a6e-9c11-2d4f6a8b00c3";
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
           CREATE TABLE timeline_entry_member (id TEXT, group_id TEXT, entry_id TEXT, role TEXT, user_id TEXT, name TEXT);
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
  const role = (entryId: string, name: string, person: { userId: string } | { name: string }) =>
    db
      .prepare("INSERT INTO timeline_entry_member VALUES (?, ?, ?, ?, ?, ?)")
      .run(
        `${entryId}-${name}`,
        GROUP,
        entryId,
        name,
        "userId" in person ? person.userId : null,
        "name" in person ? person.name : null,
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
      [LOGGED_BY_SECTION]: [ANA],
      [INVOLVED_SECTION]: [ANA],
      [TAG_SECTION]: [],
      [VITAL_SECTION]: ["heartRate", "weight"],
      [SYMPTOM_SECTION]: [],
    });
  });
});

describe("keepAvailable (the sheet's sections without empty choices)", () => {
  const opt = (id: string) => ({ id, label: id });
  const SECTIONS: FilterSheetSection[] = [
    {
      id: KIND_SECTION,
      title: "Kind",
      pick: "any",
      options: [
        opt("note"),
        {
          ...opt("vital"),
          sub: { id: VITAL_SECTION, title: "Vital type", pick: "any", options: [opt("weight")] },
        },
      ],
    },
    { id: WHEN_SECTION, title: "When", pick: "one", options: [opt("7d"), opt("30d")] },
    { id: LOGGED_BY_SECTION, title: "Logged by", pick: "any", people: true, options: [opt(ANA), opt(CAL)] },
    { id: TAG_SECTION, title: "Tag", pick: "any", options: [opt(TAG_A), opt(TAG_B)] },
  ];
  const none = new Set<string>();
  const available = {
    [LOGGED_BY_SECTION]: new Set([ANA]),
    [TAG_SECTION]: new Set([TAG_A]),
    [VITAL_SECTION]: none,
  };
  const ids = (sections: FilterSheetSection[]) =>
    Object.fromEntries(
      sections.map((s) => [
        s.id,
        s.options.map((o) => (o.sub ? `${o.id}>${o.sub.options.map((x) => x.id).join(",")}` : o.id)),
      ]),
    );

  it("drops a person, tag or type with no entries, and a section left empty", () => {
    expect(ids(keepAvailable(SECTIONS, { ...available, [TAG_SECTION]: none }, state({})))).toEqual({
      [KIND_SECTION]: ["note", "vital"],
      [WHEN_SECTION]: ["7d", "30d"],
      [LOGGED_BY_SECTION]: [ANA],
    });
  });

  it("keeps a choice that is on, with no entries", () => {
    const on = state({ [LOGGED_BY_SECTION]: [CAL], [TAG_SECTION]: [TAG_B], [VITAL_SECTION]: ["weight"] });
    expect(ids(keepAvailable(SECTIONS, available, on))).toEqual({
      [KIND_SECTION]: ["note", "vital>weight"],
      [WHEN_SECTION]: ["7d", "30d"],
      [LOGGED_BY_SECTION]: [ANA, CAL],
      [TAG_SECTION]: [TAG_A, TAG_B],
    });
  });

  it("drops nothing before the answer, and never touches Kind or When", () => {
    expect(keepAvailable(SECTIONS, null, state({}))).toEqual(SECTIONS);
    const odd = { ...available, [KIND_SECTION]: none, [WHEN_SECTION]: none } as typeof available;
    const kept = keepAvailable(SECTIONS, odd, state({}));
    expect(kept.slice(0, 2)).toEqual([{ ...SECTIONS[0], options: [opt("note"), opt("vital")] }, SECTIONS[1]]);
  });
});
