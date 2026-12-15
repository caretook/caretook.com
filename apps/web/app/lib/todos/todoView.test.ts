import { describe, expect, it } from "vitest";
import { SUBTASKS_PARAM, todoViewOf } from "./todoView";

describe("the todo lists' view option", () => {
  it("reads trees by default, own only for ?subtasks=own", () => {
    expect(SUBTASKS_PARAM).toBe("subtasks");
    expect(todoViewOf("")).toBe("tree");
    expect(todoViewOf("?who=mine")).toBe("tree");
    expect(todoViewOf("?subtasks=own")).toBe("own");
    expect(todoViewOf("?subtasks=flat")).toBe("tree");
    expect(todoViewOf("?subtasks=tree")).toBe("tree");
  });
});
