import { describe, expect, it } from "vitest";
import { tagIdsOf, tagIdsOn, tagsFilterOf } from "./tagFilter";

const URGENT = { id: "6f1c1d1e-0000-4000-8000-000000000001", name: "Urgent" };
const MOVE = { id: "6f1c1d1e-0000-4000-8000-000000000002", name: "Care home move" };
const TAGS = [MOVE, URGENT];

describe("the several-tags filter", () => {
  it("reads each repeated ?tag= the group has, once, in the link's order; unknown ones drop", () => {
    expect(tagsFilterOf(`?tag=${URGENT.id}&tag=${MOVE.id}&tag=${URGENT.id.toUpperCase()}`, TAGS)).toEqual([
      URGENT,
      MOVE,
    ]);
    expect(tagsFilterOf(`?tag=${URGENT.id}`, TAGS)).toEqual([URGENT]);
    expect(tagsFilterOf("?tag=6f1c1d1e-0000-4000-8000-00000000000f&tag=urgent", TAGS)).toEqual([]);
  });
});

describe("the shared ?tag= reader", () => {
  it("reads valid ids lower-cased and once each, in order; bad ones drop; one value reads as before", () => {
    expect(tagIdsOf(`?tag=${URGENT.id.toUpperCase()}&tag=nope&tag=${MOVE.id}&tag=${URGENT.id}&tag=`)).toEqual(
      [URGENT.id, MOVE.id],
    );
    expect(tagIdsOf(`?tag=${URGENT.id}`)).toEqual([URGENT.id]);
    expect(tagIdsOf(new URLSearchParams(`tag= ${MOVE.id} `))).toEqual([MOVE.id]);
    expect(tagIdsOf("")).toEqual([]);
  });
});

describe("tagIdsOn", () => {
  it("collects the tag ids on the given records, once each; a record with none adds nothing", () => {
    const tags = new Map([
      ["a", [URGENT, MOVE]],
      ["b", [URGENT]],
      ["c", [MOVE]],
    ]);
    expect(tagIdsOn(["a", "b", "none"], tags)).toEqual(new Set([URGENT.id, MOVE.id]));
    expect(tagIdsOn(["b"], tags)).toEqual(new Set([URGENT.id]));
    expect(tagIdsOn([], tags)).toEqual(new Set());
  });
});
