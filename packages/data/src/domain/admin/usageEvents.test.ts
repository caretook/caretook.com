import { describe, expect, it } from "vitest";
import {
  secondsBucket,
  usageBatchZSchema,
  usageEventZSchema,
  type UsageEventName,
  type UsageFields,
} from "./usageEvents";

const FIELDS: { [N in UsageEventName]: UsageFields<N> } = {
  "page.opened": { screen: "groups/timeline/new-dose" },
  "jot.saved": {
    mode: "parsed",
    parts: "two",
    kinds: ["vital", "medication"],
    kindChanged: true,
    noteFallback: false,
    seconds: "under15",
  },
  "jot.editOpened": { kind: "dose" },
  "jot.command": { command: "day" },
  "jot.abandoned": { mode: "plain", seconds: "over60" },
};

const event = (name: string, fields: object, over: object = {}) => ({
  id: "0190a000-0000-7000-8000-000000000001",
  name,
  at: "2026-03-04T05:06:07.000Z",
  release: "dev",
  fields,
  ...over,
});

const accepts = (value: unknown) => usageEventZSchema.safeParse(value).success;
const page = (over: object = {}) => event("page.opened", FIELDS["page.opened"], over);

describe("usage events", () => {
  it.each(Object.entries(FIELDS))("takes a %s with its fields, and nothing more", (name, fields) => {
    expect(accepts(event(name, fields))).toBe(true);
    expect(accepts(event(name, { ...fields, text: "made up" }))).toBe(false);
    expect(accepts(event(name, fields, { text: "made up" }))).toBe(false);
  });

  it("refuses an unknown name", () => {
    expect(accepts(event("search.typed", {}))).toBe(false);
  });

  it("refuses a screen that could hold an id or text", () => {
    for (const screen of ["groups/4", "groups/time line"]) {
      expect(accepts(event("page.opened", { screen }))).toBe(false);
    }
  });

  it("refuses a kind outside the list, a repeat and none", () => {
    for (const kinds of [["diagnosis"], ["note", "note"], []]) {
      expect(accepts(event("jot.saved", { ...FIELDS["jot.saved"], kinds }))).toBe(false);
    }
  });

  it("takes only a commit id, dev or unknown as the release", () => {
    for (const release of ["dev", "unknown", "0a1b2c3"]) expect(accepts(page({ release }))).toBe(true);
    for (const release of ["main", "0a1b2c", "0190a000-0000-7000-8000-000000000001"]) {
      expect(accepts(page({ release }))).toBe(false);
    }
  });

  it("takes 1 to 50 events in a batch", () => {
    const batch = (length: number) =>
      usageBatchZSchema.safeParse({ events: Array.from({ length }, () => page()) }).success;
    expect([0, 1, 50, 51].map(batch)).toEqual([false, true, true, false]);
  });

  it("buckets a time at each edge", () => {
    expect([4_999, 5_000, 14_999, 15_000, 59_999, 60_000].map(secondsBucket)).toEqual([
      "under5",
      "under15",
      "under15",
      "under60",
      "under60",
      "over60",
    ]);
  });
});
