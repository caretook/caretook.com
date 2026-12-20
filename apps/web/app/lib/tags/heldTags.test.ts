import { describe, expect, it } from "vitest";
import { HELD_TAGS_FIELD, heldTagsFromForm, heldTagsText, shownHeldTags } from "./heldTags";

const posted = (text?: string) => {
  const form = new FormData();
  if (text !== undefined) form.set(HELD_TAGS_FIELD, text);
  return heldTagsFromForm(form);
};

describe("heldTagsFromForm", () => {
  it("reads back what the form held, and none from an untouched one", () => {
    const held = [{ id: "t1" }, { name: "Bring “list”" }];
    expect(posted(heldTagsText(held))).toEqual(held);
    expect(heldTagsText([])).toBe("");
    expect(posted("")).toEqual([]);
  });

  it.each([undefined, "Urgent", "{", "null", '{"id":"t1"}', '["t1"]', '[{"id":1}]', '[{"id":"t1"},null]'])(
    "reads malformed text as none: %s",
    (text) => expect(posted(text)).toEqual([]),
  );
});

describe("shownHeldTags", () => {
  const URGENT = { id: "t1", name: "Urgent", name_key: "urgent", color: "coral" };

  it("shows a stored tag's present name, drops a deleted one, and takes a new name the group has got as its tag, once", () => {
    const held = [{ id: "t1" }, { id: "gone" }, { name: " URGENT " }, { name: "Refill" }];
    expect(shownHeldTags(held, [URGENT]).map((t) => [t.id, t.name, t.isNew])).toEqual([
      ["t1", "Urgent", false],
      ["new:refill", "Refill", true],
    ]);
  });
});
