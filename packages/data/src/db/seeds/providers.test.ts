import { describe, expect, it } from "vitest";
import { canBeAt, canLinkProviders, providerContentZSchema } from "../schema";
import {
  DEV_FAMILY_PROVIDERS,
  SECOND_GROUP_PROVIDERS,
  SEED_GROUPS,
  seedProviderContent,
  seedRows,
} from "./providers";
import { entryId as devFamilyEntryId, SEED_ENTRIES } from "./timelineEntries";

// Seeds write straight to the tables, skipping the services' validation, so
// check them against the same rules the API enforces.
describe("provider seeds", () => {
  it("are valid providers", () => {
    const problems = seedRows().flatMap(({ rows }) =>
      rows.flatMap((row) => {
        const parsed = providerContentZSchema.safeParse(row);
        return parsed.success
          ? []
          : [{ name: row.name, issues: parsed.error.issues.map((i) => i.path.join(".")) }];
      }),
    );
    expect(problems).toEqual([]);
  });

  it("store exactly what the schema would", () => {
    for (const p of [...DEV_FAMILY_PROVIDERS, ...SECOND_GROUP_PROVIDERS]) {
      const content = seedProviderContent(p);
      expect(providerContentZSchema.parse(content)).toEqual(content);
    }
  });

  it("work at places of their own group, one of them at two", () => {
    for (const { rows, places } of seedRows()) {
      const typeOf = new Map(rows.map((r) => [r.id, r.type]));
      for (const { providerId, placeId } of places)
        expect(canBeAt(typeOf.get(providerId) ?? "", typeOf.get(placeId) ?? "")).toBe(true);
    }
    const [devFamily] = seedRows();
    const patel = devFamily?.rows.find((r) => r.name === "Dr. Samuel Patel")?.id;
    expect(devFamily?.places.filter((l) => l.providerId === patel)).toHaveLength(2);
  });

  it("link only to live notes and events in their own group", () => {
    const kindById = new Map<string, { kind: string; deleted?: boolean }>(
      SEED_ENTRIES.map((e, i) => [devFamilyEntryId(i), e]),
    );
    const [devFamily, secondGroup] = seedRows();
    expect(devFamily?.links.length).toBeGreaterThan(0);
    for (const link of devFamily?.links ?? []) {
      const entry = kindById.get(link.entryId);
      expect(entry && canLinkProviders(entry.kind) && !entry.deleted).toBe(true);
      expect(link.groupId).toBe(SEED_GROUPS[0]?.groupId);
    }
    for (const link of secondGroup?.links ?? []) expect(link.groupId).toBe(SEED_GROUPS[1]?.groupId);
  });

  it("give each group its own ids", () => {
    const ids = seedRows().flatMap(({ rows }) => rows.map((r) => r.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
