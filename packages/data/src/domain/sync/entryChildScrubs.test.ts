import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { groupRoleSchema, timelineEntryMemberSchema } from "../../db/schema";
import { ENTRY_CHILD_SCRUBS } from "./entryChildScrubs";
import { SCRUB_TABLES } from "./scrub";

const TABLES = { timeline_entry_member: timelineEntryMemberSchema, group_role: groupRoleSchema };

describe("ENTRY_CHILD_SCRUBS", () => {
  it("names real columns of tables with no deleted_at, none of them in SCRUB_SPECS", () => {
    for (const [table, spec] of Object.entries(ENTRY_CHILD_SCRUBS)) {
      const columns = getTableConfig(TABLES[table as keyof typeof TABLES]).columns.map((c) => c.name);
      expect(columns).toEqual(expect.arrayContaining([spec.entryColumn, ...Object.keys(spec.columns)]));
      expect(columns).not.toContain("deleted_at");
      expect(SCRUB_TABLES).not.toContain(table);
    }
  });
});
