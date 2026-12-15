import type { TagItemRow } from "./tagItems.sync";

import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { TAG_TARGET_COLUMNS, TAG_TARGETS } from "@caretook/data/schema";
import { groupTagItems, TAG_TAB_ITEMS, tagItemsQuery } from "./tagItems.sync";

const tag = (id: string, name: string) => ({ id, name, name_key: name.toLowerCase() });

const row = (tag_id: string, id: string, type: TagItemRow["type"] = "entry") => ({ tag_id, id, type });

describe("groupTagItems", () => {
  const tags = [tag("t-walk", "Walks"), tag("t-appt", "Appointments"), tag("t-diet", "Diet")];

  it("lists every tag A to Z, an unused one with a total of 0", () => {
    const groups = groupTagItems(tags, [row("t-walk", "e-1")]);
    expect(groups.map((g) => g.tag.id)).toEqual(["t-appt", "t-diet", "t-walk"]);
    expect(groups.map((g) => g.total)).toEqual([0, 0, 1]);
    expect(groups[0]?.items).toEqual([]);
  });

  it("keeps each tag's items in the rows' order", () => {
    const groups = groupTagItems(tags, [
      row("t-diet", "e-2"),
      row("t-walk", "e-1"),
      row("t-diet", "p-1", "provider"),
      row("t-diet", "m-1", "medication"),
    ]);
    expect(groups.find((g) => g.tag.id === "t-diet")?.items).toEqual([
      { id: "e-2", type: "entry" },
      { id: "p-1", type: "provider" },
      { id: "m-1", type: "medication" },
    ]);
  });

  it("cuts each tag at the limit and keeps its full total", () => {
    const rows = ["a", "b", "c", "d"].map((id) => row("t-walk", id, "todo"));
    const [walks] = groupTagItems([tags[0]!], rows, { limit: 2 });
    expect(walks).toEqual({
      tag: tags[0],
      total: 4,
      items: [
        { id: "a", type: "todo" },
        { id: "b", type: "todo" },
      ],
    });
    const many = Array.from({ length: TAG_TAB_ITEMS + 2 }, (_, i) => row("t-walk", `e-${i}`));
    expect(groupTagItems([tags[0]!], many)[0]?.items).toHaveLength(TAG_TAB_ITEMS);
  });

  it("leaves out a link to a tag that isn't listed", () => {
    const groups = groupTagItems(tags, [row("t-gone", "e-1")]);
    expect(groups.every((g) => g.total === 0)).toBe(true);
  });
});

describe("tagItemsQuery", () => {
  it("names every taggable kind and reads live records only", () => {
    const { sql, params } = tagItemsQuery("g-1");
    for (const t of TAG_TARGETS) {
      expect(sql).toContain(`'${t}' AS type`);
      expect(sql).toContain(`l.${TAG_TARGET_COLUMNS[t]}`);
    }
    expect(sql.match(/r\.deleted_at IS NULL/g)).toHaveLength(TAG_TARGETS.length);
    expect(params).toEqual(TAG_TARGETS.map(() => "g-1"));
  });

  it("lists a group's links in search's tagged order: by kind, entries newest first, the rest A to Z", () => {
    const db = new DatabaseSync(":memory:");
    const columns = TAG_TARGETS.map((t) => `${TAG_TARGET_COLUMNS[t]} TEXT`).join(", ");
    db.exec(`
      CREATE TABLE record_tag (id TEXT, group_id TEXT, tag_id TEXT, ${columns});
      CREATE TABLE timeline_entry (id TEXT, group_id TEXT, occurred_at TEXT, deleted_at TEXT);
      CREATE TABLE provider (id TEXT, group_id TEXT, name TEXT, deleted_at TEXT);
      CREATE TABLE medication (id TEXT, group_id TEXT, name TEXT, deleted_at TEXT);
      CREATE TABLE todo (id TEXT, group_id TEXT, title TEXT, deleted_at TEXT);
      INSERT INTO timeline_entry VALUES
        ('e-old', 'g-1', '2026-11-01 09:00:00', NULL),
        ('e-new', 'g-1', '2026-11-20 09:00:00', NULL),
        ('e-gone', 'g-1', '2026-11-21 09:00:00', '2026-11-22');
      INSERT INTO provider VALUES ('p-z', 'g-1', 'Zephyr Clinic', NULL), ('p-a', 'g-1', 'avery Health', NULL);
      INSERT INTO medication VALUES ('m-1', 'g-1', 'Examplol', NULL);
      INSERT INTO todo VALUES ('td-1', 'g-2', 'Other group', NULL);
    `);
    const link = db.prepare(
      `INSERT INTO record_tag (id, group_id, tag_id, ${TAG_TARGET_COLUMNS.entry}, ${TAG_TARGET_COLUMNS.provider}, ${TAG_TARGET_COLUMNS.medication}, ${TAG_TARGET_COLUMNS.todo}) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    link.run("l-1", "g-1", "t-1", "e-old", null, null, null);
    link.run("l-2", "g-1", "t-1", "e-new", null, null, null);
    link.run("l-3", "g-1", "t-2", "e-gone", null, null, null);
    link.run("l-4", "g-1", "t-2", null, "p-z", null, null);
    link.run("l-5", "g-1", "t-1", null, "p-a", null, null);
    link.run("l-6", "g-1", "t-2", null, null, "m-1", null);
    link.run("l-7", "g-2", "t-9", null, null, null, "td-1");
    const { sql, params } = tagItemsQuery("g-1");
    const rows = db.prepare(sql).all(...(params as string[])) as TagItemRow[];
    expect(rows.map((r) => [r.tag_id, r.id, r.type])).toEqual([
      ["t-1", "e-new", "entry"],
      ["t-1", "e-old", "entry"],
      ["t-2", "m-1", "medication"],
      ["t-1", "p-a", "provider"],
      ["t-2", "p-z", "provider"],
    ]);
  });
});
