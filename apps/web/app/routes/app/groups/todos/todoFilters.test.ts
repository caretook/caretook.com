import { describe, expect, it } from "vitest";
import { readListChoices } from "../../../../components/ui/filterModel";
import { todoFilterMenu, todoSheetSections, todoSheetSpecs, todoSheetState } from "./TodoFilters";

const URGENT = { id: "6f1c1d1e-0000-4000-8000-000000000001", name: "Urgent" };

describe("the Todos tab's Filter menu", () => {
  it("has Assigned to and Subtasks when the group has no tags", () => {
    const menu = todoFilterMenu("?who=mine", "mine", []);
    expect(menu.sections.map((s) => s.id)).toEqual(["who", "subtasks"]);
    expect(menu.clear).toBe("");
  });

  it("has the Subtasks section last; its options keep the filters, and Clear filters drops the view too", () => {
    const search = `?who=mine&tag=${URGENT.id}&subtasks=own`;
    const menu = todoFilterMenu(search, "mine", [URGENT]);
    expect(menu.sections.map((s) => [s.id, s.current])).toEqual([
      ["who", "mine"],
      ["tag", URGENT.id],
      ["subtasks", "own"],
    ]);
    expect(menu.sections[2]!.options.map((o) => [o.label, o.search])).toEqual([
      ["In their tree", `?who=mine&tag=${URGENT.id}`],
      ["On their own", search],
    ]);
    expect(menu.clear).toBe("");
    // The view section follows the list's view.
    expect(todoFilterMenu("", "everyone", [], "own").sections.at(-1)?.current).toBe("own");
  });

  it("adds a Tag section with a tag, and Clear filters drops both", () => {
    const search = `?who=mine&tag=${URGENT.id}`;
    const menu = todoFilterMenu(search, "mine", [URGENT]);
    expect(menu.sections.map((s) => [s.id, s.current])).toEqual([
      ["who", "mine"],
      ["tag", URGENT.id],
      ["subtasks", "tree"],
    ]);
    expect(menu.sections[1]!.options.map((o) => [o.label, o.search])).toEqual([
      ["Any", "?who=mine"],
      ["Urgent", search],
    ]);
    // Everyone keeps the tag.
    expect(menu.sections[0]!.options[0]!.search).toBe(`?tag=${URGENT.id}`);
    expect(menu.clear).toBe("");
  });
});

describe("the Todos tab's filter sheet", () => {
  const KNEE = { id: "6f1c1d1e-0000-4000-8000-000000000002", name: "Knee" };

  it("has Assigned to and Subtasks, and Tag only when the group has tags", () => {
    expect(todoSheetSections([]).map((s) => s.id)).toEqual(["who", "subtasks"]);
    const sections = todoSheetSections([URGENT, KNEE]);
    expect(sections.map((s) => [s.id, s.pick])).toEqual([
      ["who", "one"],
      ["tag", "any"],
      ["subtasks", "one"],
    ]);
    expect(sections[1]!.options.map((o) => o.label)).toEqual(["Urgent", "Knee"]);
  });

  it("reads old links: one value reads as before, repeated tags are any-of, unknown values drop", () => {
    const specs = todoSheetSpecs([URGENT, KNEE]);
    const read = (search: string) => readListChoices(search, specs).chosen;
    expect(read(`?who=mine&tag=${URGENT.id}&subtasks=own`)).toEqual({
      who: ["mine"],
      tag: [URGENT.id],
      subtasks: ["own"],
    });
    expect(read(`?tag=${URGENT.id}&tag=${KNEE.id}&tag=nope&who=everyone`)).toEqual({
      tag: [URGENT.id, KNEE.id],
    });
  });

  it("states nothing chosen as everyone in their trees", () => {
    expect(todoSheetState("everyone", [], "tree").chosen).toEqual({});
    expect(todoSheetState("mine", [URGENT, KNEE], "own").chosen).toEqual({
      who: ["mine"],
      tag: [URGENT.id, KNEE.id],
      subtasks: ["own"],
    });
  });
});
