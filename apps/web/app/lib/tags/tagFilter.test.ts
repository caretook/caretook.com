import { describe, expect, it } from "vitest";
import { tagsFilterOf } from "./tagFilter";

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
