import { describe, expect, test } from "vitest";
import { todoOriginFromState, todoPageState } from "./todoOrigin";

const G = "g1";
const HOME = `/app/groups/${G}`;
const LIST = { url: `${HOME}/todos`, where: "todos", idx: null };
const TIMELINE = { url: `${HOME}/timeline`, where: "timeline", idx: null };
const from = (url: string, easy = false) => todoOriginFromState(G, todoPageState(url, 4), easy);

describe("todoOriginFromState (B-2471)", () => {
  test("goes back to the screen a link came from, with its search and history index", () => {
    expect(from(`${HOME}/entries/e1`)).toEqual({
      url: `${HOME}/entries/e1`,
      where: "entry",
      entryId: "e1",
      idx: 4,
    });
    expect(from(`${HOME}/planner?view=week`)).toEqual({
      url: `${HOME}/planner?view=week`,
      where: "planner",
      idx: 4,
    });
    expect(from(`${HOME}/timeline`).where).toBe("timeline");
    expect(from(`${HOME}/search?q=fax`).url).toBe(`${HOME}/search?q=fax`);
    expect(from(`${HOME}/contacts/p1`).where).toBe("provider");
    expect(from(`${HOME}/medications/m1`).where).toBe("medication");
    expect(from(`${HOME}/todos/t1`).where).toBe("todo");
  });

  test("the Todos list keeps only its own filters", () => {
    expect(from(`${HOME}/todos?who=everyone&providerId=p1`)).toEqual({
      url: `${HOME}/todos?who=everyone`,
      where: "todos",
      idx: 4,
    });
  });

  test("no state, another site or group, or a screen that opens no todo: the Todos list", () => {
    expect(todoOriginFromState(G, null)).toEqual(LIST);
    expect(todoOriginFromState(G, { todoFrom: 3 })).toEqual(LIST);
    expect(from("//evil.example/app")).toEqual(LIST);
    expect(from("https://evil.example/app")).toEqual(LIST);
    expect(from(`/app/groups/other/timeline`)).toEqual(LIST);
    expect(from(`${HOME}/todos/new`)).toEqual(LIST);
    expect(from(`${HOME}/planner/tags`)).toEqual(LIST);
    expect(from(`${HOME}/medications/schedule`)).toEqual(LIST);
  });

  test("an easy role goes back to the Timeline, or the todo it came from", () => {
    expect(todoOriginFromState(G, null, true)).toEqual(TIMELINE);
    expect(from(`${HOME}/todos`, true)).toEqual(TIMELINE);
    expect(from(`${HOME}/todos/t1`, true).where).toBe("todo");
    expect(from(`${HOME}/timeline`, true)).toEqual({ ...TIMELINE, idx: 4 });
  });
});
